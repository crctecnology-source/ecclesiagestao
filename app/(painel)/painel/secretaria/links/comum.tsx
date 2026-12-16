import { Selo } from "@/components/ui/pagina";

export const SELO_LINK = {
  aberto: <Selo cor="verde">Recebendo</Selo>,
  expirado: <Selo>Expirado</Selo>,
  esgotado: <Selo cor="alerta">Limite atingido</Selo>,
  desativado: <Selo>Desativado</Selo>,
} as const;

/** Data (AAAA-MM-DD) de um instante, no fuso de Brasília. */
export function diaEmBrasilia(instante: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(instante));
}
