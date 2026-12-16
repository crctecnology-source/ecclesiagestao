"use client";

import { useState } from "react";
import { classesDeBotao } from "./botao";

/** Campo só de leitura com botão para copiar (ex.: link público). */
export function TextoCopiavel({ valor, rotulo = "Copiar link" }: { valor: string; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <input
        readOnly
        value={valor}
        aria-label="Link"
        className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
        onFocus={(e) => e.currentTarget.select()}
      />
      <button
        type="button"
        className={classesDeBotao("secundario")}
        onClick={async () => {
          await navigator.clipboard.writeText(valor);
          setCopiado(true);
        }}
      >
        {copiado ? "Copiado" : rotulo}
      </button>
    </div>
  );
}
