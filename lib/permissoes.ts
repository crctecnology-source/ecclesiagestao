/**
 * Papéis, módulos e níveis de permissão (espelho do catálogo do banco, migration 3).
 * A regra que vale é a do banco (RLS e funções); aqui ficam rótulos e checagens
 * para montar telas e menus.
 */

export const NIVEIS = { nenhum: 0, consulta: 1, edicao: 2, administracao: 3 } as const;
export type Nivel = 0 | 1 | 2 | 3;

export const ROTULO_NIVEL: Record<Nivel, string> = {
  0: "Sem acesso",
  1: "Consulta",
  2: "Edição",
  3: "Administração",
};

export const PAPEIS = [
  { codigo: "admin_organizacao", nome: "Administrador da organização" },
  { codigo: "admin_igreja", nome: "Administrador da igreja" },
  { codigo: "responsavel_filial", nome: "Responsável pela filial" },
  { codigo: "financeiro", nome: "Financeiro" },
  { codigo: "secretaria", nome: "Secretaria" },
  { codigo: "consulta", nome: "Consulta" },
] as const;

export type CodigoPapel = (typeof PAPEIS)[number]["codigo"];
export const CODIGOS_PAPEL = PAPEIS.map((p) => p.codigo) as [CodigoPapel, ...CodigoPapel[]];

export function nomeDoPapel(codigo: string): string {
  return PAPEIS.find((p) => p.codigo === codigo)?.nome ?? codigo;
}

export const MODULOS = [
  "organizacional",
  "usuarios",
  "financeiro",
  "documentos",
  "membros",
  "secretaria",
  "batismo",
  "transferencias",
  "notificacoes",
  "relatorios",
  "auditoria",
] as const;
export type Modulo = (typeof MODULOS)[number];

export type MapaPermissoes = Partial<Record<Modulo, Nivel>>;

export function nivelEm(permissoes: MapaPermissoes, modulo: Modulo): Nivel {
  return permissoes[modulo] ?? 0;
}

export function pode(permissoes: MapaPermissoes, modulo: Modulo, minimo: Nivel): boolean {
  return nivelEm(permissoes, modulo) >= minimo;
}

export const TIPOS_ORGANIZACAO = [
  { valor: "denominacao", rotulo: "Denominação com várias igrejas" },
  { valor: "igreja_independente", rotulo: "Igreja independente" },
  { valor: "grupo_multi_cnpj", rotulo: "Organização com vários CNPJs" },
] as const;

export const TIPOS_UNIDADE = [
  { valor: "sede", rotulo: "Sede" },
  { valor: "filial", rotulo: "Filial" },
  { valor: "congregacao", rotulo: "Congregação" },
  { valor: "ponto_de_pregacao", rotulo: "Ponto de pregação" },
] as const;

export function rotuloDe<T extends { valor: string; rotulo: string }>(lista: readonly T[], valor: string): string {
  return lista.find((i) => i.valor === valor)?.rotulo ?? valor;
}

// ----------------------------------------------------------------------------
// Financeiro (espelho dos valores aceitos pelo banco, migration 7)
// ----------------------------------------------------------------------------

export const TIPOS_LANCAMENTO = [
  { valor: "receita", rotulo: "Receita" },
  { valor: "despesa", rotulo: "Despesa" },
] as const;

export const TIPOS_CONTA = [
  { valor: "caixa", rotulo: "Caixa (dinheiro)" },
  { valor: "conta_corrente", rotulo: "Conta corrente" },
  { valor: "poupanca", rotulo: "Poupança" },
  { valor: "aplicacao", rotulo: "Aplicação" },
  { valor: "outra", rotulo: "Outra" },
] as const;

export const FORMAS_PAGAMENTO = [
  { valor: "dinheiro", rotulo: "Dinheiro" },
  { valor: "pix", rotulo: "Pix" },
  { valor: "transferencia", rotulo: "Transferência" },
  { valor: "cartao_debito", rotulo: "Cartão de débito" },
  { valor: "cartao_credito", rotulo: "Cartão de crédito" },
  { valor: "boleto", rotulo: "Boleto" },
  { valor: "cheque", rotulo: "Cheque" },
  { valor: "outra", rotulo: "Outra" },
] as const;

// ----------------------------------------------------------------------------
// Membros (espelho dos valores aceitos pelo banco, migration 8)
// ----------------------------------------------------------------------------

export const PARENTESCOS = [
  { valor: "conjuge", rotulo: "Cônjuge" },
  { valor: "filho", rotulo: "Filho(a)" },
  { valor: "pai", rotulo: "Pai" },
  { valor: "mae", rotulo: "Mãe" },
  { valor: "irmao", rotulo: "Irmão(ã)" },
  { valor: "outro", rotulo: "Outro" },
] as const;

export const ESTADOS_CIVIS = [
  { valor: "solteiro", rotulo: "Solteiro(a)" },
  { valor: "casado", rotulo: "Casado(a)" },
  { valor: "uniao_estavel", rotulo: "União estável" },
  { valor: "separado", rotulo: "Separado(a)" },
  { valor: "divorciado", rotulo: "Divorciado(a)" },
  { valor: "viuvo", rotulo: "Viúvo(a)" },
] as const;

export const SEXOS = [
  { valor: "feminino", rotulo: "Feminino" },
  { valor: "masculino", rotulo: "Masculino" },
] as const;
