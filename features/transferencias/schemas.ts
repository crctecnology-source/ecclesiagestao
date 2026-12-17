import { z } from "zod";
import { dataReal } from "@/features/membros/schemas";
import { textoOpcional } from "@/lib/formularios";

/** Validação das transferências (sempre de novo no servidor; o banco confere outra vez). */

export const FILTROS_TRANSFERENCIAS = [
  { valor: "pendente", rotulo: "Pendentes" },
  { valor: "concluida", rotulo: "Concluídas" },
  { valor: "recusada", rotulo: "Recusadas" },
  { valor: "cancelada", rotulo: "Canceladas" },
] as const;
export type SituacaoTransferencia = (typeof FILTROS_TRANSFERENCIAS)[number]["valor"];

const observacao = z
  .string()
  .trim()
  .max(500, "Texto muito longo.")
  .refine((v) => v === "" || v.length >= 3, "Escreva pelo menos 3 caracteres ou deixe em branco.")
  .transform((v) => (v === "" ? null : v));

export const solicitacaoSchema = z.object({
  unidadeDestinoId: z.uuid("Escolha a unidade de destino."),
  observacao,
});

export function saidaExternaSchema(hoje: string) {
  return z.object({
    destino: z.string().trim().min(3, "Informe a igreja de destino.").max(200, "Texto muito longo."),
    cidade: textoOpcional(100),
    data: z
      .string()
      .trim()
      .refine(dataReal, "Informe a data da transferência.")
      .refine((v) => v <= hoje, "A data não pode ser no futuro."),
    observacaoSaida: observacao,
  });
}

export const motivoSchema = z.object({
  motivo: z.string().trim().min(5, "Explique o motivo (mínimo de 5 caracteres).").max(500, "Texto muito longo."),
});
