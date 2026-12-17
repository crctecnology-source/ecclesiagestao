import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import {
  agendarInscricao,
  aprovarInscricao,
  desagendarInscricao,
  desfazerPreparacao,
  desistirInscricao,
  recusarInscricao,
  registrarBatismo,
  registrarPreparacao,
} from "@/features/batismo/actions";
import {
  lerCelebracao,
  lerDuplicidadesInscricao,
  lerInscricao,
  listarCelebracoes,
  membrosSugeridos,
  nomesDeUsuarios,
  type Celebracao,
} from "@/features/batismo/consultas";
import { RELACOES_COM_IGREJA, idadeEm } from "@/features/batismo/schemas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { formatarCpf } from "@/lib/cpf";
import { formatarData, hoje } from "@/lib/datas";
import { formatarTelefone } from "@/lib/formularios";
import { rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { Dados, SELO_INSCRICAO, formatoMomento, quando } from "../../comum";

export const metadata: Metadata = { title: "Inscrição para o batismo" };

const ou = (v: string | null | undefined) => v || "—";

export default async function InscricaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("batismo", 2), params]);
  const i = await lerInscricao(organizacao.id, id);
  const aberta = i.situacao === "pendente" || i.situacao === "aprovada";
  const [unidades, editaMembros, editaBatismo, duplicidades, agendadas, celebracao, sugeridos, nomes] = await Promise.all([
    listarUnidades(organizacao.id),
    unidadesComNivel(organizacao.id, "membros", 2),
    unidadesComNivel(organizacao.id, "batismo", 2),
    aberta ? lerDuplicidadesInscricao(i.id) : Promise.resolve(null),
    i.situacao === "aprovada" ? listarCelebracoes(organizacao.id, "agendada") : Promise.resolve([] as Celebracao[]),
    i.celebracao_id ? lerCelebracao(organizacao.id, i.celebracao_id) : Promise.resolve(null),
    i.situacao === "aprovada" && i.celebracao_id ? membrosSugeridos(organizacao.id, i) : Promise.resolve([]),
    nomesDeUsuarios([i.analisado_por, i.registrado_por]),
  ]);
  const dataHoje = hoje();
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const idade = idadeEm(i.data_nascimento, dataHoje);

  const alertas = duplicidades
    ? [
        duplicidades.membro_ja_batizado && "Já existe um membro com este CPF ou com o mesmo nome e nascimento que tem data de batismo na ficha.",
        duplicidades.cpf_de_membro && "Já existe um membro com este CPF na organização. Ao registrar o batismo, ligue a inscrição a ele.",
        !duplicidades.cpf_de_membro && duplicidades.nome_e_nascimento_de_membro && "Já existe um membro com o mesmo nome e data de nascimento.",
        duplicidades.outras_inscricoes_abertas > 0 && `Há ${duplicidades.outras_inscricoes_abertas} outra(s) inscrição(ões) em andamento para a mesma pessoa.`,
      ].filter((a): a is string => Boolean(a))
    : [];

  const celebracoesPermitidas = agendadas.filter((c) => editaBatismo.has(c.unidade_id));
  const podeRegistrar = celebracao !== null && celebracao.situacao === "agendada" && celebracao.data <= dataHoje;
  const opcoesCadastro = [
    ...sugeridos
      .filter((m) => editaMembros.has(m.unidade_id))
      .map((m) => ({
        valor: `membro:${m.id}`,
        rotulo: `Ligar a ${m.nome} (${nomeUnidade.get(m.unidade_id) ?? "—"})${m.data_batismo ? ` · já tem batismo em ${formatarData(m.data_batismo)}` : ""}`,
      })),
    ...(duplicidades?.cpf_de_membro
      ? []
      : unidades.filter((u) => editaMembros.has(u.id) && u.situacao === "ativa").map((u) => ({ valor: `unidade:${u.id}`, rotulo: `Criar membro em ${u.nome}` }))),
    { valor: "nenhum", rotulo: "Não alterar o cadastro de membros" },
  ];

  return (
    <>
      <CabecalhoPagina titulo={i.nome} descricao={`Inscrição enviada em ${formatoMomento.format(new Date(i.criado_em))}`} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {SELO_INSCRICAO[i.situacao]}
        <Link href={`/painel/batismo?situacao=${i.situacao}`} className="text-sm font-medium text-brand-700 hover:underline">
          Voltar às inscrições
        </Link>
      </div>

      {alertas.length > 0 && (
        <div role="alert" className="mb-4 max-w-5xl space-y-1 rounded-lg border border-alerta-200 bg-alerta-50 p-3 text-sm text-alerta-700">
          <p className="font-semibold">Possível duplicidade</p>
          <ul className="list-disc pl-5">
            {alertas.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <Cartao titulo="Dados enviados">
            <Dados
              linhas={[
                ["Unidade do link", ou(nomeUnidade.get(i.unidade_id))],
                ["Nascimento", `${formatarData(i.data_nascimento)} (${idade} anos)`],
                ["CPF", i.cpf ? formatarCpf(i.cpf) : "—"],
                ["Telefone", i.telefone ? formatarTelefone(i.telefone) : "—"],
                ["E-mail", ou(i.email)],
                ["Relação com a igreja", rotuloDe(RELACOES_COM_IGREJA, i.relacao_com_igreja)],
                ["Mensagem", ou(i.mensagem)],
                ...(i.responsavel_nome
                  ? ([
                      ["Responsável", i.responsavel_nome],
                      ["Telefone do responsável", i.responsavel_telefone ? formatarTelefone(i.responsavel_telefone) : "—"],
                    ] as [string, string][])
                  : []),
                [
                  "Aceite (LGPD)",
                  `${formatoMomento.format(new Date(i.consentimento_em))} · texto ${i.consentimento_versao} · ${i.consentimento_por === "responsavel" ? "dado pelo responsável" : "dado pelo candidato"}`,
                ],
              ]}
            />
          </Cartao>
          {i.situacao !== "pendente" && (
            <Cartao titulo="Histórico">
              <Dados
                linhas={[
                  ["Análise", i.analisado_em ? `${i.situacao === "recusada" ? "Recusada" : "Aprovada"} por ${ou(nomes.get(i.analisado_por ?? ""))} em ${formatoMomento.format(new Date(i.analisado_em))}` : "—"],
                  ["Preparação", i.preparacao_concluida_em ? `Concluída em ${formatarData(i.preparacao_concluida_em)}` : "Não concluída"],
                  ["Celebração", celebracao ? <Link key="c" href={`/painel/batismo/celebracoes/${celebracao.id}`} className="text-brand-700 hover:underline">{quando(celebracao)}</Link> : "—"],
                  ...(i.situacao === "batizada"
                    ? ([
                        ["Batismo", `${formatarData(i.batizado_em!)} · registrado por ${ou(nomes.get(i.registrado_por ?? ""))}`],
                        ["Membro", i.membro_id ? <Link key="m" href={`/painel/membros/${i.membro_id}`} className="text-brand-700 hover:underline">Abrir ficha</Link> : "Cadastro de membros não alterado"],
                      ] as [string, React.ReactNode][])
                    : []),
                  ...(i.motivo ? ([["Motivo", i.motivo]] as [string, string][]) : []),
                ]}
              />
            </Cartao>
          )}
        </div>

        <div className="space-y-4">
          {i.situacao === "pendente" && (
            <>
              <Cartao titulo="Aprovar">
                <p className="mb-3 text-sm text-ink-muted">Aprovar inclui o candidato na preparação. O batismo só é registrado depois da celebração.</p>
                <Formulario acao={aprovarInscricao.bind(null, i.id)} rotuloBotao="Aprovar inscrição" />
              </Cartao>
              <Cartao titulo="Recusar">
                <Formulario acao={recusarInscricao.bind(null, i.id)} rotuloBotao="Recusar inscrição" variante="perigo">
                  <Campo nome="motivo" rotulo="Motivo" required maxLength={500} placeholder="Ex.: inscrição duplicada, já é batizado(a)" />
                </Formulario>
              </Cartao>
            </>
          )}

          {i.situacao === "aprovada" && (
            <>
              <Cartao titulo="1. Preparação">
                {i.preparacao_concluida_em ? (
                  <>
                    <p className="mb-3 text-sm text-ink">Concluída em {formatarData(i.preparacao_concluida_em)}.</p>
                    <Formulario acao={desfazerPreparacao.bind(null, i.id)} rotuloBotao="Desmarcar preparação" variante="secundario" />
                  </>
                ) : (
                  <Formulario acao={registrarPreparacao.bind(null, i.id)} rotuloBotao="Registrar preparação concluída">
                    <Campo nome="data" rotulo="Concluída em" type="date" required max={dataHoje} defaultValue={dataHoje} />
                  </Formulario>
                )}
              </Cartao>

              <Cartao titulo="2. Celebração">
                {celebracao ? (
                  <>
                    <p className="mb-3 text-sm text-ink">
                      Agendado(a) para{" "}
                      <Link href={`/painel/batismo/celebracoes/${celebracao.id}`} className="font-medium text-brand-700 hover:underline">
                        {quando(celebracao)}
                      </Link>{" "}
                      ({nomeUnidade.get(celebracao.unidade_id) ?? "—"}{celebracao.local ? ` · ${celebracao.local}` : ""}).
                    </p>
                    <Formulario acao={desagendarInscricao.bind(null, i.id)} rotuloBotao="Tirar da celebração" variante="secundario" />
                  </>
                ) : celebracoesPermitidas.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    Nenhuma celebração agendada.{" "}
                    <Link href="/painel/batismo/celebracoes/nova" className="font-medium text-brand-700 hover:underline">
                      Criar celebração
                    </Link>
                  </p>
                ) : (
                  <Formulario acao={agendarInscricao.bind(null, i.id)} rotuloBotao="Agendar">
                    <Selecao
                      nome="celebracaoId"
                      rotulo="Celebração"
                      required
                      vazio="Selecione"
                      opcoes={celebracoesPermitidas.map((c) => ({
                        valor: c.id,
                        rotulo: `${quando(c)} · ${nomeUnidade.get(c.unidade_id) ?? "—"}${c.local ? ` · ${c.local}` : ""}`,
                      }))}
                    />
                    {!i.preparacao_concluida_em && <p className="text-xs text-ink-muted">A preparação ainda não foi registrada como concluída.</p>}
                  </Formulario>
                )}
              </Cartao>

              <Cartao titulo="3. Registrar batismo">
                {!celebracao ? (
                  <p className="text-sm text-ink-muted">Agende o candidato numa celebração primeiro.</p>
                ) : !podeRegistrar ? (
                  <p className="text-sm text-ink-muted">O registro fica disponível a partir de {formatarData(celebracao.data)}, data da celebração.</p>
                ) : (
                  <Formulario acao={registrarBatismo.bind(null, i.id)} rotuloBotao="Registrar batismo realizado">
                    <p className="text-sm text-ink-muted">
                      Data do batismo: {formatarData(celebracao.data)}. Escolha o que fazer no cadastro de membros; nada é feito sem a sua escolha.
                    </p>
                    <Selecao nome="cadastro" rotulo="Cadastro de membros" required vazio="Selecione" opcoes={opcoesCadastro} />
                    {sugeridos.length === 0 && (
                      <p className="text-xs text-ink-muted">Nenhum membro com o mesmo CPF ou nome. Se o candidato já é membro com outro nome, registre sem alterar e atualize a ficha.</p>
                    )}
                  </Formulario>
                )}
              </Cartao>

              <Cartao titulo="Desistência">
                <Formulario acao={desistirInscricao.bind(null, i.id)} rotuloBotao="Registrar desistência" variante="perigo">
                  <Campo nome="motivo" rotulo="Motivo" required maxLength={500} placeholder="Ex.: mudou de cidade, pediu para adiar" />
                </Formulario>
              </Cartao>
            </>
          )}
        </div>
      </div>
    </>
  );
}
