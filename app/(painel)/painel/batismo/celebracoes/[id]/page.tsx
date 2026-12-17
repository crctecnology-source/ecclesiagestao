import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto, Tabela } from "@/components/ui/pagina";
import { cancelarCelebracao, editarCelebracao, encerrarCelebracao } from "@/features/batismo/actions";
import { lerCelebracao, listarInscricoesDaCelebracao } from "@/features/batismo/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { formatarData, hoje } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { Dados, SELO_CELEBRACAO, SELO_INSCRICAO, quando } from "../../comum";

export const metadata: Metadata = { title: "Celebração de batismo" };

export default async function CelebracaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("batismo", 1), params]);
  const [c, unidades, editaveis] = await Promise.all([
    lerCelebracao(organizacao.id, id),
    listarUnidades(organizacao.id),
    unidadesComNivel(organizacao.id, "batismo", 2),
  ]);
  const edita = editaveis.has(c.unidade_id);
  // Candidatos têm dados pessoais: a RLS só devolve os das unidades em que o usuário conduz o batismo.
  const candidatos = editaveis.size > 0 ? await listarInscricoesDaCelebracao(c.id) : [];
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const dataHoje = hoje();
  const aguardando = candidatos.filter((i) => i.situacao === "aprovada").length;

  return (
    <>
      <CabecalhoPagina titulo={`Batismo em ${quando(c)}`} descricao={nomeUnidade.get(c.unidade_id)} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {SELO_CELEBRACAO[c.situacao]}
        <Link href="/painel/batismo/celebracoes" className="text-sm font-medium text-brand-700 hover:underline">
          Voltar às celebrações
        </Link>
      </div>

      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Cartao titulo="Detalhes">
            <Dados
              linhas={[
                ["Data", quando(c)],
                ["Unidade", nomeUnidade.get(c.unidade_id) ?? "—"],
                ["Local", c.local ?? "—"],
                ["Observações", c.observacoes ?? "—"],
                ...(c.motivo_cancelamento ? ([["Motivo do cancelamento", c.motivo_cancelamento]] as [string, string][]) : []),
              ]}
            />
          </Cartao>
          {editaveis.size > 0 && (
            <Cartao titulo={`Candidatos (${candidatos.length})`}>
              <Tabela
                linhas={candidatos}
                chave={(i) => i.id}
                vazio="Nenhum candidato nesta celebração. Agende pela página de cada inscrição aprovada."
                colunas={[
                  { titulo: "Nome", valor: (i) => <LinkTexto href={`/painel/batismo/inscricoes/${i.id}`}>{i.nome}</LinkTexto> },
                  { titulo: "Preparação", valor: (i) => (i.preparacao_concluida_em ? formatarData(i.preparacao_concluida_em) : "Não concluída") },
                  { titulo: "Situação", valor: (i) => (i.situacao === "aprovada" ? "Aguardando registro" : SELO_INSCRICAO[i.situacao]) },
                ]}
              />
            </Cartao>
          )}
        </div>

        {edita && c.situacao === "agendada" && (
          <div className="space-y-4">
            <Cartao titulo="Alterar">
              <Formulario acao={editarCelebracao.bind(null, c.id)} rotuloBotao="Salvar alterações">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Campo nome="data" rotulo="Data" type="date" required defaultValue={c.data} />
                  <Campo nome="horario" rotulo="Horário" type="time" defaultValue={c.horario?.slice(0, 5) ?? ""} />
                </div>
                <Campo nome="local" rotulo="Local" maxLength={200} defaultValue={c.local ?? ""} />
                <Campo nome="observacoes" rotulo="Observações" maxLength={1000} defaultValue={c.observacoes ?? ""} />
              </Formulario>
            </Cartao>
            <Cartao titulo="Encerrar">
              {c.data > dataHoje ? (
                <p className="text-sm text-ink-muted">A celebração pode ser encerrada a partir de {formatarData(c.data)}.</p>
              ) : (
                <>
                  <p className="mb-3 text-sm text-ink-muted">
                    Registre o batismo de cada candidato na página da inscrição antes de encerrar.
                    {aguardando > 0 && ` ${aguardando} candidato(s) ainda sem registro voltarão a aguardar uma próxima celebração.`}
                  </p>
                  <Formulario acao={encerrarCelebracao.bind(null, c.id)} rotuloBotao="Encerrar celebração" variante="secundario" />
                </>
              )}
            </Cartao>
            <Cartao titulo="Cancelar">
              <Formulario acao={cancelarCelebracao.bind(null, c.id)} rotuloBotao="Cancelar celebração" variante="perigo">
                <p className="text-sm text-ink-muted">Os candidatos voltam a aguardar. Não é possível cancelar depois de registrar algum batismo.</p>
                <Campo nome="motivo" rotulo="Motivo" required maxLength={500} />
              </Formulario>
            </Cartao>
          </div>
        )}
      </div>
    </>
  );
}
