/**
 * Tradução de erros do PostgreSQL/Supabase para mensagens amigáveis.
 * Detalhes técnicos ficam só no log do servidor.
 */
export type ErroBanco = { code?: string; message: string };

export const ERRO_GENERICO = "Não foi possível concluir agora. Tente novamente em instantes.";

/** Mensagem nativa do PostgreSQL (em inglês), que não deve ir para a tela. */
const MENSAGEM_TECNICA = /permission denied|row-level security|duplicate key|violates|constraint/i;

export function mensagemDoErro(erro: ErroBanco, contexto: string): string {
  // Mensagens escritas por nós nas funções do banco já estão em português.
  const propria = !MENSAGEM_TECNICA.test(erro.message);
  switch (erro.code) {
    case "23505":
      return propria ? erro.message : "Já existe um cadastro com estes dados.";
    case "23503":
      return "Um dos itens selecionados não existe ou não pertence a esta organização.";
    case "23514":
      return /ciclo/.test(erro.message) ? "A unidade superior escolhida criaria um ciclo." : "Algum dado está fora do formato aceito.";
    case "42501":
      return propria ? erro.message : "Você não tem permissão para esta operação.";
    case "22023":
    case "P0001":
    case "P0002":
      return propria ? erro.message : ERRO_GENERICO;
    default:
      console.error(`[${contexto}]`, erro.code, erro.message);
      return ERRO_GENERICO;
  }
}
