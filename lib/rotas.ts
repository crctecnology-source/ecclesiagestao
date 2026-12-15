/**
 * Regras de acesso por endereço, usadas pelo proxy.
 * O proxy só faz o redirecionamento rápido; a verificação que vale é a do
 * servidor (lib/sessao.ts) e a do banco (RLS).
 */

/** Exigem login. */
const PRIVADAS = ["/painel", "/plataforma", "/redefinir-senha", "/sem-acesso", "/convite"];

/** Só fazem sentido para quem NÃO está logado. */
const SO_VISITANTE = ["/entrar", "/cadastro", "/recuperar-senha"];

const casa = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export const rotaPrivada = (pathname: string) => PRIVADAS.some((b) => casa(pathname, b));
export const rotaSoVisitante = (pathname: string) => SO_VISITANTE.some((b) => casa(pathname, b));

export const DESTINO_PADRAO = "/painel";

/**
 * Valida o destino depois do login (?proximo=...). Só aceita caminhos internos,
 * para ninguém usar o link de login para mandar o usuário a outro site.
 */
export function destinoSeguro(valor: string | null | undefined): string {
  if (!valor || !valor.startsWith("/") || valor.startsWith("//") || valor.includes("\\")) return DESTINO_PADRAO;
  try {
    const url = new URL(valor, "http://interno.local");
    if (url.origin !== "http://interno.local") return DESTINO_PADRAO;
    if (rotaSoVisitante(url.pathname)) return DESTINO_PADRAO;
    return `${url.pathname}${url.search}`;
  } catch {
    return DESTINO_PADRAO;
  }
}
