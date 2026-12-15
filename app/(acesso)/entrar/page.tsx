import type { Metadata } from "next";
import { Suspense } from "react";
import { FormularioEntrar } from "@/features/autenticacao/formularios";

export const metadata: Metadata = { title: "Entrar" };

export default function EntrarPage() {
  return (
    <>
      <h1 className="text-xl font-semibold text-ink">Entrar</h1>
      <p className="mt-1 mb-6 text-sm text-ink-muted">Acesse o painel da sua organização.</p>
      {/* O formulário lê ?proximo= e ?erro= da URL. */}
      <Suspense fallback={<div className="h-72" aria-hidden="true" />}>
        <FormularioEntrar />
      </Suspense>
    </>
  );
}
