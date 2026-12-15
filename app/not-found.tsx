import Link from "next/link";

export default function NaoEncontrado() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-canvas px-4 text-center">
      <p className="text-sm font-semibold text-verde-600">404</p>
      <h1 className="text-2xl font-semibold text-ink">Página não encontrada</h1>
      <p className="max-w-md text-sm text-ink-muted">O endereço não existe ou você não tem acesso a ele.</p>
      <Link href="/painel" className="mt-2 font-medium text-brand-700 hover:underline">
        Voltar ao painel
      </Link>
    </main>
  );
}
