import type { NomeIcone } from "@/config/navegacao";

/** Ícones de traço simples (24×24), herdam a cor do texto. */
const CAMINHOS: Record<NomeIcone | "menu" | "fechar" | "sair", string> = {
  inicio: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5",
  organizacao: "M4 20V8l8-4 8 4v12M9 20v-5h6v5M8 11h.01M12 11h.01M16 11h.01",
  igreja: "M12 3v4M10 5h4M6 21V12l6-5 6 5v9M10 21v-4a2 2 0 0 1 4 0v4",
  unidade: "M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  cnpj: "M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 17h6",
  usuarios: "M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM21 19v-1a4 4 0 0 0-3-3.9M15.5 4.1a3 3 0 0 1 0 5.8",
  auditoria: "M9 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1H9zM9 13l2 2 4-4",
  financeiro: "M3 7h18v12H3zM3 11h18M7 15h3M16 3l-4 4-4-4",
  membros: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1M18 8h4M20 6v4",
  secretaria: "M4 4h16v16H4zM8 9h8M8 13h8M8 17h5M15 3v3M9 3v3",
  batismo: "M12 3c3 4 6 7.5 6 11a6 6 0 0 1-12 0c0-3.5 3-7 6-11zM9.5 15a2.5 2.5 0 0 0 2.5 2.5",
  documentos: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4M4 7v14h11",
  transferencias: "M4 8h13l-3-3M20 16H7l3 3",
  relatorios: "M4 20h16M7 16V10M12 16V5M17 16v-4",
  notificacoes: "M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0",
  conta: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  menu: "M4 6h16M4 12h16M4 18h16",
  fechar: "M6 6l12 12M18 6 6 18",
  sair: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11",
};

export function Icone({ nome, className = "size-5" }: { nome: keyof typeof CAMINHOS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}
