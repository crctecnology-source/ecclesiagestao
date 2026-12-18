import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LinkTexto } from "@/components/ui/pagina";
import { lerDadosPessoais } from "@/features/membros/consultas";
import { lerOrganizacao } from "@/features/organizacao/consultas";
import { lerTransferencia, unidadesDaOrganizacao } from "@/features/transferencias/consultas";
import { formatarData } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BotaoImprimir } from "@/components/ui/imprimir";

export const metadata: Metadata = { title: "Carta de transferência" };

const DATA_EXTENSO = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });

/**
 * Carta de transferência para impressão (saída para outra igreja).
 * Datas de entrada e batismo só aparecem se quem imprime pode vê-las (RLS dos membros).
 */
export default async function CartaPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("transferencias", 1), params]);
  const t = await lerTransferencia(organizacao.id, id);
  if (t.tipo !== "externa" || !t.data_transferencia) notFound();
  const supabase = await createSupabaseServerClient();
  const [org, unidades, membro, dados] = await Promise.all([
    lerOrganizacao(organizacao.id),
    unidadesDaOrganizacao(organizacao.id),
    supabase.from("membros").select("membro_desde").eq("id", t.membro_id).maybeSingle().then((r) => r.data),
    lerDadosPessoais(t.membro_id).catch(() => null),
  ]);
  const origem = unidades.find((u) => u.id === t.unidade_origem_id);
  const extenso = DATA_EXTENSO.format(new Date(`${t.data_transferencia}T00:00:00Z`));

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <BotaoImprimir />
        <LinkTexto href={`/painel/transferencias/${t.id}`}>Voltar à transferência</LinkTexto>
      </div>
      <article className="mx-auto max-w-2xl rounded-2xl border border-line bg-surface p-10 text-ink print:border-0 print:p-0">
        <header className="mb-10 text-center">
          <p className="text-lg font-semibold">{org.nome}</p>
          {origem && <p className="text-sm text-ink-muted">{origem.igreja} — {origem.nome}</p>}
        </header>
        <h1 className="mb-8 text-center text-xl font-semibold tracking-wide uppercase">Carta de transferência</h1>
        <div className="space-y-4 text-justify leading-relaxed">
          <p>
            Declaramos, para os devidos fins, que <strong>{t.nome_membro}</strong>
            {membro?.membro_desde ? `, membro desta igreja desde ${formatarData(membro.membro_desde)}` : ", membro desta igreja"}
            {dados?.data_batismo ? `, batizado(a) em ${formatarData(dados.data_batismo)}` : ""}, foi transferido(a) para a{" "}
            <strong>{t.destino_externo}</strong>
            {t.cidade_destino ? `, em ${t.cidade_destino}` : ""}, em {extenso}.
          </p>
          {t.observacao && <p>{t.observacao}</p>}
          <p>Recomendamos o(a) irmão(ã) à comunhão da igreja que o(a) recebe.</p>
        </div>
        <p className="mt-10">{extenso}.</p>
        <div className="mt-20 grid gap-16 sm:grid-cols-2">
          {["Pastor(a) responsável", "Secretário(a)"].map((r) => (
            <div key={r} className="border-t border-ink pt-2 text-center text-sm">
              {r}
            </div>
          ))}
        </div>
      </article>
    </>
  );
}
