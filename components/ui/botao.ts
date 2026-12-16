/** Classes de botão, usadas no servidor (links com cara de botão) e no cliente. */
const classeBotao = {
  primario: "bg-brand-800 text-white hover:bg-brand-900",
  secundario: "border border-line-strong bg-surface text-ink hover:bg-canvas",
  perigo: "border border-perigo-200 bg-surface text-perigo-700 hover:bg-perigo-50",
} as const;

export type VarianteBotao = keyof typeof classeBotao;

export function classesDeBotao(variante: VarianteBotao = "primario", extra = "") {
  return `inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${classeBotao[variante]} ${extra}`;
}
