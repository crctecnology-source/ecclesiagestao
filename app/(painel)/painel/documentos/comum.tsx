import Link from "next/link";
import { Selo } from "@/components/ui/pagina";
import type { Documento } from "@/features/documentos/consultas";
import { situacaoDoVencimento } from "@/features/documentos/schemas";
import { formatarData } from "@/lib/datas";

export const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

/** "1,2 MB", "340 KB". */
export function tamanho(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Vencimento com selo: vencido, vence em até 15/30/60 dias, em dia ou sem validade. */
export function Vencimento({ documento, hoje }: { documento: Pick<Documento, "vence_em" | "versao_atual" | "situacao">; hoje: string }) {
  if (documento.versao_atual === 0) return <Selo cor="alerta">Sem versão registrada</Selo>;
  const s = situacaoDoVencimento(documento.vence_em, hoje);
  if (s.tipo === "sem_validade") return <span className="text-ink-muted">Sem validade</span>;
  const data = formatarData(documento.vence_em!);
  if (documento.situacao === "arquivado") return <span>{data}</span>;
  if (s.tipo === "vencido") {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        {data} <Selo cor="perigo">{s.dias === 0 ? "Venceu hoje" : `Vencido há ${s.dias} dia(s)`}</Selo>
      </span>
    );
  }
  if (s.dias <= 60) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        {data} <Selo cor={s.dias <= 15 ? "perigo" : "alerta"}>{s.dias === 0 ? "Vence hoje" : `Vence em ${s.dias} dia(s)`}</Selo>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {data} <Selo cor="verde">Em dia</Selo>
    </span>
  );
}

/** Abas de documentos. */
export function SubmenuDocumentos({ atual }: { atual: "documentos" | "tipos" }) {
  const abas = [
    { chave: "documentos", href: "/painel/documentos", rotulo: "Documentos" },
    { chave: "tipos", href: "/painel/documentos/tipos", rotulo: "Tipos de documento" },
  ];
  return (
    <nav aria-label="Seções de documentos" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {abas.map((a) => (
        <Link
          key={a.chave}
          href={a.href}
          aria-current={a.chave === atual ? "page" : undefined}
          className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
            a.chave === atual ? "border-brand-800 text-brand-800" : "border-transparent text-ink-muted hover:text-ink"
          }`}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}
