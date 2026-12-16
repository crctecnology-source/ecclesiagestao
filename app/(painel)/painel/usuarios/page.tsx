import type { Metadata } from "next";
import { Caixas, Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto, Selo, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { igrejasAdministradas, listarIgrejas, listarUnidades } from "@/features/organizacao/consultas";
import { cancelarConvite, convidar } from "@/features/usuarios/actions";
import { listarConvitesPendentes, listarVinculos } from "@/features/usuarios/consultas";
import { PAPEIS, TIPOS_UNIDADE, nomeDoPapel, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Usuários" };

const formatoData = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function UsuariosPage() {
  const { organizacao } = await exigirPermissao("usuarios", 3);
  const admin = organizacao.adminOrganizacao;
  const [vinculos, convites, igrejas, unidades, administradas] = await Promise.all([
    listarVinculos(organizacao.id),
    admin ? listarConvitesPendentes(organizacao.id) : Promise.resolve([]),
    listarIgrejas(organizacao.id),
    listarUnidades(organizacao.id),
    igrejasAdministradas(organizacao.id, admin),
  ]);
  const nomeIgreja = new Map(igrejas.map((i) => [i.id, i.nome]));
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const igrejasPermitidas = igrejas.filter((i) => administradas.includes(i.id) && i.situacao === "ativa");
  const unidadesPermitidas = unidades.filter((u) => administradas.includes(u.igreja_id) && u.situacao === "ativa");
  // O admin da igreja só convida papéis abaixo do seu.
  const papeis = PAPEIS.filter((p) => admin || !["admin_organizacao", "admin_igreja"].includes(p.codigo));

  const resumoAcessos = (v: (typeof vinculos)[number]) => {
    if (v.papel === "admin_organizacao") return <Selo cor="azul">Toda a organização</Selo>;
    if (v.acessos.length === 0) return <span className="text-ink-muted">Nenhum</span>;
    return v.acessos
      .map((a) => (a.igreja_id ? `${nomeIgreja.get(a.igreja_id) ?? "Igreja"} (inteira)` : nomeUnidade.get(a.unidade_id ?? "") ?? "Unidade"))
      .join(", ");
  };

  return (
    <>
      <CabecalhoPagina titulo="Usuários" descricao="Quem acessa a organização, com qual papel e em quais igrejas e unidades." />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Tabela
            linhas={vinculos}
            chave={(v) => v.id}
            vazio="Nenhum usuário visível."
            colunas={[
              {
                titulo: "Usuário",
                valor: (v) => (
                  <div>
                    <LinkTexto href={`/painel/usuarios/${v.id}`}>{v.usuario?.nome ?? "Usuário"}</LinkTexto>
                    <p className="text-xs text-ink-muted">{v.usuario?.email}</p>
                  </div>
                ),
              },
              { titulo: "Papel", valor: (v) => nomeDoPapel(v.papel) },
              { titulo: "Acessos", valor: resumoAcessos },
              { titulo: "Situação", valor: (v) => <SeloSituacao situacao={v.situacao} /> },
            ]}
          />

          {admin && (
            <Cartao titulo="Convites pendentes">
              <Tabela
                linhas={convites}
                chave={(c) => c.id}
                vazio="Nenhum convite pendente."
                colunas={[
                  { titulo: "E-mail", valor: (c) => c.email },
                  { titulo: "Papel", valor: (c) => nomeDoPapel(c.papel) },
                  { titulo: "Vale até", valor: (c) => formatoData.format(new Date(c.expira_em)) },
                  {
                    titulo: "Ação",
                    valor: (c) => <Formulario acao={cancelarConvite.bind(null, c.id)} rotuloBotao="Cancelar" variante="perigo" className="space-y-2" />,
                  },
                ]}
              />
            </Cartao>
          )}
        </div>

        <Cartao titulo="Convidar usuário" className="h-fit">
          <Formulario acao={convidar} rotuloBotao="Gerar convite">
            <Campo nome="email" rotulo="E-mail" type="email" required />
            <Selecao nome="papel" rotulo="Papel" required opcoes={papeis.map((p) => ({ valor: p.codigo, rotulo: p.nome }))} defaultValue="consulta" />
            <Caixas
              nome="igrejas"
              rotulo="Igrejas inteiras (todas as unidades)"
              vazio="Nenhuma igreja disponível."
              opcoes={igrejasPermitidas.map((i) => ({ valor: i.id, rotulo: i.nome }))}
            />
            <Caixas
              nome="unidades"
              rotulo="Ou unidades específicas"
              vazio="Nenhuma unidade disponível."
              opcoes={unidadesPermitidas.map((u) => ({
                valor: u.id,
                rotulo: u.nome,
                detalhe: `${rotuloDe(TIPOS_UNIDADE, u.tipo)} · ${nomeIgreja.get(u.igreja_id) ?? ""}`,
              }))}
            />
            {admin && (
              <p className="text-xs text-ink-muted">
                Para administrador da organização, igrejas e unidades não são necessárias: ele acessa tudo.
              </p>
            )}
          </Formulario>
        </Cartao>
      </div>
    </>
  );
}
