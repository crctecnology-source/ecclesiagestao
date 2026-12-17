import type { Metadata } from "next";
import Link from "next/link";
import { CabecalhoPagina, Cartao, LinkTexto, Tabela } from "@/components/ui/pagina";
import { LIMITE_LISTA_DOCUMENTOS, alcanceDocumentos, contarVencimentos, listarDocumentos, listarTipos } from "@/features/documentos/consultas";
import { FILTROS_DOCUMENTOS, type FiltroDocumentos } from "@/features/documentos/schemas";
import { listarPessoasJuridicas, listarUnidades } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { hoje as hojeEmBrasilia } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuDocumentos, Vencimento } from "./comum";

export const metadata: Metadata = { title: "Documentos e licenças" };

export default async function DocumentosPage({ searchParams }: { searchParams: Promise<{ filtro?: string }> }) {
  const [{ organizacao }, parametros] = await Promise.all([exigirPermissao("documentos", 1), searchParams]);
  const filtro = (FILTROS_DOCUMENTOS.some((f) => f.valor === parametros.filtro) ? parametros.filtro : "ativos") as FiltroDocumentos;
  const hoje = hojeEmBrasilia();
  const [documentos, contagem, tipos, unidades, cnpjs, alcance] = await Promise.all([
    listarDocumentos(organizacao.id, filtro, hoje),
    contarVencimentos(organizacao.id, hoje),
    listarTipos(organizacao.id),
    listarUnidades(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    alcanceDocumentos(organizacao.id, 2),
  ]);
  const nomeTipo = new Map(tipos.map((t) => [t.id, t.nome]));
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const nomeCnpj = new Map(cnpjs.map((p) => [p.id, `${p.razao_social} (${formatarCnpj(p.cnpj)})`]));
  const cadastra = alcance.unidades.size > 0 || alcance.cnpjs.size > 0;

  return (
    <>
      <CabecalhoPagina
        titulo="Documentos e licenças"
        descricao="Alvarás, licenças, estatutos, atas e certidões de cada unidade ou CNPJ, com validade e histórico de renovações."
        acao={cadastra ? { href: "/painel/documentos/novo", rotulo: "Novo documento" } : undefined}
      />
      <SubmenuDocumentos atual="documentos" />
      {(contagem.vencidos > 0 || contagem.vencendo > 0) && (
        <Cartao className="mb-4">
          <p className="text-sm text-ink">
            {contagem.vencidos > 0 && (
              <Link href="/painel/documentos?filtro=vencidos" className="font-semibold text-perigo-700 hover:underline">
                {contagem.vencidos} vencido(s)
              </Link>
            )}
            {contagem.vencidos > 0 && contagem.vencendo > 0 && " · "}
            {contagem.vencendo > 0 && (
              <Link href="/painel/documentos?filtro=vencendo" className="font-semibold text-alerta-700 hover:underline">
                {contagem.vencendo} vence(m) nos próximos 60 dias
              </Link>
            )}
          </p>
        </Cartao>
      )}
      <nav aria-label="Filtrar documentos" className="mb-4 flex flex-wrap gap-2">
        {FILTROS_DOCUMENTOS.map((f) => (
          <Link
            key={f.valor}
            href={`/painel/documentos?filtro=${f.valor}`}
            aria-current={f.valor === filtro ? "page" : undefined}
            className={`rounded-full border px-3 py-1 text-sm ${
              f.valor === filtro ? "border-brand-800 bg-brand-800 text-white" : "border-line-strong text-ink hover:bg-canvas"
            }`}
          >
            {f.rotulo}
          </Link>
        ))}
      </nav>
      <Tabela
        linhas={documentos}
        chave={(d) => d.id}
        vazio={tipos.length === 0 ? "Nenhum documento. Comece pelos tipos de documento." : "Nenhum documento neste filtro."}
        colunas={[
          { titulo: "Documento", valor: (d) => <LinkTexto href={`/painel/documentos/${d.id}`}>{d.titulo}</LinkTexto> },
          { titulo: "Tipo", valor: (d) => nomeTipo.get(d.tipo_id) ?? "—" },
          {
            titulo: "Pertence a",
            valor: (d) => (d.unidade_id ? nomeUnidade.get(d.unidade_id) ?? "—" : `CNPJ ${nomeCnpj.get(d.pessoa_juridica_id ?? "") ?? "—"}`),
          },
          { titulo: "Vencimento", valor: (d) => <Vencimento documento={d} hoje={hoje} /> },
        ]}
      />
      {documentos.length === LIMITE_LISTA_DOCUMENTOS && (
        <p className="mt-2 text-xs text-ink-muted">Mostrando os {LIMITE_LISTA_DOCUMENTOS} primeiros. Use os filtros para encontrar os demais.</p>
      )}
    </>
  );
}
