import type { Metadata } from "next";
import { CabecalhoPagina, Selo, Tabela } from "@/components/ui/pagina";
import { exigirAdminOrganizacao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Auditoria" };

const formatoData = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "medium", timeZone: "America/Sao_Paulo" });

const NOME_TABELA: Record<string, string> = {
  organizacoes: "Organização",
  denominacoes: "Denominação",
  pessoas_juridicas: "CNPJ",
  igrejas: "Igreja",
  unidades: "Unidade",
  organizacao_usuarios: "Vínculo de usuário",
  acessos_usuario: "Acesso",
  permissoes_individuais: "Permissão individual",
  convites: "Convite",
  categorias_financeiras: "Categoria financeira",
  contas_financeiras: "Conta financeira",
  lancamentos: "Lançamento",
  lancamento_anexos: "Comprovante",
  fechamentos_mensais: "Fechamento mensal",
  funcoes_ministeriais: "Função ministerial",
  membros: "Membro",
  membros_dados_pessoais: "Dados pessoais de membro",
  membros_familiares: "Familiar de membro",
  membro_funcoes: "Função de membro",
  membros_situacoes: "Situação de membro",
  links_cadastro: "Link público",
  solicitacoes_cadastro: "Solicitação de cadastro",
  celebracoes_batismo: "Celebração de batismo",
  inscricoes_batismo: "Inscrição para o batismo",
  tipos_documento: "Tipo de documento",
  documentos: "Documento",
  documento_versoes: "Versão de documento",
  documento_arquivos: "Arquivo de documento",
  transferencias_membros: "Transferência de membro",
};

/** Registros de tabelas com dados pessoais guardam só os nomes dos campos (auditoria mínima). */
function camposSemValores(l: Linha): string[] | null {
  const d = l.dados_novos;
  return d && d.valores_registrados === false && Array.isArray(d.campos_alterados) ? (d.campos_alterados as string[]) : null;
}

const OPERACAO = { INSERT: ["Inclusão", "verde"], UPDATE: ["Alteração", "azul"], DELETE: ["Remoção", "perigo"] } as const;

const IGNORAR = new Set(["criado_em", "criado_por", "atualizado_em", "atualizado_por"]);

type Linha = {
  id: number;
  usuario_id: string | null;
  tabela: string;
  operacao: keyof typeof OPERACAO;
  dados_anteriores: Record<string, unknown> | null;
  dados_novos: Record<string, unknown> | null;
  criado_em: string;
};

/** Campos que mudaram (em inclusão/remoção, os campos preenchidos). */
function alteracoes(l: Linha): [string, unknown, unknown][] {
  const antes = l.dados_anteriores ?? {};
  const depois = l.dados_novos ?? {};
  const chaves = new Set([...Object.keys(antes), ...Object.keys(depois)]);
  return [...chaves]
    .filter((k) => !IGNORAR.has(k) && JSON.stringify(antes[k]) !== JSON.stringify(depois[k]))
    .map((k) => [k, antes[k], depois[k]]);
}

const mostrar = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default async function AuditoriaPage() {
  const { organizacao } = await exigirAdminOrganizacao();
  const supabase = await createSupabaseServerClient();
  const [{ data, error }, perfis] = await Promise.all([
    supabase
      .from("auditoria")
      .select("id, usuario_id, tabela, operacao, dados_anteriores, dados_novos, criado_em")
      .eq("organizacao_id", organizacao.id)
      .order("criado_em", { ascending: false })
      .limit(200),
    supabase.from("perfis").select("id, nome"),
  ]);
  if (error) throw new Error(`Falha ao ler a auditoria: ${error.message}`);
  if (perfis.error) throw new Error(`Falha ao ler os usuários: ${perfis.error.message}`);
  const nomeUsuario = new Map((perfis.data ?? []).map((p) => [p.id, p.nome]));

  return (
    <>
      <CabecalhoPagina
        titulo="Auditoria"
        descricao="Últimas 200 operações registradas automaticamente pelo banco. Os registros não podem ser alterados nem excluídos."
      />
      <Tabela
        linhas={(data ?? []) as Linha[]}
        chave={(l) => String(l.id)}
        vazio="Nenhuma operação registrada."
        colunas={[
          { titulo: "Quando", valor: (l) => <span className="whitespace-nowrap">{formatoData.format(new Date(l.criado_em))}</span> },
          {
            titulo: "Quem",
            valor: (l) => (l.usuario_id ? nomeUsuario.get(l.usuario_id) ?? "Equipe da plataforma ou ex-usuário" : "Sistema"),
          },
          {
            titulo: "O quê",
            valor: (l) => (
              <span className="flex flex-wrap items-center gap-2">
                <Selo cor={OPERACAO[l.operacao][1]}>{OPERACAO[l.operacao][0]}</Selo>
                {NOME_TABELA[l.tabela] ?? l.tabela}
              </span>
            ),
          },
          {
            titulo: "Detalhes",
            valor: (l) => {
              const minimos = camposSemValores(l);
              if (minimos) {
                return (
                  <span className="text-xs">
                    <span className="font-medium">Campos:</span> {minimos.join(", ") || "—"}
                    <span className="block text-ink-muted">Valores não registrados (dados pessoais).</span>
                  </span>
                );
              }
              const mudancas = alteracoes(l);
              if (mudancas.length === 0) return "—";
              return (
                <details>
                  <summary className="cursor-pointer text-brand-700">{mudancas.length} campo(s)</summary>
                  <ul className="mt-2 space-y-1 text-xs">
                    {mudancas.map(([campo, antes, depois]) => (
                      <li key={campo} className="break-all">
                        <span className="font-medium">{campo}</span>: {l.operacao === "UPDATE" ? `${mostrar(antes)} → ` : ""}
                        {mostrar(l.operacao === "DELETE" ? antes : depois)}
                      </li>
                    ))}
                  </ul>
                </details>
              );
            },
          },
        ]}
      />
    </>
  );
}
