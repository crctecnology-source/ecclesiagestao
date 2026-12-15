import type { Metadata } from "next";
import { FormularioNovaSenha } from "@/features/autenticacao/formularios";

export const metadata: Metadata = { title: "Nova senha" };

/** Aberta pelo link de recuperação (o proxy exige a sessão criada por ele). */
export default function RedefinirSenhaPage() {
  return (
    <>
      <h1 className="text-xl font-semibold text-ink">Criar nova senha</h1>
      <p className="mt-1 mb-6 text-sm text-ink-muted">Escolha uma senha que você não usa em outros sites.</p>
      <FormularioNovaSenha />
    </>
  );
}
