"use server";

import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { VERSAO_CONSENTIMENTO } from "@/lib/consentimento";
import { hoje } from "@/lib/datas";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CAMPOS_INSCRICAO, inscricaoPublicaSchema } from "./schemas";

/**
 * Envio da inscrição de batismo pelo link público (sem login). A resposta é
 * sempre a mesma quando o envio é aceito. O código vem da URL e é conferido
 * pelo banco, que também decide se o candidato é menor de idade.
 */
export async function enviarInscricao(codigo: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  // Campo invisível para robôs: pessoas não o preenchem.
  if (String(formData.get("site") ?? "") !== "") {
    return { tipo: "sucesso", mensagem: "Inscrição enviada." };
  }
  const campos = lerCampos(formData, CAMPOS_INSCRICAO);
  const r = inscricaoPublicaSchema(hoje()).safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const d = r.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("enviar_inscricao_batismo", {
    p_codigo: codigo,
    p_consentimento: d.aceite === "sim",
    p_versao_consentimento: VERSAO_CONSENTIMENTO,
    p_dados: {
      nome: d.nome,
      data_nascimento: d.dataNascimento,
      cpf: d.cpf,
      telefone: d.telefone,
      email: d.email,
      relacao_com_igreja: d.relacaoComIgreja,
      mensagem: d.mensagem,
      responsavel_nome: d.responsavelNome,
      responsavel_telefone: d.responsavelTelefone,
    },
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "enviarInscricao"), valores: campos };
  return { tipo: "sucesso", mensagem: "Inscrição enviada. A igreja vai analisar e entrar em contato." };
}
