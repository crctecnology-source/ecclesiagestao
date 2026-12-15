import type { Metadata } from "next";
import { Suspense } from "react";
import { sair } from "@/features/autenticacao/actions";
import { exigirSessao } from "@/lib/sessao";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Sem organização" };

/** Usuário logado que ainda não participa de nenhuma organização. */
export default function SemAcessoPage() {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Carregando…</p>}>
      <SemAcesso />
    </Suspense>
  );
}

async function SemAcesso() {
  const contexto = await exigirSessao();
  if (contexto.organizacao) redirect("/painel");
  return (
    <>
      <h1 className="text-xl font-semibold text-ink">Você ainda não participa de uma organização</h1>
      <p className="mt-2 text-sm text-ink-muted">
        O acesso ao Eclésia Gestão é liberado por convite. Peça ao administrador da sua igreja ou organização um convite
        para <strong className="text-ink">{contexto.usuario.email}</strong> e abra o link recebido.
      </p>
      <form action={sair} className="mt-6">
        <button type="submit" className="text-sm font-medium text-brand-700 hover:underline">
          Sair
        </button>
      </form>
    </>
  );
}
