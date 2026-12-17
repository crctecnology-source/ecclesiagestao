import { z } from "zod";
import { dataReal } from "@/features/membros/schemas";
import { cpfValido, limparCpf } from "@/lib/cpf";
import { digitosOpcionais, textoOpcional } from "@/lib/formularios";

/** Validação do batismo (sempre de novo no servidor; o banco confere outra vez). */

export const RELACOES_COM_IGREJA = [
  { valor: "membro", rotulo: "Já sou membro desta igreja" },
  { valor: "frequenta", rotulo: "Frequento, mas não sou membro" },
  { valor: "visitante", rotulo: "Estou conhecendo a igreja" },
] as const;

export const SITUACOES_INSCRICAO = [
  { valor: "pendente", rotulo: "Pendentes" },
  { valor: "aprovada", rotulo: "Aprovadas" },
  { valor: "batizada", rotulo: "Batizados" },
  { valor: "recusada", rotulo: "Recusadas" },
  { valor: "desistiu", rotulo: "Desistências" },
] as const;

/** Idade em anos completos numa data (as duas em AAAA-MM-DD). */
export function idadeEm(nascimento: string, data: string): number {
  const [an, mn, dn] = nascimento.split("-").map(Number);
  const [a, m, d] = data.split("-").map(Number);
  return a - an - (m < mn || (m === mn && d < dn) ? 1 : 0);
}

const telefone = digitosOpcionais(/^[0-9]{10,13}$/, "Telefone inválido (DDD + número).");

/** Formulário público de inscrição. `hoje` vem de fora (fuso de Brasília) para decidir se é menor. */
export function inscricaoPublicaSchema(hoje: string) {
  return z
    .object({
      nome: z.string().trim().min(3, "Informe o nome completo.").max(160, "Texto muito longo."),
      dataNascimento: z
        .string()
        .trim()
        .refine(dataReal, "Informe a data de nascimento.")
        .refine((v) => v <= hoje, "A data de nascimento não pode ser no futuro."),
      cpf: z
        .string()
        .transform(limparCpf)
        .refine((v) => v === "" || cpfValido(v), "CPF inválido. Confira os números.")
        .transform((v) => (v === "" ? null : v)),
      telefone,
      email: z
        .string()
        .trim()
        .toLowerCase()
        .refine((v) => v === "" || z.email().safeParse(v).success, "E-mail inválido.")
        .transform((v) => (v === "" ? null : v)),
      relacaoComIgreja: z.enum(["membro", "frequenta", "visitante"], { error: "Escolha uma opção." }),
      mensagem: textoOpcional(1000),
      responsavelNome: textoOpcional(160),
      responsavelTelefone: telefone,
      aceite: z.literal("sim", { error: "É preciso aceitar o uso dos dados para enviar." }),
    })
    .superRefine((d, ctx) => {
      if (!d.telefone && !d.email) {
        ctx.addIssue({ code: "custom", path: ["telefone"], message: "Informe um telefone ou um e-mail para a igreja entrar em contato." });
      }
      if (dataReal(d.dataNascimento) && d.dataNascimento <= hoje && idadeEm(d.dataNascimento, hoje) < 18) {
        if (!d.responsavelNome || d.responsavelNome.length < 3) {
          ctx.addIssue({ code: "custom", path: ["responsavelNome"], message: "Menor de 18 anos: informe o nome do responsável." });
        }
        if (!d.responsavelTelefone) {
          ctx.addIssue({ code: "custom", path: ["responsavelTelefone"], message: "Menor de 18 anos: informe o telefone do responsável." });
        }
      }
    });
}

export const CAMPOS_INSCRICAO = [
  "nome", "dataNascimento", "cpf", "telefone", "email", "relacaoComIgreja", "mensagem", "responsavelNome", "responsavelTelefone", "aceite",
] as const;

export const motivoSchema = z.object({
  motivo: z.string().trim().min(5, "Explique o motivo (mínimo de 5 caracteres).").max(500, "Texto muito longo."),
});

export const preparacaoSchema = z.object({
  data: z.string().trim().refine(dataReal, "Informe a data em que a preparação foi concluída."),
});

export const agendamentoSchema = z.object({ celebracaoId: z.uuid({ error: "Escolha a celebração." }) });

/** "membro:<id>", "unidade:<id>" ou "nenhum". */
export const registroSchema = z.object({
  cadastro: z
    .string()
    .trim()
    .refine((v) => v === "nenhum" || /^(membro|unidade):[0-9a-f-]{36}$/.test(v), "Escolha o que fazer no cadastro de membros."),
});

export function lerRegistro(cadastro: string): { membroId: string | null; unidadeId: string | null } {
  const [tipo, id] = cadastro.split(":");
  return { membroId: tipo === "membro" ? id : null, unidadeId: tipo === "unidade" ? id : null };
}

const horario = z
  .string()
  .trim()
  .refine((v) => v === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(v), "Horário inválido.")
  .transform((v) => (v === "" ? null : v));

export const celebracaoSchema = z.object({
  unidadeId: z.uuid({ error: "Escolha a unidade." }),
  data: z.string().trim().refine(dataReal, "Informe a data da celebração."),
  horario,
  local: textoOpcional(200),
  observacoes: textoOpcional(1000),
});

export const edicaoCelebracaoSchema = celebracaoSchema.omit({ unidadeId: true });
