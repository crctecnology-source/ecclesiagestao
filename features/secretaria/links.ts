import type { Modulo } from "@/lib/permissoes";

/** Finalidades dos links públicos e o módulo que governa cada uma (mesma regra do banco). */
export type Finalidade = "cadastro" | "batismo";

export const FINALIDADES: Record<
  Finalidade,
  { modulo: Modulo; base: string; tituloPadrao: string; titulo: string; descricaoLista: string; descricaoNovo: string; envio: string }
> = {
  cadastro: {
    modulo: "secretaria",
    base: "/painel/secretaria",
    tituloPadrao: "Cadastro de novos membros",
    titulo: "Secretaria digital",
    descricaoLista: "Links para as pessoas enviarem o próprio cadastro. Cada envio fica pendente até alguém aprovar.",
    descricaoNovo: "Quem tiver o link poderá enviar um pedido de cadastro para a unidade escolhida.",
    envio: "um cadastro",
  },
  batismo: {
    modulo: "batismo",
    base: "/painel/batismo",
    tituloPadrao: "Inscrição para o batismo",
    titulo: "Batismo",
    descricaoLista: "Links para os candidatos se inscreverem. Cada inscrição fica pendente até alguém da igreja aprovar.",
    descricaoNovo: "Quem tiver o link poderá se inscrever para o batismo na unidade escolhida.",
    envio: "uma inscrição",
  },
};
