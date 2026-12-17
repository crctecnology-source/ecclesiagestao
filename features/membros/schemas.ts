import { z } from "zod";
import { endereco } from "@/features/organizacao/schemas";
import { cpfValido, limparCpf } from "@/lib/cpf";
import { digitosOpcionais, textoOpcional } from "@/lib/formularios";
import { ESTADOS_CIVIS, PARENTESCOS, SEXOS } from "@/lib/permissoes";

/** Validação do módulo de membros (sempre de novo no servidor; o banco confere outra vez). */

const opcao = (lista: readonly { valor: string }[], mensagem: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || lista.some((o) => o.valor === v), mensagem)
    .transform((v) => (v === "" ? null : v));

/** Data real no formato AAAA-MM-DD, a partir de 1900 (nascimentos antigos são válidos aqui). */
export function dataReal(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [a, m, d] = v.split("-").map(Number);
  const data = new Date(Date.UTC(a, m - 1, d));
  return a >= 1900 && data.getUTCFullYear() === a && data.getUTCMonth() === m - 1 && data.getUTCDate() === d;
}

const dataValida = z.string().trim().refine(dataReal, "Informe uma data válida.");

/** Data opcional (vazio vira null). */
const dataOpcional = z
  .string()
  .trim()
  .refine((v) => v === "" || dataReal(v), "Informe uma data válida.")
  .transform((v) => (v === "" ? null : v));

export const membroSchema = z.object({
  unidadeId: z.uuid({ error: "Escolha a unidade." }),
  nome: z.string().trim().min(3, "Informe o nome completo.").max(160, "Texto muito longo."),
  membroDesde: dataOpcional,
  dataNascimento: dataOpcional,
  sexo: opcao(SEXOS, "Opção inválida."),
  estadoCivil: opcao(ESTADOS_CIVIS, "Opção inválida."),
  cpf: z
    .string()
    .transform(limparCpf)
    .refine((v) => v === "" || cpfValido(v), "CPF inválido. Confira os números.")
    .transform((v) => (v === "" ? null : v)),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine((v) => v === "" || z.email().safeParse(v).success, "E-mail inválido.")
    .transform((v) => (v === "" ? null : v)),
  telefone: digitosOpcionais(/^[0-9]{10,13}$/, "Telefone inválido (DDD + número)."),
  ...endereco,
  dataBatismo: dataOpcional,
  igrejaAnterior: textoOpcional(160),
  observacoes: textoOpcional(1000),
});

export const CAMPOS_MEMBRO = [
  "unidadeId", "nome", "membroDesde", "dataNascimento", "sexo", "estadoCivil", "cpf", "email", "telefone",
  "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf", "dataBatismo", "igrejaAnterior", "observacoes",
] as const;

export const familiarSchema = z.object({
  parentesco: z.enum(PARENTESCOS.map((p) => p.valor) as [string, ...string[]], { error: "Escolha o parentesco." }),
  nome: z.string().trim().min(2, "Informe o nome.").max(160, "Texto muito longo."),
  dataNascimento: dataOpcional,
});

export const situacaoSchema = z
  .object({
    situacao: z.enum(["ativo", "inativo"], { error: "Situação inválida." }),
    motivo: z.string().trim().max(500, "Texto muito longo."),
  })
  .refine((d) => d.situacao !== "inativo" || d.motivo.length >= 5, { path: ["motivo"], message: "Explique o motivo (mínimo de 5 caracteres)." });

export const funcaoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome da função.").max(80, "Texto muito longo."),
  situacao: z.enum(["ativa", "inativa"], { error: "Situação inválida." }),
});

export const atribuirFuncaoSchema = z.object({
  funcaoId: z.uuid({ error: "Escolha a função." }),
  dataInicio: dataOpcional,
});

export const encerrarFuncaoSchema = z.object({ dataFim: dataValida });

/** Funções sugeridas para começar (o usuário escolhe criá-las). */
export const FUNCOES_SUGERIDAS = [
  "Pastor(a)",
  "Presbítero(a)",
  "Diácono(isa)",
  "Evangelista",
  "Missionário(a)",
  "Líder de louvor",
  "Professor(a) da escola bíblica",
  "Líder de jovens",
  "Líder de crianças",
  "Secretário(a)",
  "Tesoureiro(a)",
];
