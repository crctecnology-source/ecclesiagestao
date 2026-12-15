import { z } from "zod";

/** Resultado padrão das Server Actions de formulário. */
export type EstadoFormulario = {
  /** Mensagem geral (erro do servidor ou orientação). */
  mensagem?: string;
  tipo?: "erro" | "sucesso";
  /** Erros por campo, para mostrar ao lado de cada um. */
  erros?: Record<string, string[] | undefined>;
  /** Valores digitados, para não perder o que o usuário escreveu (nunca senhas). */
  valores?: Record<string, string>;
  /** Dado extra devolvido em caso de sucesso (ex.: link de convite gerado). */
  dado?: string;
};

export const ESTADO_INICIAL: EstadoFormulario = {};

/** Lê só os campos esperados de um FormData como texto. */
export function lerCampos<K extends string>(formData: FormData, campos: readonly K[]): Record<K, string> {
  return Object.fromEntries(campos.map((c) => [c, String(formData.get(c) ?? "")])) as Record<K, string>;
}

/** Lê vários valores do mesmo campo (checkboxes). */
export function lerLista(formData: FormData, campo: string): string[] {
  return formData.getAll(campo).map(String).filter(Boolean);
}

/** Erros do Zod agrupados por campo. */
export function errosPorCampo(erro: z.ZodError): Record<string, string[]> {
  return z.flattenError(erro).fieldErrors as Record<string, string[]>;
}

/** Texto opcional: vazio vira null. */
export const textoOpcional = (max: number, mensagem = "Texto muito longo.") =>
  z
    .string()
    .trim()
    .max(max, mensagem)
    .transform((v) => (v === "" ? null : v));

/** Só números (telefone, CEP), vazio vira null. */
export const digitosOpcionais = (regex: RegExp, mensagem: string) =>
  z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || regex.test(v), mensagem)
    .transform((v) => (v === "" ? null : v));

export const uuidOpcional = z
  .string()
  .trim()
  .refine((v) => v === "" || z.uuid().safeParse(v).success, "Seleção inválida.")
  .transform((v) => (v === "" ? null : v));
