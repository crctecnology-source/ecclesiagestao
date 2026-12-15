import type { Metadata } from "next";
import Link from "next/link";
import { FormularioRecuperarSenha } from "@/features/autenticacao/formularios";

export const metadata: Metadata = { title: "Recuperar senha" };

export default function RecuperarSenhaPage() {
  return (
    <>
      <h1 className="text-xl font-semibold text-ink">Recuperar senha</h1>
      <p className="mt-1 mb-6 text-sm text-ink-muted">Informe seu e-mail e enviaremos um link para criar uma nova senha.</p>
      <FormularioRecuperarSenha />
      <p className="mt-6 text-center text-sm text-ink-muted">
        <Link href="/entrar" className="font-medium text-brand-700 hover:underline">
          Voltar para o login
        </Link>
      </p>
    </>
  );
}
