import { z } from "zod";
import { cnpjValido, limparCnpj } from "@/lib/cnpj";
import { digitosOpcionais, textoOpcional, uuidOpcional } from "@/lib/formularios";

/** Validação dos cadastros da estrutura organizacional (sempre de novo no servidor). */

export const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA",
  "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
] as const;

const nome = (rotulo: string) =>
  z.string().trim().min(2, `Informe ${rotulo}.`).max(160, "Texto muito longo.");

const situacao = z.enum(["ativa", "inativa"], { error: "Situação inválida." });

export const CAMPOS_ENDERECO = ["cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf"] as const;

export const endereco = {
  cep: digitosOpcionais(/^[0-9]{8}$/, "CEP inválido (8 números)."),
  logradouro: textoOpcional(200),
  numero: textoOpcional(20),
  complemento: textoOpcional(100),
  bairro: textoOpcional(100),
  cidade: textoOpcional(100),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || (UFS as readonly string[]).includes(v), "UF inválida.")
    .transform((v) => (v === "" ? null : v)),
};

export const organizacaoSchema = z.object({ nome: nome("o nome da organização") });

export const denominacaoSchema = z.object({
  nome: nome("o nome da denominação"),
  sigla: textoOpcional(20),
  situacao,
});

export const cnpjSchema = z.object({
  cnpj: z
    .string()
    .transform(limparCnpj)
    .refine((v) => v.length > 0, "Informe o CNPJ.")
    .refine(cnpjValido, "CNPJ inválido. Confira os caracteres e os dígitos."),
  razaoSocial: z.string().trim().min(2, "Informe a razão social.").max(200, "Texto muito longo."),
  nomeFantasia: textoOpcional(200),
  ...endereco,
  situacao,
});

/** Na edição, o CNPJ não muda (é a identidade da pessoa jurídica). */
export const cnpjEdicaoSchema = cnpjSchema.omit({ cnpj: true });

export const igrejaSchema = z.object({
  nome: nome("o nome da igreja"),
  denominacaoId: uuidOpcional,
  situacao,
});

export const TIPOS_UNIDADE_VALIDOS = ["sede", "filial", "congregacao", "ponto_de_pregacao"] as const;

const unidadeBase = z.object({
  igrejaId: z.uuid("Selecione a igreja."),
  tipo: z.enum(TIPOS_UNIDADE_VALIDOS, { error: "Selecione o tipo." }),
  unidadeSuperiorId: uuidOpcional,
  pessoaJuridicaId: uuidOpcional,
  nome: nome("o nome da unidade"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === "" || z.email().safeParse(v).success, "E-mail inválido.")
    .transform((v) => (v === "" ? null : v)),
  telefone: digitosOpcionais(/^[0-9]{10,13}$/, "Telefone inválido (DDD + número)."),
  ...endereco,
  situacao,
});

const sedeSemSuperior = {
  path: ["unidadeSuperiorId"],
  message: "A sede não fica abaixo de outra unidade.",
};

export const unidadeSchema = unidadeBase.refine((d) => d.tipo !== "sede" || d.unidadeSuperiorId === null, sedeSemSuperior);

/** Na edição, a unidade não muda de igreja (o campo é ignorado). */
export const unidadeEdicaoSchema = unidadeBase
  .extend({ igrejaId: z.string().optional() })
  .refine((d) => d.tipo !== "sede" || d.unidadeSuperiorId === null, sedeSemSuperior);
