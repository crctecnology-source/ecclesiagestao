"use client";

import { classesDeBotao } from "@/components/ui/formulario";

export function BotaoImprimir() {
  return (
    <button type="button" onClick={() => window.print()} className={classesDeBotao("secundario", "print:hidden")}>
      Imprimir ou salvar em PDF
    </button>
  );
}
