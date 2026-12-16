import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, Selo } from "@/components/ui/pagina";
import { aprovarSolicitacao, recusarSolicitacao } from "@/features/secretaria/actions";
import { lerDuplicidades, lerSolicitacao, unidadesComNivel } from "@/features/secretaria/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { formatarCpf } from "@/lib/cpf";
import { formatarData } from "@/lib/datas";
import { formatarTelefone } from "@/lib/formularios";
import { ESTADOS_CIVIS, SEXOS, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Solicitação de cadastro" };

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

export default async function SolicitacaoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("secretaria", 2), params]);
  const s = await lerSolicitacao(organizacao.id, id);
  const [unidades, editaMembros, duplicidades] = await Promise.all([
    listarUnidades(organizacao.id),
    unidadesComNivel(organizacao.id, "membros", 2),
    s.situacao === "pendente" ? lerDuplicidades(s.id) : Promise.resolve(null),
  ]);
  let analista: string | null = null;
  if (s.analisado_por) {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.from("perfis").select("nome").eq("id", s.analisado_por).maybeSingle();
    analista = data?.nome ?? "usuário";
  }
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const unidadesParaAprovar = unidades.filter((u) => editaMembros.has(u.id) && u.situacao === "ativa");
  const endereco = [
    s.logradouro && `${s.logradouro}${s.numero ? `, ${s.numero}` : ""}`,
    s.complemento,
    s.bairro,
    s.cidade && `${s.cidade}${s.uf ? `/${s.uf}` : ""}`,
    s.cep && `CEP ${s.cep.replace(/(\d{5})(\d{3})/, "$1-$2")}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const alertas = duplicidades
    ? [
        duplicidades.cpf_de_membro && "Já existe um membro com este CPF na organização. A aprovação será recusada; confira o cadastro existente.",
        duplicidades.email_de_membro && "Já existe um membro com este e-mail na organização.",
        duplicidades.nome_e_nascimento_de_membro && "Já existe um membro com o mesmo nome e data de nascimento.",
        duplicidades.outras_solicitacoes_pendentes > 0 &&
          `Há ${duplicidades.outras_solicitacoes_pendentes} outra(s) solicitação(ões) pendente(s) com o mesmo CPF ou e-mail.`,
      ].filter((a): a is string => Boolean(a))
    : [];

  return (
    <>
      <CabecalhoPagina titulo={s.nome} descricao={`Solicitação enviada em ${formatoMomento.format(new Date(s.criado_em))}`} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {s.situacao === "pendente" ? <Selo cor="alerta">Pendente</Selo> : s.situacao === "aprovada" ? <Selo cor="verde">Aprovada</Selo> : <Selo>Recusada</Selo>}
        <Link href="/painel/secretaria" className="text-sm font-medium text-brand-700 hover:underline">
          Voltar às solicitações
        </Link>
      </div>

      {alertas.length > 0 && (
        <div role="alert" className="mb-4 max-w-5xl space-y-1 rounded-lg border border-alerta-200 bg-alerta-50 p-3 text-sm text-alerta-700">
          <p className="font-semibold">Possível cadastro duplicado</p>
          <ul className="list-disc pl-5">
            {alertas.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <Cartao titulo="Dados enviados">
          <Dados
            linhas={[
              ["Unidade do link", ou(nomeUnidade.get(s.unidade_id))],
              ["Nascimento", s.data_nascimento ? formatarData(s.data_nascimento) : "—"],
              ["Sexo", s.sexo ? rotuloDe(SEXOS, s.sexo) : "—"],
              ["Estado civil", s.estado_civil ? rotuloDe(ESTADOS_CIVIS, s.estado_civil) : "—"],
              ["CPF", s.cpf ? formatarCpf(s.cpf) : "—"],
              ["Telefone", s.telefone ? formatarTelefone(s.telefone) : "—"],
              ["E-mail", ou(s.email)],
              ["Endereço", endereco || "—"],
              ["Batismo", s.data_batismo ? formatarData(s.data_batismo) : "—"],
              ["Igreja anterior", ou(s.igreja_anterior)],
              ["Mensagem", ou(s.mensagem)],
              ["Aceite (LGPD)", `${formatoMomento.format(new Date(s.consentimento_em))} · texto ${s.consentimento_versao}`],
            ]}
          />
        </Cartao>

        <div className="space-y-4">
          {s.situacao === "pendente" ? (
            <>
              <Cartao titulo="Aprovar">
                {unidadesParaAprovar.length === 0 ? (
                  <p className="text-sm text-ink-muted">Para aprovar, é preciso poder cadastrar membros em alguma unidade.</p>
                ) : (
                  <Formulario acao={aprovarSolicitacao.bind(null, s.id)} rotuloBotao="Aprovar e criar membro">
                    <p className="text-sm text-ink-muted">O membro é criado com os dados enviados. Família e funções você completa na ficha.</p>
                    <Selecao
                      nome="unidadeId"
                      rotulo="Unidade do membro"
                      required
                      opcoes={unidadesParaAprovar.map((u) => ({ valor: u.id, rotulo: u.nome }))}
                      defaultValue={unidadesParaAprovar.some((u) => u.id === s.unidade_id) ? s.unidade_id : ""}
                      vazio="Selecione"
                    />
                  </Formulario>
                )}
              </Cartao>
              <Cartao titulo="Recusar">
                <Formulario acao={recusarSolicitacao.bind(null, s.id)} rotuloBotao="Recusar solicitação" variante="perigo">
                  <Campo nome="motivo" rotulo="Motivo" required maxLength={500} placeholder="Ex.: já é membro, cadastro de teste, dados incompletos" />
                </Formulario>
              </Cartao>
            </>
          ) : (
            <Cartao titulo="Análise">
              <Dados
                linhas={[
                  ["Resultado", s.situacao === "aprovada" ? "Aprovada" : "Recusada"],
                  ["Por", ou(analista)],
                  ["Em", s.analisado_em ? formatoMomento.format(new Date(s.analisado_em)) : "—"],
                  ...(s.motivo_recusa ? ([["Motivo", s.motivo_recusa]] as [string, string][]) : []),
                  ...(s.membro_id
                    ? ([["Membro", <Link key="m" href={`/painel/membros/${s.membro_id}`} className="text-brand-700 hover:underline">Abrir ficha</Link>]] as [string, React.ReactNode][])
                    : []),
                ]}
              />
            </Cartao>
          )}
        </div>
      </div>
    </>
  );
}
