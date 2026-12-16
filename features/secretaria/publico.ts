"use server";

import { mensagemDoErro } from "@/lib/erros-banco";
import { errosPorCampo, lerCampos, type EstadoFormulario } from "@/lib/formularios";
import { VERSAO_CONSENTIMENTO } from "@/lib/consentimento";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CAMPOS_SOLICITACAO, solicitacaoPublicaSchema } from "./schemas";

/**
 * Envio do formulário público (sem login). Quem envia não fica sabendo se a
 * pessoa já é membro; a resposta é sempre a mesma quando o envio é aceito.
 * O código do link vem da URL e é conferido pelo banco.
 */
export async function enviarSolicitacao(codigo: string, _anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  // Campo invisível para robôs: pessoas não o preenchem.
  if (String(formData.get("site") ?? "") !== "") {
    return { tipo: "sucesso", mensagem: "Cadastro enviado." };
  }
  const campos = lerCampos(formData, CAMPOS_SOLICITACAO);
  const r = solicitacaoPublicaSchema.safeParse(campos);
  if (!r.success) return { erros: errosPorCampo(r.error), valores: campos };

  const d = r.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("enviar_solicitacao_cadastro", {
    p_codigo: codigo,
    p_consentimento: d.aceite === "sim",
    p_versao_consentimento: VERSAO_CONSENTIMENTO,
    p_dados: {
      nome: d.nome,
      data_nascimento: d.dataNascimento,
      sexo: d.sexo,
      estado_civil: d.estadoCivil,
      cpf: d.cpf,
      email: d.email,
      telefone: d.telefone,
      cep: d.cep,
      logradouro: d.logradouro,
      numero: d.numero,
      complemento: d.complemento,
      bairro: d.bairro,
      cidade: d.cidade,
      uf: d.uf,
      data_batismo: d.dataBatismo,
      igreja_anterior: d.igrejaAnterior,
      mensagem: d.mensagem,
    },
  });
  if (error) return { tipo: "erro", mensagem: mensagemDoErro(error, "enviarSolicitacao"), valores: campos };
  return { tipo: "sucesso", mensagem: "Cadastro enviado. A igreja vai analisar seus dados e entrar em contato." };
}
