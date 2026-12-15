import type { Metadata } from "next";
import { Campo, Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { salvarOrganizacao } from "@/features/organizacao/actions";
import { lerOrganizacao, listarDenominacoes } from "@/features/organizacao/consultas";
import { TIPOS_ORGANIZACAO, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Organização" };

export default async function OrganizacaoPage() {
  const { organizacao } = await exigirPermissao("organizacional", 1);
  const [dados, denominacoes] = await Promise.all([lerOrganizacao(organizacao.id), listarDenominacoes(organizacao.id)]);
  const admin = organizacao.adminOrganizacao;

  return (
    <>
      <CabecalhoPagina titulo="Organização" descricao="Dados gerais e denominações cadastradas." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Dados gerais">
          <dl className="mb-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-ink-muted">Tipo</dt>
              <dd className="font-medium">{rotuloDe(TIPOS_ORGANIZACAO, dados.tipo)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Situação</dt>
              <dd>
                <SeloSituacao situacao={dados.situacao} />
              </dd>
            </div>
          </dl>
          {admin ? (
            <Formulario acao={salvarOrganizacao} rotuloBotao="Salvar">
              <Campo nome="nome" rotulo="Nome da organização" required defaultValue={dados.nome} />
            </Formulario>
          ) : (
            <p className="text-sm">
              <span className="text-ink-muted">Nome: </span>
              <span className="font-medium">{dados.nome}</span>
            </p>
          )}
        </Cartao>

        <Cartao titulo="Denominações">
          {admin && (
            <p className="mb-3 text-sm">
              <LinkTexto href="/painel/organizacao/denominacoes/nova">+ Nova denominação</LinkTexto>
            </p>
          )}
          <Tabela
            linhas={denominacoes}
            chave={(d) => d.id}
            vazio="Nenhuma denominação cadastrada."
            colunas={[
              {
                titulo: "Nome",
                valor: (d) =>
                  admin ? <LinkTexto href={`/painel/organizacao/denominacoes/${d.id}`}>{d.nome}</LinkTexto> : d.nome,
              },
              { titulo: "Sigla", valor: (d) => d.sigla ?? "—" },
              { titulo: "Situação", valor: (d) => <SeloSituacao situacao={d.situacao} /> },
            ]}
          />
        </Cartao>
      </div>
    </>
  );
}
