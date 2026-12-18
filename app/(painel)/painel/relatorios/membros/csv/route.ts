import { NextResponse, type NextRequest } from "next/server";
import { SECOES_MEMBROS, filtrosDoRelatorio, type SecaoMembros } from "@/features/relatorios/filtros";
import { COLUNAS_RESUMO, funcoesDosMembros, listaDeMembros, resumoDosMembros, type LinhaLista } from "@/features/relatorios/membros";
import { paraCsv, type ColunaCsv } from "@/lib/csv";
import { hoje } from "@/lib/datas";
import { pode } from "@/lib/permissoes";
import { obterContexto } from "@/lib/sessao";

/**
 * CSV do relatório de membros. Confere a sessão e o acesso a Relatórios; os
 * dados vêm das mesmas funções da tela (as listas com nomes só para quem edita
 * membros na unidade). Nada fica em cache.
 */
const COLUNAS_LISTA: Record<"aniversariantes" | "entradas" | "saidas", ColunaCsv<LinhaLista>[]> = {
  aniversariantes: [
    { titulo: "Nome", valor: (l) => l.nome },
    { titulo: "Dia", valor: (l) => l.data },
    { titulo: "Unidade", valor: (l) => l.unidade },
  ],
  entradas: [
    { titulo: "Nome", valor: (l) => l.nome },
    { titulo: "Membro desde", valor: (l) => l.data },
    { titulo: "Unidade", valor: (l) => l.unidade },
  ],
  saidas: [
    { titulo: "Nome", valor: (l) => l.nome },
    { titulo: "Data", valor: (l) => l.data },
    { titulo: "Situação", valor: (l) => l.detalhe },
    { titulo: "Unidade", valor: (l) => l.unidade },
  ],
};

export async function GET(request: NextRequest) {
  const contexto = await obterContexto();
  const organizacao = contexto?.organizacao;
  if (!organizacao || !pode(organizacao.permissoes, "relatorios", 1) || !pode(organizacao.permissoes, "membros", 1)) {
    return new NextResponse("Não encontrado.", { status: 404 });
  }
  const p = request.nextUrl.searchParams;
  const secao = p.get("secao") as SecaoMembros;
  if (!SECOES_MEMBROS.includes(secao)) return new NextResponse("Relatório inválido.", { status: 400 });
  const f = filtrosDoRelatorio({ inicio: p.get("inicio") ?? undefined, fim: p.get("fim") ?? undefined, mes: p.get("mes") ?? undefined }, hoje());

  let csv: string;
  if (secao === "resumo") {
    const linhas = await resumoDosMembros(organizacao.id, f);
    csv = paraCsv(linhas, [
      { titulo: "Igreja", valor: (l) => l.igreja },
      { titulo: "Unidade", valor: (l) => l.unidade },
      ...COLUNAS_RESUMO.map((c) => ({ titulo: c.titulo, valor: (l: (typeof linhas)[number]) => l[c.campo] as number })),
    ]);
  } else if (secao === "funcoes") {
    csv = paraCsv(await funcoesDosMembros(organizacao.id), [
      { titulo: "Unidade", valor: (l) => l.unidade },
      { titulo: "Função", valor: (l) => l.funcao },
      { titulo: "Membros", valor: (l) => l.total },
    ]);
  } else {
    if (!pode(organizacao.permissoes, "membros", 2)) return new NextResponse("Não encontrado.", { status: 404 });
    csv = paraCsv(await listaDeMembros(organizacao.id, secao, f), COLUNAS_LISTA[secao]);
  }

  const nome = secao === "aniversariantes" ? `membros-aniversariantes-mes-${f.mes}` : `membros-${secao}-${f.inicio}-a-${f.fim}`;
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nome}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
