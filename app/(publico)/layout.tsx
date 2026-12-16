import { Logo } from "@/components/layout/logo";
import { siteConfig } from "@/config/site";

/** Páginas públicas (sem login), como os formulários da secretaria digital. */
export default function PublicoLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <main className="flex flex-1 flex-col items-center px-4 py-8 sm:py-12">
        <div className="mb-6">
          <Logo mostrarSlogan />
        </div>
        <div className="w-full max-w-2xl rounded-2xl border border-line bg-surface p-6 shadow-cartao sm:p-8">{children}</div>
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-ink-muted">{siteConfig.name}</footer>
    </div>
  );
}
