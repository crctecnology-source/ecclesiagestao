import { z } from "zod";
import { membroSchema } from "@/features/membros/schemas";
import { textoOpcional } from "@/lib/formularios";

/** Validação da secretaria digital (sempre de novo no servidor; o banco confere outra vez). */

export const LIMITE_VALIDADE_DIAS = 365;

export const linkSchema = z.object({
  unidadeId: z.uuid({ error: "Escolha a unidade." }),
  titulo: z.string().trim().min(3, "Informe um título (ex.: Cadastro de novos membros).").max(120, "Texto muito longo."),
  validoAte: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe até quando o link vale."),
  limiteEnvios: z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 10000), "Informe um número de 1 a 10.000, ou deixe em branco.")
    .transform((v) => (v === "" ? null : Number(v))),
});

/** Formulário público: os mesmos dados do cadastro interno (sem unidade e "membro desde"), mais mensagem e aceite. */
export const solicitacaoPublicaSchema = membroSchema
  .omit({ unidadeId: true, membroDesde: true, observacoes: true })
  .extend({
    mensagem: textoOpcional(1000),
    aceite: z.literal("sim", { error: "É preciso aceitar o uso dos dados para enviar." }),
  });

export const CAMPOS_SOLICITACAO = [
  "nome", "dataNascimento", "sexo", "estadoCivil", "cpf", "email", "telefone",
  "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "dataBatismo", "igrejaAnterior", "mensagem", "aceite",
] as const;

export const recusaSchema = z.object({
  motivo: z.string().trim().min(5, "Explique o motivo (mínimo de 5 caracteres).").max(500, "Texto muito longo."),
});

export const aprovacaoSchema = z.object({ unidadeId: z.uuid({ error: "Escolha a unidade." }) });

/**
 * Fim do dia escolhido no fuso de Brasília (UTC−3, sem horário de verão desde 2019),
 * em ISO. Ex.: "2027-01-31" → "2027-01-31T23:59:59-03:00".
 */
export function fimDoDia(data: string): string {
  return `${data}T23:59:59-03:00`;
}
