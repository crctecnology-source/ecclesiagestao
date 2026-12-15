import { z } from "zod";

/**
 * Validação dos formulários de acesso.
 * Usada no servidor (nunca confiar no navegador).
 */

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Informe o e-mail.")
  .pipe(z.email("E-mail inválido."));

/** Mínimo de 8 caracteres, com pelo menos uma letra e um número. */
const novaSenha = z
  .string()
  .min(8, "A senha precisa ter pelo menos 8 caracteres.")
  .max(72, "A senha pode ter no máximo 72 caracteres.")
  .regex(/[A-Za-z]/, "A senha precisa ter pelo menos uma letra.")
  .regex(/[0-9]/, "A senha precisa ter pelo menos um número.");

const senhasIguais = {
  path: ["confirmarSenha"],
  message: "As senhas não conferem.",
  when: (payload: { value: unknown }) => {
    const v = payload.value as { senha?: unknown; confirmarSenha?: unknown } | undefined;
    return typeof v?.senha === "string" && typeof v?.confirmarSenha === "string";
  },
};

export const entrarSchema = z.object({
  email,
  senha: z.string().min(1, "Informe a senha."),
});

export const cadastroSchema = z
  .object({
    nome: z.string().trim().min(2, "Informe seu nome.").max(120, "Nome muito longo."),
    email,
    senha: novaSenha,
    confirmarSenha: z.string(),
  })
  .refine((d) => d.senha === d.confirmarSenha, senhasIguais);

export const recuperarSenhaSchema = z.object({ email });

export const novaSenhaSchema = z
  .object({ senha: novaSenha, confirmarSenha: z.string() })
  .refine((d) => d.senha === d.confirmarSenha, senhasIguais);

export const contaSchema = z.object({
  nome: z.string().trim().min(2, "Informe seu nome.").max(120, "Nome muito longo."),
  telefone: z
    .string()
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || /^[0-9]{10,13}$/.test(v), "Telefone inválido (DDD + número).")
    .transform((v) => (v === "" ? null : v)),
});
