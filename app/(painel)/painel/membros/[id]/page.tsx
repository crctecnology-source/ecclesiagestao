import type { Metadata } from "next";
import Link from "next/link";
import { classesDeBotao } from "@/components/ui/botao";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, Selo } from "@/components/ui/pagina";
import { adicionarFamiliar, alterarSituacao, atribuirFuncao, encerrarFuncao, removerFamiliar } from "@/features/membros/actions";
import {
  lerDadosPessoais,
  lerMembro,
  listarFamiliares,
  listarFuncoesDosMembros,
  listarFuncoesMinisteriais,
  listarHistoricoDeSituacao,
  unidadesComNivelEmMembros,
} from "@/features/membros/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { transferenciasDoMembro } from "@/features/transferencias/consultas";
import { formatarCpf } from "@/lib/cpf";
import { formatarData, hoje } from "@/lib/datas";
import { formatarTelefone } from "@/lib/formularios";
import { ESTADOS_CIVIS, PARENTESCOS, SEXOS, pode, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Membro" };

const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const ou = (v: string | null | undefined) => v || "—";

function Dados({ linhas }: { linhas: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
      {linhas.map(([rotulo, valor]) => (
        <div key={rotulo} className="contents">
          <dt className="text-ink-muted">{rotulo}</dt>
          <dd className="font-medium break-words text-ink">{valor}</dd>
        </div>
      ))}
    </dl>
  );
}

export default async function MembroPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("membros", 1), params]);
  const membro = await lerMembro(organizacao.id, id);
  const [unidades, funcoes, vinculos, editaveis] = await Promise.all([
    listarUnidades(organizacao.id),
    listarFuncoesMinisteriais(organizacao.id),
    listarFuncoesDosMembros(organizacao.id, membro.id),
    unidadesComNivelEmMembros(organizacao.id, 2),
  ]);
  const edita = editaveis.has(membro.unidade_id);
  const usaTransferencias = pode(organizacao.permissoes, "transferencias", 1);
  const [transferencias, transfere] = usaTransferencias
    ? await Promise.all([transferenciasDoMembro(membro.id), unidadesComNivel(organizacao.id, "transferencias", 2).then((s) => s.has(membro.unidade_id))])
    : [[], false];
  // Dados pessoais, família e histórico: só para quem edita (a RLS também bloqueia).
  const [dados, familiares, historico] = edita
    ? await Promise.all([lerDadosPessoais(membro.id), listarFamiliares(membro.id), listarHistoricoDeSituacao(membro.id)])
    : [null, [], []];
  let nomeUsuario = new Map<string, string>();
  if (historico.length) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.from("perfis").select("id, nome");
    nomeUsuario = new Map((data ?? []).map((p) => [p.id, p.nome]));
  }
  const nomeFuncao = new Map(funcoes.map((f) => [f.id, f.nome]));
  const ativo = membro.situacao === "ativo";
  const dataHoje = hoje();
  const endereco = dados
    ? [dados.logradouro && `${dados.logradouro}${dados.numero ? `, ${dados.numero}` : ""}`, dados.complemento, dados.bairro, dados.cidade && `${dados.cidade}${dados.uf ? `/${dados.uf}` : ""}`, dados.cep && `CEP ${dados.cep.replace(/(\d{5})(\d{3})/, "$1-$2")}`]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <>
      <CabecalhoPagina titulo={membro.nome} descricao={unidades.find((u) => u.id === membro.unidade_id)?.nome} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {ativo ? <Selo cor="verde">Ativo</Selo> : membro.situacao === "transferido" ? <Selo cor="azul">Transferido</Selo> : <Selo>Inativo</Selo>}
        {edita && (
          <Link href={`/painel/membros/${membro.id}/editar`} className={classesDeBotao("secundario")}>
            Editar cadastro
          </Link>
        )}
      </div>

      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Cartao titulo="Dados básicos">
            <Dados
              linhas={[
                ["Unidade", ou(unidades.find((u) => u.id === membro.unidade_id)?.nome)],
                ["Membro desde", membro.membro_desde ? formatarData(membro.membro_desde) : "—"],
              ]}
            />
          </Cartao>

          {edita ? (
            <Cartao titulo="Dados pessoais">
              <Dados
                linhas={[
                  ["Nascimento", dados?.data_nascimento ? formatarData(dados.data_nascimento) : "—"],
                  ["Sexo", dados?.sexo ? rotuloDe(SEXOS, dados.sexo) : "—"],
                  ["Estado civil", dados?.estado_civil ? rotuloDe(ESTADOS_CIVIS, dados.estado_civil) : "—"],
                  ["CPF", dados?.cpf ? formatarCpf(dados.cpf) : "—"],
                  ["Telefone", dados?.telefone ? formatarTelefone(dados.telefone) : "—"],
                  ["E-mail", ou(dados?.email)],
                  ["Endereço", endereco || "—"],
                  ["Batismo", dados?.data_batismo ? formatarData(dados.data_batismo) : "—"],
                  ["Igreja anterior", ou(dados?.igreja_anterior)],
                  ["Observações", ou(dados?.observacoes)],
                ]}
              />
            </Cartao>
          ) : (
            <p className="rounded-xl border border-dashed border-line-strong p-4 text-sm text-ink-muted">
              Dados pessoais e família ficam visíveis só para quem edita os membros desta unidade.
            </p>
          )}

          {edita && (
            <Cartao titulo="Família">
              {familiares.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhum familiar registrado.</p>
              ) : (
                <ul className="divide-y divide-line text-sm">
                  {familiares.map((f) => (
                    <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-medium">{f.nome}</span>
                        <span className="ml-2 text-ink-muted">
                          {rotuloDe(PARENTESCOS, f.parentesco)}
                          {f.data_nascimento ? ` · nasc. ${formatarData(f.data_nascimento)}` : ""}
                        </span>
                      </span>
                      <Formulario acao={removerFamiliar.bind(null, f.id, membro.id)} rotuloBotao="Remover" variante="perigo" className="flex items-center gap-2" />
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-4 border-t border-line pt-4">
                <Formulario acao={adicionarFamiliar.bind(null, membro.id)} rotuloBotao="Adicionar familiar" variante="secundario">
                  <Campo nome="nome" rotulo="Nome do familiar" required maxLength={160} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Selecao nome="parentesco" rotulo="Parentesco" required vazio="Selecione" opcoes={PARENTESCOS} />
                    <Campo nome="dataNascimento" rotulo="Nascimento" type="date" max={dataHoje} />
                  </div>
                </Formulario>
              </div>
            </Cartao>
          )}
        </div>

        <div className="space-y-4">
          <Cartao titulo="Funções ministeriais">
            {vinculos.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhuma função registrada.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {vinculos.map((v) => (
                  <li key={v.id} className="py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="font-medium">{nomeFuncao.get(v.funcao_id) ?? "—"}</span>
                        <span className="ml-2 text-ink-muted">
                          {v.data_inicio ? `desde ${formatarData(v.data_inicio)}` : ""}
                          {v.data_fim ? ` até ${formatarData(v.data_fim)}` : ""}
                        </span>
                      </span>
                      {v.data_fim ? <Selo>Encerrada</Selo> : <Selo cor="azul">Em exercício</Selo>}
                    </div>
                    {edita && !v.data_fim && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-sm font-medium text-brand-700">Encerrar…</summary>
                        <div className="mt-2 max-w-xs">
                          <Formulario acao={encerrarFuncao.bind(null, v.id, membro.id)} rotuloBotao="Encerrar função" variante="secundario">
                            <Campo nome="dataFim" rotulo="Data de fim" type="date" required defaultValue={dataHoje} max={dataHoje} />
                          </Formulario>
                        </div>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {edita && ativo && (
              <div className="mt-4 border-t border-line pt-4">
                {funcoes.some((f) => f.situacao === "ativa") ? (
                  <Formulario acao={atribuirFuncao.bind(null, membro.id)} rotuloBotao="Atribuir função" variante="secundario">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Selecao
                        nome="funcaoId"
                        rotulo="Função"
                        required
                        vazio="Selecione"
                        opcoes={funcoes.filter((f) => f.situacao === "ativa").map((f) => ({ valor: f.id, rotulo: f.nome }))}
                      />
                      <Campo nome="dataInicio" rotulo="Desde" type="date" max={dataHoje} />
                    </div>
                  </Formulario>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Cadastre as funções em <Link href="/painel/membros/funcoes" className="font-medium text-brand-700 hover:underline">Funções ministeriais</Link>.
                  </p>
                )}
              </div>
            )}
          </Cartao>

          {usaTransferencias && (
            <Cartao titulo="Transferências">
              {transferencias.length === 0 ? (
                <p className="text-sm text-ink-muted">Nenhuma transferência registrada.</p>
              ) : (
                <ul className="divide-y divide-line text-sm">
                  {transferencias.map((t) => (
                    <li key={t.id} className="py-2">
                      <Link href={`/painel/transferencias/${t.id}`} className="font-medium text-brand-700 hover:underline">
                        {t.tipo === "interna" ? "Entre unidades" : `Para ${t.destino_externo}`}
                      </Link>
                      <span className="ml-2 text-ink-muted">
                        {{ pendente: "aguardando o destino", concluida: "concluída", recusada: "recusada", cancelada: "cancelada" }[t.situacao]}
                        {" · "}
                        {formatoMomento.format(new Date(t.criado_em))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {transfere && membro.situacao !== "transferido" && !transferencias.some((t) => t.situacao === "pendente") && (
                <div className="mt-4 border-t border-line pt-4">
                  <Link href={`/painel/transferencias/nova?membro=${membro.id}`} className={classesDeBotao("secundario")}>
                    Transferir membro
                  </Link>
                </div>
              )}
            </Cartao>
          )}

          {edita && (
            <Cartao titulo="Situação">
              <Formulario acao={alterarSituacao.bind(null, membro.id)} rotuloBotao={ativo ? "Inativar membro" : "Reativar membro"} variante={ativo ? "perigo" : "primario"}>
                <input type="hidden" name="situacao" value={ativo ? "inativo" : "ativo"} />
                <Campo
                  nome="motivo"
                  rotulo={ativo ? "Motivo da inativação" : "Observação (opcional)"}
                  required={ativo}
                  maxLength={500}
                  placeholder={ativo ? "Ex.: mudou de cidade, pediu desligamento, falecimento" : ""}
                />
              </Formulario>
              {historico.length > 0 && (
                <div className="mt-4 border-t border-line pt-4">
                  <h3 className="mb-2 text-sm font-semibold text-ink">Histórico</h3>
                  <ul className="space-y-2 text-sm">
                    {historico.map((h) => (
                      <li key={h.id}>
                        <span className="font-medium">{{ inativo: "Inativado", transferido: "Transferido", ativo: "Reativado" }[h.situacao_nova] ?? h.situacao_nova}</span>
                        <span className="text-ink-muted">
                          {" "}
                          em {formatoMomento.format(new Date(h.criado_em))}
                          {h.criado_por ? ` por ${nomeUsuario.get(h.criado_por) ?? "usuário"}` : ""}
                        </span>
                        {h.motivo && <p className="text-ink-muted">{h.motivo}</p>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Cartao>
          )}
        </div>
      </div>
    </>
  );
}
