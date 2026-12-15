import type { Metadata } from "next";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { alterarSituacaoOrganizacao, criarOrganizacao } from "@/features/plataforma/actions";
import { TIPOS_ORGANIZACAO, rotuloDe } from "@/lib/permissoes";
import { exigirAdminPlataforma } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Administração da plataforma" };

const formatoData = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function PlataformaPage() {
  await exigirAdminPlataforma();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("organizacoes").select("id, nome, tipo, situacao, criado_em").order("nome");
  if (error) throw new Error(`Falha ao ler as organizações: ${error.message}`);
  const organizacoes = data ?? [];

  return (
    <>
      <CabecalhoPagina
        titulo="Organizações"
        descricao="Cadastro das organizações clientes. A equipe da plataforma não acessa membros, documentos nem dados internos."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Tabela
          linhas={organizacoes}
          chave={(o) => o.id}
          vazio="Nenhuma organização cadastrada."
          colunas={[
            { titulo: "Organização", valor: (o) => <span className="font-medium">{o.nome}</span> },
            { titulo: "Tipo", valor: (o) => rotuloDe(TIPOS_ORGANIZACAO, o.tipo) },
            { titulo: "Desde", valor: (o) => formatoData.format(new Date(o.criado_em)) },
            { titulo: "Situação", valor: (o) => <SeloSituacao situacao={o.situacao} /> },
            {
              titulo: "Ação",
              valor: (o) =>
                o.situacao === "ativa" ? (
                  <Formulario acao={alterarSituacaoOrganizacao.bind(null, o.id, "suspensa")} rotuloBotao="Suspender" variante="perigo" className="space-y-2" />
                ) : (
                  <Formulario acao={alterarSituacaoOrganizacao.bind(null, o.id, "ativa")} rotuloBotao="Reativar" variante="secundario" className="space-y-2" />
                ),
            },
          ]}
        />
        <Cartao titulo="Nova organização" className="h-fit">
          <Formulario acao={criarOrganizacao} rotuloBotao="Criar e gerar convite">
            <Campo nome="nome" rotulo="Nome" required />
            <Selecao nome="tipo" rotulo="Tipo" required opcoes={TIPOS_ORGANIZACAO} defaultValue="denominacao" />
            <Campo nome="emailAdmin" rotulo="E-mail do administrador da organização" type="email" required />
          </Formulario>
        </Cartao>
      </div>
    </>
  );
}
