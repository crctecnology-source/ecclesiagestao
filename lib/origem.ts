import "server-only";

import { headers } from "next/headers";

/**
 * Endereço do site para links enviados a pessoas (e-mails, convites).
 * Em produção, defina SITE_URL nas variáveis da Vercel para não depender do
 * cabeçalho Host da requisição.
 */
export async function origemDoSite(): Promise<string> {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocolo}://${host}`;
}
