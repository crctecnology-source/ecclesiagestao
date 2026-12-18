"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { ItemMenu } from "@/config/navegacao";
import { Icone } from "./icones";
import { Logo } from "./logo";

/**
 * Estrutura do painel: menu lateral fixo no computador; no celular e tablet,
 * barra superior com menu deslizante.
 */
export type DadosShell = {
  menu: ItemMenu[];
  usuario: { nome: string; email: string; iniciais: string };
  organizacao: { id: string; nome: string; papelNome: string } | null;
  organizacoes: { id: string; nome: string }[];
  adminPlataforma: boolean;
  area: "painel" | "plataforma";
  /** Avisos em aberto (não lidos e não resolvidos); null = sem acesso às notificações. */
  avisos?: number | null;
};

export function PainelShell({
  dados,
  sair,
  trocarOrganizacao,
  children,
}: {
  dados: DadosShell;
  sair: () => Promise<void>;
  trocarOrganizacao: (formData: FormData) => Promise<void>;
  children: React.ReactNode;
}) {
  // O menu do celular fica aberto só na página em que foi aberto: ao navegar, fecha sozinho.
  const [abertoEm, setAbertoEm] = useState<string | null>(null);
  const caminho = usePathname();
  const aberto = abertoEm === caminho;
  const setAberto = (valor: boolean) => setAbertoEm(valor ? caminho : null);

  const menu = (
    <MenuLateral
      dados={dados}
      caminho={caminho}
      sair={sair}
      trocarOrganizacao={trocarOrganizacao}
    />
  );

  return (
    <div className="min-h-dvh bg-canvas lg:flex print:bg-white">
      <aside className="hidden w-72 shrink-0 bg-brand-800 lg:fixed lg:inset-y-0 lg:flex lg:flex-col print:hidden lg:print:hidden">
        {menu}
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-brand-800 px-4 lg:hidden print:hidden">
        <Logo claro />
        <div className="flex items-center gap-1">
          {dados.avisos != null && (
            <Link
              href="/painel/notificacoes"
              className="relative rounded-lg p-2 text-white hover:bg-brand-700"
              aria-label={`Notificações: ${dados.avisos} em aberto`}
            >
              <Icone nome="notificacoes" className="size-6" />
              {dados.avisos > 0 && <Contador valor={dados.avisos} flutuante />}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setAberto(true)}
            className="rounded-lg p-2 text-white hover:bg-brand-700"
            aria-label="Abrir menu"
            aria-expanded={aberto}
          >
            <Icone nome="menu" className="size-6" />
          </button>
        </div>
      </header>

      {aberto && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <button
            type="button"
            className="absolute inset-0 bg-brand-950/50"
            onClick={() => setAberto(false)}
            aria-label="Fechar menu"
          />
          <aside className="relative flex h-full w-80 max-w-[85vw] flex-col bg-brand-800 shadow-xl">
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="absolute top-3 right-3 rounded-lg p-2 text-white hover:bg-brand-700"
              aria-label="Fechar menu"
            >
              <Icone nome="fechar" />
            </button>
            {menu}
          </aside>
        </div>
      )}

      <main className="min-w-0 flex-1 lg:pl-72 print:pl-0">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </div>
      </main>
    </div>
  );
}

function MenuLateral({
  dados,
  caminho,
  sair,
  trocarOrganizacao,
}: {
  dados: DadosShell;
  caminho: string;
  sair: () => Promise<void>;
  trocarOrganizacao: (formData: FormData) => Promise<void>;
}) {
  const ativo = (href: string) =>
    href === "/painel" || href === "/plataforma"
      ? caminho === href
      : caminho.startsWith(href);
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="px-5 pt-5 pb-4">
        <Logo claro mostrarSlogan />
      </div>

      {dados.organizacao && (
        <div className="mx-3 mb-3 rounded-xl bg-brand-900/60 p-3">
          <p className="text-xs text-brand-200">Organização</p>
          {dados.organizacoes.length > 1 ? (
            <form action={trocarOrganizacao}>
              <label htmlFor="troca-organizacao" className="sr-only">
                Trocar organização
              </label>
              <select
                id="troca-organizacao"
                name="organizacaoId"
                defaultValue={dados.organizacao.id}
                onChange={(e) => e.currentTarget.form?.requestSubmit()}
                className="mt-1 w-full rounded-md border border-brand-600 bg-brand-800 px-2 py-1.5 text-sm font-semibold text-white"
              >
                {dados.organizacoes.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nome}
                  </option>
                ))}
              </select>
            </form>
          ) : (
            <p className="truncate text-sm font-semibold text-white">
              {dados.organizacao.nome}
            </p>
          )}
          <p className="mt-1 text-xs text-verde-100">
            {dados.organizacao.papelNome}
          </p>
        </div>
      )}

      <nav className="flex-1 space-y-0.5 px-3" aria-label="Menu principal">
        {dados.menu.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            aria-current={ativo(item.href) ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              ativo(item.href)
                ? "bg-surface text-brand-800"
                : "text-brand-100 hover:bg-brand-700 hover:text-white"
            }`}
          >
            <Icone nome={item.icone} />
            {item.rotulo}
            {item.href === "/painel/notificacoes" && !!dados.avisos && (
              <Contador valor={dados.avisos} />
            )}
          </Link>
        ))}
        {dados.adminPlataforma && (
          <Link
            href={dados.area === "plataforma" ? "/painel" : "/plataforma"}
            className="mt-3 flex items-center gap-3 rounded-lg border border-brand-600 px-3 py-2.5 text-sm font-medium text-brand-100 hover:bg-brand-700 hover:text-white"
          >
            <Icone nome="organizacao" />
            {dados.area === "plataforma"
              ? "Ir para o painel"
              : "Administração da plataforma"}
          </Link>
        )}
      </nav>

      <div className="border-t border-brand-700 p-3">
        <div className="flex items-center gap-3 px-2 py-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-verde-500 text-sm font-bold text-white">
            {dados.usuario.iniciais}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-white">
              {dados.usuario.nome}
            </p>
            <p className="truncate text-xs text-brand-200">
              {dados.usuario.email}
            </p>
          </div>
        </div>
        <form action={sair}>
          <button
            type="submit"
            className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-100 hover:bg-brand-700 hover:text-white"
          >
            <Icone nome="sair" />
            Sair
          </button>
        </form>
      </div>
    </div>
  );
}

/** Número de avisos em aberto (até 99+). */
function Contador({
  valor,
  flutuante = false,
}: {
  valor: number;
  flutuante?: boolean;
}) {
  return (
    <span
      className={`${flutuante ? "absolute -top-0.5 -right-0.5" : "ml-auto"} min-w-5 rounded-full bg-perigo-600 px-1.5 text-center text-xs leading-5 font-semibold text-white`}
    >
      <span className="sr-only">{valor} em aberto: </span>
      {valor > 99 ? "99+" : valor}
    </span>
  );
}
