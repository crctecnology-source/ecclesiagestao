import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormularioCadastro } from "@/features/autenticacao/formularios";

export const metadata: Metadata = { title: "Criar conta" };

/**
 * Cria só a conta de acesso. Ninguém entra numa organização sem convite:
 * depois do cadastro, o usuário aceita o convite recebido.
 */
export default function CadastroPage() {
  return (
    <>
      <h1 className="text-xl font-semibold text-ink">Criar conta</h1>
      <p className="mt-1 mb-6 text-sm text-ink-muted">
        Use o mesmo e-mail que recebeu o convite da sua igreja ou organização.
      </p>
      <Suspense fallback={<div className="h-80" aria-hidden="true" />}>
        <FormularioCadastro />
      </Suspense>
      <p className="mt-6 text-center text-sm text-ink-muted">
        Já tem conta?{" "}
        <Link href="/entrar" className="font-medium text-brand-700 hover:underline">
          Entrar
        </Link>
      </p>
    </>
  );
}
