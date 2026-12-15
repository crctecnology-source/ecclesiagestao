import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { igrejasAdministradas, listarIgrejas, listarUnidades } from "@/features/organizacao/consultas";
import { alterarVinculo, concederAcesso, removerAcesso, salvarPermissaoIndividual } from "@/features/usuarios/actions";
import { listarPermissoesIndividuais, listarVinculos } from "@/features/usuarios/consultas";
import { MODULOS, PAPEIS, ROTULO_NIVEL, TIPOS_UNIDADE, nomeDoPapel, rotuloDe, type Nivel } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Usuário" };

const NIVEIS_OPCOES = ([0, 1, 2, 3] as Nivel[]).map((n) => ({ valor: String(n), rotulo: ROTULO_NIVEL[n] }));

export default async function UsuarioPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao, usuario }, { id }] = await Promise.all([exigirPermissao("usuarios", 3), params]);
  const admin = organizacao.adminOrganizacao;
  const [vinculos, igrejas, unidades, administradas, ajustes] = await Promise.all([
    listarVinculos(organizacao.id),
    listarIgrejas(organizacao.id),
    listarUnidades(organizacao.id),
    igrejasAdministradas(organizacao.id, admin),
    listarPermissoesIndividuais(id),
  ]);
  const vinculo = vinculos.find((v) => v.id === id);
  if (!vinculo) notFound();

  const nomeIgreja = new Map(igrejas.map((i) => [i.id, i.nome]));
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const igrejaDaUnidade = new Map(unidades.map((u) => [u.id, u.igreja_id]));
  const podeGerir = (acesso: { igreja_id: string | null; unidade_id: string | null }) =>
    admin || administradas.includes(acesso.igreja_id ?? igrejaDaUnidade.get(acesso.unidade_id ?? "") ?? "");

  const alvos = [
    ...igrejas
      .filter((i) => administradas.includes(i.id) && i.situacao === "ativa")
      .map((i) => ({ valor: `igreja:${i.id}`, rotulo: `${i.nome} (igreja inteira)` })),
    ...unidades
      .filter((u) => administradas.includes(u.igreja_id) && u.situacao === "ativa")
      .map((u) => ({ valor: `unidade:${u.id}`, rotulo: `${nomeIgreja.get(u.igreja_id) ?? ""} › ${u.nome} (${rotuloDe(TIPOS_UNIDADE, u.tipo)})` })),
  ];
  const papeisDeAcesso = PAPEIS.filter((p) => p.codigo !== "admin_organizacao" && (admin || p.codigo !== "admin_igreja"));

  return (
    <>
      <CabecalhoPagina titulo={vinculo.usuario?.nome ?? "Usuário"} descricao={vinculo.usuario?.email} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Papel e situação">
          {admin ? (
            <Formulario acao={alterarVinculo.bind(null, vinculo.id)} rotuloBotao="Salvar">
              <Selecao nome="papel" rotulo="Papel padrão" opcoes={PAPEIS.map((p) => ({ valor: p.codigo, rotulo: p.nome }))} defaultValue={vinculo.papel} />
              <Selecao
                nome="situacao"
                rotulo="Situação"
                opcoes={[
                  { valor: "ativo", rotulo: "Ativo" },
                  { valor: "suspenso", rotulo: "Suspenso (perde o acesso imediatamente)" },
                ]}
                defaultValue={vinculo.situacao}
              />
              {vinculo.usuario?.id === usuario.id && (
                <p className="text-xs text-alerta-700">Atenção: você está alterando o seu próprio acesso.</p>
              )}
            </Formulario>
          ) : (
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-ink-muted">Papel padrão</dt>
                <dd className="font-medium">{nomeDoPapel(vinculo.papel)}</dd>
              </div>
              <div>
                <dt className="text-ink-muted">Situação</dt>
                <dd>
                  <SeloSituacao situacao={vinculo.situacao} />
                </dd>
              </div>
            </dl>
          )}
        </Cartao>

        <Cartao titulo="Acessos">
          {vinculo.papel === "admin_organizacao" ? (
            <p className="text-sm text-ink-muted">O administrador da organização acessa todas as igrejas e unidades.</p>
          ) : (
            <div className="space-y-4">
              <Tabela
                linhas={vinculo.acessos}
                chave={(a) => a.id}
                vazio="Sem acesso a nenhuma igreja ou unidade."
                colunas={[
                  {
                    titulo: "Onde",
                    valor: (a) => (a.igreja_id ? `${nomeIgreja.get(a.igreja_id) ?? "Igreja"} (inteira)` : nomeUnidade.get(a.unidade_id ?? "") ?? "Unidade"),
                  },
                  { titulo: "Papel", valor: (a) => nomeDoPapel(a.papel ?? vinculo.papel) },
                  {
                    titulo: "Ação",
                    valor: (a) =>
                      podeGerir(a) ? (
                        <Formulario acao={removerAcesso.bind(null, vinculo.id, a.id)} rotuloBotao="Remover" variante="perigo" className="space-y-2" />
                      ) : (
                        "—"
                      ),
                  },
                ]}
              />
              {alvos.length > 0 && (
                <Formulario acao={concederAcesso.bind(null, vinculo.id)} rotuloBotao="Conceder acesso" variante="secundario">
                  <Selecao nome="alvo" rotulo="Igreja ou unidade" required vazio="Selecione" opcoes={alvos} />
                  <Selecao
                    nome="papel"
                    rotulo="Papel neste acesso"
                    vazio={`Padrão do usuário (${nomeDoPapel(vinculo.papel)})`}
                    opcoes={papeisDeAcesso.map((p) => ({ valor: p.codigo, rotulo: p.nome }))}
                  />
                </Formulario>
              )}
            </div>
          )}
        </Cartao>

        {admin && vinculo.papel !== "admin_organizacao" && (
          <Cartao titulo="Ajustes individuais de permissão" className="lg:col-span-2">
            <p className="mb-4 text-sm text-ink-muted">
              Mudam o nível de um módulo só para este usuário, em todas as unidades a que ele tem acesso ou numa unidade
              específica. Nunca liberam unidades sem acesso.
            </p>
            <div className="grid gap-6 lg:grid-cols-2">
              <Tabela
                linhas={ajustes}
                chave={(p) => p.id}
                vazio="Nenhum ajuste: valem os níveis padrão do papel."
                colunas={[
                  { titulo: "Módulo", valor: (p) => p.modulo },
                  { titulo: "Onde", valor: (p) => (p.unidade_id ? nomeUnidade.get(p.unidade_id) ?? "Unidade" : "Todas as unidades") },
                  { titulo: "Nível", valor: (p) => ROTULO_NIVEL[p.nivel as Nivel] },
                ]}
              />
              <Formulario acao={salvarPermissaoIndividual.bind(null, vinculo.id)} rotuloBotao="Salvar ajuste" variante="secundario">
                <Selecao nome="modulo" rotulo="Módulo" required opcoes={MODULOS.map((m) => ({ valor: m, rotulo: m }))} />
                <Selecao
                  nome="unidadeId"
                  rotulo="Onde"
                  vazio="Todas as unidades com acesso"
                  opcoes={unidades.map((u) => ({ valor: u.id, rotulo: `${nomeIgreja.get(u.igreja_id) ?? ""} › ${u.nome}` }))}
                />
                <Selecao nome="nivel" rotulo="Nível" vazio="Remover ajuste (voltar ao padrão)" opcoes={NIVEIS_OPCOES} />
              </Formulario>
            </div>
          </Cartao>
        )}
      </div>
    </>
  );
}
