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
  /** Links para o navegador enviar os arquivos direto ao Storage (ver lib/envio-direto.ts). */
  envioDireto?: EnvioDireto;
};

export type EnvioDireto = {
  bucket: string;
  /** `indice`: posição do arquivo na seleção do usuário. */
  envios: { id: string; caminho: string; token: string; indice: number }[];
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

/** 11988887777 → (11) 98888-7777; 1133334444 → (11) 3333-4444. Outros formatos ficam como estão. */
export function formatarTelefone(digitos: string): string {
  const d = digitos.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return digitos;
}
