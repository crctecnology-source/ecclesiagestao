import type { Metadata } from "next";
import { classesDeBotao } from "@/components/ui/botao";
import { BotaoImprimir } from "@/components/ui/imprimir";
import { CabecalhoPagina, Cartao, LinkTexto, Tabela } from "@/components/ui/pagina";
import { filtrosDoRelatorio, parametrosDosFiltros } from "@/features/relatorios/filtros";
import { COLUNAS_RESUMO, funcoesDosMembros, listaDeMembros, resumoDosMembros, type LinhaLista, type ResumoUnidade } from "@/features/relatorios/membros";
import { comMaiuscula, formatarData, hoje } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Relatório de membros" };

const classeFiltro = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink";
const NOME_MES = (m: number) => comMaiuscula(new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, m - 1, 1))));

function LinkCsv({ secao, consulta }: { secao: string; consulta: string }) {
  return (
    <a href={`/painel/relatorios/membros/csv?secao=${secao}&${consulta}`} className={classesDeBotao("secundario", "print:hidden")} download>
      Baixar CSV
    </a>
  );
}

function Lista({ titulo, linhas, vazio, rotuloData, csv }: { titulo: string; linhas: LinhaLista[]; vazio: string; rotuloData: string; csv: React.ReactNode }) {
  return (
    <Cartao titulo={titulo}>
      <div className="mb-3 flex justify-end">{csv}</div>
      <Tabela
        linhas={linhas}
        chave={(l) => `${l.unidade}-${l.nome}-${l.data}`}
        vazio={vazio}
        colunas={[
          { titulo: "Nome", valor: (l) => l.nome },
          { titulo: rotuloData, valor: (l) => l.data },
          { titulo: "Unidade", valor: (l) => l.unidade },
          ...(linhas.some((l) => l.detalhe) ? [{ titulo: "Situação", valor: (l: LinhaLista) => l.detalhe ?? "—" }] : []),
        ]}
      />
    </Cartao>
  );
}

export default async function RelatorioMembrosPage({ searchParams }: { searchParams: Promise<{ inicio?: string; fim?: string; mes?: string }> }) {
  const [{ organizacao }, parametros] = await Promise.all([exigirPermissao("relatorios", 1), searchParams]);
  const podeMembros = pode(organizacao.permissoes, "membros", 1);
  const editaMembros = pode(organizacao.permissoes, "membros", 2);
  const f = filtrosDoRelatorio(parametros, hoje());
  const consulta = parametrosDosFiltros(f);

  const [resumo, funcoes, aniversariantes, entradas, saidas] = podeMembros
    ? await Promise.all([
        resumoDosMembros(organizacao.id, f),
        funcoesDosMembros(organizacao.id),
        editaMembros ? listaDeMembros(organizacao.id, "aniversariantes", f) : [],
        editaMembros ? listaDeMembros(organizacao.id, "entradas", f) : [],
        editaMembros ? listaDeMembros(organizacao.id, "saidas", f) : [],
      ])
    : [[], [], [], [], []];

  const total: ResumoUnidade = {
    unidade_id: "total",
    unidade: "Total",
    igreja: "",
    ...Object.fromEntries(COLUNAS_RESUMO.map((c) => [c.campo, resumo.reduce((s, l) => s + (l[c.campo] as number), 0)])),
  } as ResumoUnidade;

  return (
    <>
      <CabecalhoPagina
        titulo="Relatório de membros"
        descricao={`Período de ${formatarData(f.inicio)} a ${formatarData(f.fim)}. Situação atual e movimentos no período, só das unidades que você pode ver.`}
      />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3 print:hidden" aria-label="Filtros do relatório">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">De</span>
          <input type="date" name="inicio" defaultValue={f.inicio} className={classeFiltro} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Até</span>
          <input type="date" name="fim" defaultValue={f.fim} className={classeFiltro} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Aniversariantes de</span>
          <select name="mes" defaultValue={String(f.mes)} className={classeFiltro}>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {NOME_MES(i + 1)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={classesDeBotao("primario")}>
          Atualizar
        </button>
        <BotaoImprimir />
      </form>

      {!podeMembros ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-sm text-ink-muted">Você não tem acesso ao módulo Membros, então não há relatório de membros para mostrar.</p>
      ) : (
        <div className="space-y-6">
          <Cartao titulo="Por unidade">
            <div className="mb-3 flex justify-end">
              <LinkCsv secao="resumo" consulta={consulta} />
            </div>
            <Tabela
              linhas={resumo.length > 1 ? [...resumo, total] : resumo}
              chave={(l) => l.unidade_id}
              vazio="Nenhuma unidade no relatório."
              colunas={[
                { titulo: "Unidade", valor: (l) => (l.unidade_id === "total" ? <strong>Total</strong> : `${l.unidade} (${l.igreja})`) },
                ...COLUNAS_RESUMO.map((c) => ({ titulo: c.titulo, valor: (l: ResumoUnidade) => l[c.campo] as number })),
              ]}
            />
            <p className="mt-3 text-xs text-ink-muted">
              Ativos, inativos e transferidos: situação hoje. Entradas: “membro desde” no período. Saídas: inativação ou transferência para outra igreja no período.
              Recebidos e enviados: transferências entre unidades concluídas no período. Batizados: data de batismo no período.
            </p>
          </Cartao>

          <Cartao titulo="Funções ministeriais em exercício">
            <div className="mb-3 flex justify-end">
              <LinkCsv secao="funcoes" consulta={consulta} />
            </div>
            <Tabela
              linhas={funcoes}
              chave={(l) => `${l.unidade_id}-${l.funcao}`}
              vazio="Nenhuma função em exercício."
              colunas={[
                { titulo: "Unidade", valor: (l) => l.unidade },
                { titulo: "Função", valor: (l) => l.funcao },
                { titulo: "Membros", valor: (l) => l.total },
              ]}
            />
          </Cartao>

          {editaMembros ? (
            <>
              <Lista
                titulo={`Aniversariantes de ${NOME_MES(f.mes).toLowerCase()}`}
                linhas={aniversariantes}
                vazio="Nenhum aniversariante (só membros ativos com data de nascimento)."
                rotuloData="Dia"
                csv={<LinkCsv secao="aniversariantes" consulta={consulta} />}
              />
              <Lista titulo="Entradas no período" linhas={entradas} vazio="Nenhuma entrada no período." rotuloData="Membro desde" csv={<LinkCsv secao="entradas" consulta={consulta} />} />
              <Lista titulo="Saídas no período" linhas={saidas} vazio="Nenhuma saída no período." rotuloData="Data" csv={<LinkCsv secao="saidas" consulta={consulta} />} />
              <p className="text-xs text-ink-muted">
                As listas trazem só nome, data e unidade, das unidades em que você edita membros. Contato, documentos e endereço ficam na{" "}
                <LinkTexto href="/painel/membros">ficha de cada membro</LinkTexto>.
              </p>
            </>
          ) : (
            <p className="text-sm text-ink-muted">Listas com nomes (aniversariantes, entradas e saídas) aparecem para quem edita membros.</p>
          )}
        </div>
      )}
    </>
  );
}
