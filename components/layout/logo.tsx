import { siteConfig } from "@/config/site";

/** Marca: símbolo (cruz estilizada sobre um telhado) + nome. */
export function Simbolo({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <rect width="40" height="40" rx="10" className="fill-brand-800" />
      <path d="M8 20 20 10l12 10" className="fill-none stroke-white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20 15v16M15 21h10" className="fill-none stroke-verde-500" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ mostrarSlogan = false, claro = false }: { mostrarSlogan?: boolean; claro?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <Simbolo className={claro ? "size-9 rounded-[10px] ring-1 ring-brand-500" : "size-9"} />
      <div className="leading-tight">
        <p className={`text-base font-bold tracking-wide ${claro ? "text-white" : "text-brand-800"}`}>
          ECLÉSIA <span className={claro ? "text-verde-100" : "text-verde-600"}>GESTÃO</span>
        </p>
        {mostrarSlogan && <p className={`text-xs ${claro ? "text-brand-100" : "text-ink-muted"}`}>{siteConfig.slogan}</p>}
      </div>
    </div>
  );
}
