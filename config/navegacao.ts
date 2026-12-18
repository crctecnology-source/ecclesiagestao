import type { MapaPermissoes, Modulo, Nivel } from "@/lib/permissoes";
import { pode } from "@/lib/permissoes";

/**
 * Menu do painel. Cada item exige um nível mínimo num módulo; a própria tela
 * confere de novo no servidor e o banco aplica a RLS.
 * Só entram aqui telas que já funcionam (nada de botão sem funcionamento).
 */
export type ItemMenu = {
  href: string;
  rotulo: string;
  icone: NomeIcone;
  modulo: Modulo;
  minimo: Nivel;
  /** Exige ser administrador da organização (não basta o nível no módulo). */
  soAdminOrganizacao?: boolean;
};

export type NomeIcone = "inicio" | "organizacao" | "igreja" | "unidade" | "cnpj" | "usuarios" | "auditoria" | "conta" | "financeiro" | "membros" | "secretaria" | "batismo" | "documentos" | "transferencias" | "notificacoes" | "relatorios";

export const MENU_PAINEL: ItemMenu[] = [
  { href: "/painel", rotulo: "Início", icone: "inicio", modulo: "organizacional", minimo: 0 },
  { href: "/painel/notificacoes", rotulo: "Notificações", icone: "notificacoes", modulo: "notificacoes", minimo: 1 },
  { href: "/painel/organizacao", rotulo: "Organização", icone: "organizacao", modulo: "organizacional", minimo: 1 },
  { href: "/painel/igrejas", rotulo: "Igrejas", icone: "igreja", modulo: "organizacional", minimo: 1 },
  { href: "/painel/unidades", rotulo: "Unidades", icone: "unidade", modulo: "organizacional", minimo: 1 },
  { href: "/painel/cnpjs", rotulo: "CNPJs", icone: "cnpj", modulo: "organizacional", minimo: 1 },
  { href: "/painel/membros", rotulo: "Membros", icone: "membros", modulo: "membros", minimo: 1 },
  { href: "/painel/transferencias", rotulo: "Transferências", icone: "transferencias", modulo: "transferencias", minimo: 1 },
  { href: "/painel/secretaria", rotulo: "Secretaria digital", icone: "secretaria", modulo: "secretaria", minimo: 1 },
  { href: "/painel/batismo", rotulo: "Batismo", icone: "batismo", modulo: "batismo", minimo: 1 },
  { href: "/painel/documentos", rotulo: "Documentos", icone: "documentos", modulo: "documentos", minimo: 1 },
  { href: "/painel/financeiro", rotulo: "Financeiro", icone: "financeiro", modulo: "financeiro", minimo: 1 },
  { href: "/painel/relatorios", rotulo: "Relatórios", icone: "relatorios", modulo: "relatorios", minimo: 1 },
  { href: "/painel/usuarios", rotulo: "Usuários", icone: "usuarios", modulo: "usuarios", minimo: 3 },
  { href: "/painel/auditoria", rotulo: "Auditoria", icone: "auditoria", modulo: "auditoria", minimo: 1, soAdminOrganizacao: true },
  { href: "/painel/conta", rotulo: "Minha conta", icone: "conta", modulo: "organizacional", minimo: 0 },
];

export function menuVisivel(permissoes: MapaPermissoes, adminOrganizacao: boolean): ItemMenu[] {
  return MENU_PAINEL.filter(
    (item) => (!item.soAdminOrganizacao || adminOrganizacao) && pode(permissoes, item.modulo, item.minimo),
  );
}
