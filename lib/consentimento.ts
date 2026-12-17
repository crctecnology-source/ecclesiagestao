/**
 * Texto do aceite exibido nos formulários públicos. A versão fica gravada em
 * cada envio; ao mudar o texto, mude também a versão.
 * Pendente: revisão jurídica do texto (registrado em PROGRESSO_DO_PROJETO.md).
 */
export const VERSAO_CONSENTIMENTO = "2026-12";

export function textoDoConsentimento(organizacao: string): string {
  return `Autorizo ${organizacao} a usar os dados informados neste formulário para analisar meu pedido de cadastro como membro e, se aprovado, manter meu cadastro na igreja. Os dados ficam visíveis apenas para as pessoas autorizadas pela organização. Posso pedir a correção ou a exclusão dos meus dados à igreja a qualquer momento.`;
}

/** Aceite do formulário de batismo. Para menores de 18 anos, quem aceita é o responsável legal. */
export function textoDoConsentimentoBatismo(organizacao: string): string {
  return `Autorizo ${organizacao} a usar os dados informados neste formulário para analisar a inscrição para o batismo, organizar a preparação e a celebração e, depois do batismo, registrá-lo no cadastro da igreja. Se o candidato tiver menos de 18 anos, declaro ser o responsável legal por ele e dou esta autorização em nome dele. Os dados ficam visíveis apenas para as pessoas autorizadas pela organização. A correção ou a exclusão dos dados pode ser pedida à igreja a qualquer momento.`;
}
