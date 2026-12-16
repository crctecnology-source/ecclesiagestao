import { z } from "zod";
import { textoParaCentavos } from "@/lib/dinheiro";
import { textoOpcional } from "@/lib/formularios";
import { FORMAS_PAGAMENTO, TIPOS_CONTA } from "@/lib/permissoes";

/** Validação do módulo financeiro (sempre de novo no servidor; o banco confere outra vez). */

const situacao = z.enum(["ativa", "inativa"], { error: "Situação inválida." });
const tipoLancamento = z.enum(["receita", "despesa"], { error: "Escolha receita ou despesa." });
const id = (mensagem: string) => z.uuid({ error: mensagem });

/** Data no formato do campo date (AAAA-MM-DD), existente e a partir de 2000. */
export const dataValida = z
  .string()
  .trim()
  .refine((v) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const [a, m, d] = v.split("-").map(Number);
    const data = new Date(Date.UTC(a, m - 1, d));
    return a >= 2000 && data.getUTCFullYear() === a && data.getUTCMonth() === m - 1 && data.getUTCDate() === d;
  }, "Informe uma data válida.");

/** Mês no formato AAAA-MM (campo month). */
export const mesValido = z
  .string()
  .trim()
  .refine((v) => /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && Number(v.slice(0, 4)) >= 2000, "Informe um mês válido.");

/** Valor em reais digitado, convertido para centavos inteiros. */
const centavos = (opcoes: { positivo: boolean }) =>
  z
    .string()
    .transform((v, ctx) => {
      const c = textoParaCentavos(v);
      if (c === null) {
        ctx.addIssue({ code: "custom", message: "Informe um valor válido (ex.: 1.234,56)." });
        return z.NEVER;
      }
      if (opcoes.positivo && c <= 0) {
        ctx.addIssue({ code: "custom", message: "O valor precisa ser maior que zero." });
        return z.NEVER;
      }
      return c;
    });

export const categoriaSchema = z.object({
  tipo: tipoLancamento,
  nome: z.string().trim().min(2, "Informe o nome da categoria.").max(80, "Texto muito longo."),
  situacao,
});
export const categoriaEdicaoSchema = categoriaSchema.omit({ tipo: true });

export const contaSchema = z.object({
  pessoaJuridicaId: id("Escolha o CNPJ da conta."),
  nome: z.string().trim().min(2, "Informe o nome da conta.").max(80, "Texto muito longo."),
  tipo: z.enum(TIPOS_CONTA.map((t) => t.valor) as [string, ...string[]], { error: "Tipo de conta inválido." }),
  banco: textoOpcional(80),
  agencia: textoOpcional(20),
  numeroConta: textoOpcional(30),
  saldoInicial: centavos({ positivo: false }),
  dataSaldoInicial: dataValida,
  situacao,
});
export const contaEdicaoSchema = contaSchema.omit({ pessoaJuridicaId: true });

export const lancamentoSchema = z.object({
  unidadeId: id("Escolha a unidade."),
  tipo: tipoLancamento,
  categoriaId: id("Escolha a categoria."),
  contaId: id("Escolha a conta."),
  data: dataValida,
  valor: centavos({ positivo: true }),
  descricao: z.string().trim().min(3, "Descreva o lançamento.").max(200, "Texto muito longo."),
  formaPagamento: z
    .string()
    .trim()
    .refine((v) => v === "" || FORMAS_PAGAMENTO.some((f) => f.valor === v), "Forma de pagamento inválida.")
    .transform((v) => (v === "" ? null : v)),
  documento: textoOpcional(60),
  observacao: textoOpcional(500),
});

export const motivoSchema = z.object({
  motivo: z.string().trim().min(5, "Explique o motivo (mínimo de 5 caracteres).").max(500, "Texto muito longo."),
});

export const fechamentoSchema = z.object({
  pessoaJuridicaId: id("Escolha o CNPJ."),
  competencia: mesValido,
});

/** Comprovantes aceitos (o bucket do Storage tem a mesma regra). */
export const TIPOS_COMPROVANTE: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
export const TAMANHO_MAXIMO_COMPROVANTE = 5 * 1024 * 1024;

/** Categorias sugeridas para começar (o usuário escolhe criá-las). */
export const CATEGORIAS_SUGERIDAS: { tipo: "receita" | "despesa"; nome: string }[] = [
  { tipo: "receita", nome: "Dízimos" },
  { tipo: "receita", nome: "Ofertas" },
  { tipo: "receita", nome: "Ofertas missionárias" },
  { tipo: "receita", nome: "Doações" },
  { tipo: "receita", nome: "Eventos" },
  { tipo: "receita", nome: "Rendimentos financeiros" },
  { tipo: "despesa", nome: "Aluguel" },
  { tipo: "despesa", nome: "Energia elétrica" },
  { tipo: "despesa", nome: "Água e esgoto" },
  { tipo: "despesa", nome: "Internet e telefone" },
  { tipo: "despesa", nome: "Salários e encargos" },
  { tipo: "despesa", nome: "Prebenda pastoral" },
  { tipo: "despesa", nome: "Manutenção e reformas" },
  { tipo: "despesa", nome: "Material de limpeza" },
  { tipo: "despesa", nome: "Missões" },
  { tipo: "despesa", nome: "Ação social" },
  { tipo: "despesa", nome: "Tarifas bancárias" },
  { tipo: "despesa", nome: "Impostos e taxas" },
];
