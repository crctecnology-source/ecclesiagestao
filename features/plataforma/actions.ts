"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { email } from "@/features/autenticacao/schemas";
import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { origemDoSite } from "@/lib/origem";
import { exigirAdminPlataforma } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Ações do administrador da plataforma (o banco confere de novo o papel). */

const novaOrganizacaoSchema = z.object({
  nome: z.string().trim().min(2, "Informe o nome da organização.").max(160, "Texto muito longo."),
  tipo: z.enum(["denominacao", "igreja_independente", "grupo_multi_cnpj"], { error: "Selecione o tipo." }),
  emailAdmin: email,
});

export async function criarOrganizacao(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  await exigirAdminPlataforma();
  const campos = lerCampos(formData, ["nome", "tipo", "emailAdmin"] as const);
  const r = novaOrganizacaoSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("criar_organizacao", {
    p_nome: r.data.nome,
    p_tipo: r.data.tipo,
    p_email_admin: r.data.emailAdmin,
  });
  if (error) {
    if (error.code === "23505") return { erros: { nome: ["Já existe uma organização com este nome."] }, valores: campos };
    return { tipo: "erro", mensagem: mensagemDoErro(error, "criarOrganizacao"), valores: campos };
  }
  const { token } = data as { organizacao_id: string; token: string };
  revalidatePath("/plataforma");
  return {
    tipo: "sucesso",
    mensagem: `Organização criada. Envie o convite a ${r.data.emailAdmin}, que será o administrador da organização.`,
    dado: `${await origemDoSite()}/convite/${token}`,
  };
}

export async function alterarSituacaoOrganizacao(
  organizacaoId: string,
  situacao: "ativa" | "suspensa",
): Promise<EstadoFormulario> {
  await exigirAdminPlataforma();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("alterar_situacao_organizacao", { p_organizacao_id: organizacaoId, p_situacao: situacao });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "alterarSituacaoOrganizacao") };
  revalidatePath("/plataforma");
  return { tipo: "sucesso", mensagem: situacao === "suspensa" ? "Organização suspensa." : "Organização reativada." };
}
