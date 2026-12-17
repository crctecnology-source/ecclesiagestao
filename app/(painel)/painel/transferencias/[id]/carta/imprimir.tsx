"use client";

import { classesDeBotao } from "@/components/ui/botao";

export function BotaoImprimir() {
  return (
    <button type="button" onClick={() => window.print()} className={classesDeBotao("primario")}>
      Imprimir
    </button>
  );
}
