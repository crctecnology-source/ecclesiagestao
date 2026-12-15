import { z } from "zod";
import { email } from "@/features/autenticacao/schemas";
import { CODIGOS_PAPEL, MODULOS } from "@/lib/permissoes";

export const conviteSchema = z
  .object({
    email,
    papel: z.enum(CODIGOS_PAPEL, { error: "Selecione o papel." }),
    igrejas: z.array(z.uuid()),
    unidades: z.array(z.uuid()),
  })
  .refine((d) => d.papel === "admin_organizacao" || d.igrejas.length + d.unidades.length > 0, {
    path: ["igrejas"],
    message: "Selecione ao menos uma igreja ou unidade.",
  });

export const vinculoSchema = z.object({
  papel: z.enum(CODIGOS_PAPEL, { error: "Selecione o papel." }),
  situacao: z.enum(["ativo", "suspenso"], { error: "Situação inválida." }),
});

/** Alvo do acesso: "igreja:<uuid>" ou "unidade:<uuid>". */
export const acessoSchema = z.object({
  alvo: z
    .string()
    .regex(/^(igreja|unidade):[0-9a-f-]{36}$/i, "Selecione a igreja ou unidade.")
    .transform((v) => {
      const [tipo, id] = v.split(":");
      return { tipo: tipo as "igreja" | "unidade", id };
    }),
  papel: z
    .string()
    .refine((v) => v === "" || (CODIGOS_PAPEL as readonly string[]).includes(v), "Papel inválido.")
    .refine((v) => v !== "admin_organizacao", "O administrador da organização já acessa todas as unidades.")
    .transform((v) => (v === "" ? null : v)),
});

export const permissaoIndividualSchema = z.object({
  modulo: z.enum(MODULOS, { error: "Selecione o módulo." }),
  unidadeId: z
    .string()
    .refine((v) => v === "" || z.uuid().safeParse(v).success, "Unidade inválida.")
    .transform((v) => (v === "" ? null : v)),
  /** "" = remover o ajuste (volta ao padrão do papel). */
  nivel: z.enum(["", "0", "1", "2", "3"], { error: "Nível inválido." }).transform((v) => (v === "" ? null : Number(v))),
});
