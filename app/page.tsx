import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { siteConfig } from "@/config/site";

/** Página pública de entrada (estática). */
export default function Inicio() {
  const recursos = [
    { titulo: "Estrutura organizacional", texto: "Denominações, igrejas, sedes, filiais, congregações e vários CNPJs em um só lugar." },
    { titulo: "Acesso por unidade", texto: "Cada pessoa vê só as igrejas e unidades que lhe foram atribuídas, com o papel certo." },
    { titulo: "Segurança e LGPD", texto: "Isolamento total entre organizações, regras aplicadas no banco e auditoria das operações." },
  ];
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="bg-brand-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Logo claro />
          <Link href="/entrar" className="rounded-lg bg-verde-500 px-4 py-2 text-sm font-semibold text-white hover:bg-verde-600">
            Entrar
          </Link>
        </div>
      </header>
      <main className="flex-1">
        <section className="bg-brand-800 pb-16">
          <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 sm:pt-16">
            <h1 className="max-w-2xl text-3xl font-bold text-white sm:text-5xl">{siteConfig.slogan}</h1>
            <p className="mt-4 max-w-2xl text-lg text-brand-100">{siteConfig.description}</p>
          </div>
        </section>
        <section className="mx-auto -mt-8 grid max-w-6xl gap-4 px-4 sm:grid-cols-3 sm:px-6">
          {recursos.map((r) => (
            <div key={r.titulo} className="rounded-xl border border-line bg-surface p-5 shadow-cartao">
              <h2 className="font-semibold text-brand-800">{r.titulo}</h2>
              <p className="mt-2 text-sm text-ink-muted">{r.texto}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="px-4 py-8 text-center text-xs text-ink-muted">{siteConfig.name}</footer>
    </div>
  );
}
