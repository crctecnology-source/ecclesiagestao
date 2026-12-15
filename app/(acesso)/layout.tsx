import { Logo } from "@/components/layout/logo";
import { siteConfig } from "@/config/site";

/** Telas de acesso: entrar, criar conta e recuperar senha. */
export default function AcessoLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:py-16">
        <div className="mb-8">
          <Logo mostrarSlogan />
        </div>
        <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-cartao sm:p-8">{children}</div>
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-ink-muted">{siteConfig.name}</footer>
    </div>
  );
}
