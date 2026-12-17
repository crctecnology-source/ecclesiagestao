import { Selo } from "@/components/ui/pagina";
import type { Transferencia, UnidadeDaOrganizacao } from "@/features/transferencias/consultas";

export const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export const SELO_TRANSFERENCIA: Record<Transferencia["situacao"], React.ReactNode> = {
  pendente: <Selo cor="alerta">Aguardando o destino</Selo>,
  concluida: <Selo cor="verde">Concluída</Selo>,
  recusada: <Selo cor="perigo">Recusada</Selo>,
  cancelada: <Selo>Cancelada</Selo>,
};

/** "Filial Norte (Igreja Central)". */
export function nomeDaUnidade(unidades: Map<string, UnidadeDaOrganizacao>, id: string | null): string {
  if (!id) return "—";
  const u = unidades.get(id);
  return u ? `${u.nome} (${u.igreja})` : "Unidade inativa";
}

/** Destino legível: unidade interna ou igreja de fora. */
export function destinoDa(t: Transferencia, unidades: Map<string, UnidadeDaOrganizacao>): string {
  return t.tipo === "interna" ? nomeDaUnidade(unidades, t.unidade_destino_id) : `${t.destino_externo}${t.cidade_destino ? ` — ${t.cidade_destino}` : ""} (fora da organização)`;
}
