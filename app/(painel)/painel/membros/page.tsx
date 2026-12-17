import type { Metadata } from "next";
import { CabecalhoPagina, Cartao, LinkTexto, Selo, Tabela } from "@/components/ui/pagina";
import {
  LIMITE_LISTA_MEMBROS,
  contarMembros,
  listarFuncoesDosMembros,
  listarFuncoesMinisteriais,
  listarMembros,
  textoDeBusca,
  unidadesComNivelEmMembros,
} from "@/features/membros/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuMembros } from "./submenu";

export const metadata: Metadata = { title: "Membros" };

type Filtros = { busca?: string; unidade?: string; situacao?: string };

const classeFiltro = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink";

export default async function MembrosPage({ searchParams }: { searchParams: Promise<Filtros> }) {
  const [{ organizacao }, filtros] = await Promise.all([exigirPermissao("membros", 1), searchParams]);
  const busca = textoDeBusca(filtros.busca);
  const unidadeId = filtros.unidade && /^[0-9a-f-]{36}$/.test(filtros.unidade) ? filtros.unidade : undefined;
  const situacao = filtros.situacao === "inativo" || filtros.situacao === "transferido" || filtros.situacao === "todos" ? filtros.situacao : "ativo";

  const [membros, totais, unidades, funcoes, vinculos, editaveis] = await Promise.all([
    listarMembros(organizacao.id, { busca, unidadeId, situacao: situacao === "todos" ? undefined : situacao }),
    contarMembros(organizacao.id),
    listarUnidades(organizacao.id),
    listarFuncoesMinisteriais(organizacao.id),
    listarFuncoesDosMembros(organizacao.id),
    unidadesComNivelEmMembros(organizacao.id, 2),
  ]);
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const nomeFuncao = new Map(funcoes.map((f) => [f.id, f.nome]));
  const funcoesDe = new Map<string, string[]>();
  for (const v of vinculos) funcoesDe.set(v.membro_id, [...(funcoesDe.get(v.membro_id) ?? []), nomeFuncao.get(v.funcao_id) ?? "—"]);

  return (
    <>
      <CabecalhoPagina
        titulo="Membros"
        descricao="Membros de cada unidade. Dados pessoais e família aparecem só para quem edita o cadastro."
        acao={editaveis.size > 0 ? { href: "/painel/membros/novo", rotulo: "Novo membro" } : undefined}
      />
      <SubmenuMembros atual="membros" />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Cartao>
          <p className="text-xs font-medium text-ink-muted uppercase">Membros ativos</p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">{totais.ativo}</p>
        </Cartao>
        <Cartao>
          <p className="text-xs font-medium text-ink-muted uppercase">Inativos</p>
          <p className="mt-1 text-xl font-semibold text-ink tabular-nums">{totais.inativo}</p>
        </Cartao>
      </div>

      <form method="get" className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtros">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Nome</span>
          <input type="search" name="busca" defaultValue={busca} placeholder="Buscar pelo nome" className={classeFiltro} />
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Unidade</span>
          <select name="unidade" defaultValue={unidadeId ?? ""} className={classeFiltro}>
            <option value="">Todas</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-ink">Situação</span>
          <select name="situacao" defaultValue={situacao} className={classeFiltro}>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
            <option value="transferido">Transferidos</option>
            <option value="todos">Todos</option>
          </select>
        </label>
        <div className="flex items-end">
          <button type="submit" className="h-10 w-full rounded-lg bg-brand-800 px-4 text-sm font-semibold text-white hover:bg-brand-900">
            Filtrar
          </button>
        </div>
      </form>

      {membros.length >= LIMITE_LISTA_MEMBROS && (
        <p className="mb-3 text-sm text-alerta-700">Mostrando os primeiros {LIMITE_LISTA_MEMBROS} membros. Use a busca ou os filtros para encontrar os demais.</p>
      )}

      <Tabela
        linhas={membros}
        chave={(m) => m.id}
        vazio={busca || unidadeId ? "Nenhum membro encontrado com estes filtros." : "Nenhum membro cadastrado nas unidades que você acessa."}
        colunas={[
          { titulo: "Nome", valor: (m) => <LinkTexto href={`/painel/membros/${m.id}`}>{m.nome}</LinkTexto> },
          { titulo: "Unidade", valor: (m) => nomeUnidade.get(m.unidade_id) ?? "—" },
          { titulo: "Funções", valor: (m) => (funcoesDe.get(m.id) ?? []).join(", ") || "—" },
          { titulo: "Situação", valor: (m) => (m.situacao === "ativo" ? <Selo cor="verde">Ativo</Selo> : m.situacao === "transferido" ? <Selo cor="azul">Transferido</Selo> : <Selo>Inativo</Selo>) },
        ]}
      />
    </>
  );
}
