import { z } from "zod";
import { dataReal } from "@/features/membros/schemas";
import { textoOpcional } from "@/lib/formularios";

/** Validação de documentos e licenças (sempre de novo no servidor; o banco confere outra vez). */

export const UNIDADES_VALIDADE = [
  { valor: "dias", rotulo: "dias" },
  { valor: "meses", rotulo: "meses" },
  { valor: "anos", rotulo: "anos" },
] as const;
export type UnidadeValidade = (typeof UNIDADES_VALIDADE)[number]["valor"];

export const OPCOES_VALIDADE = [{ valor: "", rotulo: "Sem validade" }, ...UNIDADES_VALIDADE] as const;

/** Faixas de aviso de vencimento (dias). Os avisos automáticos ficam para as Notificações. */
export const AVISOS_VENCIMENTO = [60, 30, 15] as const;

export const FILTROS_DOCUMENTOS = [
  { valor: "ativos", rotulo: "Ativos" },
  { valor: "vencendo", rotulo: "Vencem em 60 dias" },
  { valor: "vencidos", rotulo: "Vencidos" },
  { valor: "arquivados", rotulo: "Arquivados" },
] as const;
export type FiltroDocumentos = (typeof FILTROS_DOCUMENTOS)[number]["valor"];

/** Tipos comuns em igrejas. A validade é só uma sugestão: muda conforme o município. */
export const TIPOS_SUGERIDOS: { nome: string; quantidade: number | null; unidade: UnidadeValidade | null }[] = [
  { nome: "Alvará de funcionamento", quantidade: 1, unidade: "anos" },
  { nome: "AVCB / CLCB (Corpo de Bombeiros)", quantidade: 3, unidade: "anos" },
  { nome: "Licença sanitária", quantidade: 1, unidade: "anos" },
  { nome: "Estatuto social", quantidade: null, unidade: null },
  { nome: "Ata de eleição da diretoria", quantidade: null, unidade: null },
  { nome: "Comprovante de inscrição no CNPJ", quantidade: null, unidade: null },
  { nome: "Certidão negativa de débitos federais", quantidade: 180, unidade: "dias" },
  { nome: "Certificado de regularidade do FGTS", quantidade: 30, unidade: "dias" },
  { nome: "Contrato de locação do imóvel", quantidade: null, unidade: null },
];

export const TIPOS_ARQUIVO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
};
export const TAMANHO_MAXIMO_ARQUIVO = 10 * 1024 * 1024;
export const ARQUIVOS_POR_ENVIO = 5;
export const TAMANHO_MAXIMO_ENVIO = 20 * 1024 * 1024;

/** Validade: unidade vazia = sem validade (e a quantidade é ignorada). */
const validade = z
  .object({ validadeQuantidade: z.string().trim(), validadeUnidade: z.string().trim() })
  .superRefine((v, ctx) => {
    if (v.validadeUnidade === "") return;
    if (!UNIDADES_VALIDADE.some((u) => u.valor === v.validadeUnidade)) {
      ctx.addIssue({ code: "custom", path: ["validadeUnidade"], message: "Escolha dias, meses ou anos." });
    }
    const n = Number(v.validadeQuantidade);
    if (!/^\d+$/.test(v.validadeQuantidade) || n < 1 || n > 3650) {
      ctx.addIssue({ code: "custom", path: ["validadeQuantidade"], message: "Informe um número entre 1 e 3650." });
    }
  })
  .transform((v) =>
    v.validadeUnidade === ""
      ? { validade_quantidade: null, validade_unidade: null }
      : { validade_quantidade: Number(v.validadeQuantidade), validade_unidade: v.validadeUnidade as UnidadeValidade },
  );

const nomeTipo = z.string().trim().min(2, "Informe o nome do tipo.").max(80, "Texto muito longo.");

export const tipoSchema = z
  .object({ nome: nomeTipo, validadeQuantidade: z.string(), validadeUnidade: z.string() })
  .transform((v, ctx) => {
    const r = validade.safeParse(v);
    if (!r.success) {
      r.error.issues.forEach((i) => ctx.addIssue({ code: "custom", path: i.path, message: i.message }));
      return z.NEVER;
    }
    return { nome: v.nome, ...r.data };
  });

export const edicaoTipoSchema = z
  .object({ nome: nomeTipo, validadeQuantidade: z.string(), validadeUnidade: z.string(), situacao: z.enum(["ativo", "inativo"], "Situação inválida.") })
  .transform((v, ctx) => {
    const r = validade.safeParse(v);
    if (!r.success) {
      r.error.issues.forEach((i) => ctx.addIssue({ code: "custom", path: i.path, message: i.message }));
      return z.NEVER;
    }
    return { nome: v.nome, situacao: v.situacao, ...r.data };
  });

const titulo = z.string().trim().min(3, "Informe o título do documento.").max(160, "Texto muito longo.");
const tipoId = z.uuid("Escolha o tipo de documento.");

/** Dono do documento: "unidade:<id>" ou "cnpj:<id>". */
export const documentoSchema = z.object({
  tipoId,
  titulo,
  dono: z
    .string()
    .trim()
    .regex(/^(unidade|cnpj):[0-9a-f-]{36}$/, "Escolha a unidade ou o CNPJ.")
    .transform((v) => {
      const [tipo, id] = v.split(":");
      return tipo === "unidade" ? { unidade_id: id, pessoa_juridica_id: null } : { unidade_id: null, pessoa_juridica_id: id };
    }),
  observacoes: textoOpcional(1000),
});

export const edicaoDocumentoSchema = z.object({ tipoId, titulo, observacoes: textoOpcional(1000) });

export const motivoSchema = z.object({
  motivo: z.string().trim().min(5, "Explique o motivo (mínimo de 5 caracteres).").max(500, "Texto muito longo."),
});

/** Nova versão (primeira ou renovação). `hoje` vem de fora (fuso de Brasília). */
export function versaoSchema(hoje: string) {
  return z
    .object({
      emitidoEm: z
        .string()
        .trim()
        .refine(dataReal, "Informe a data de emissão.")
        .refine((v) => v <= hoje, "A data de emissão não pode ser no futuro."),
      validadeQuantidade: z.string(),
      validadeUnidade: z.string(),
      numeroDocumento: textoOpcional(80),
      observacoes: textoOpcional(1000),
    })
    .transform((v, ctx) => {
      const r = validade.safeParse(v);
      if (!r.success) {
        r.error.issues.forEach((i) => ctx.addIssue({ code: "custom", path: i.path, message: i.message }));
        return z.NEVER;
      }
      return { emitido_em: v.emitidoEm, numero_documento: v.numeroDocumento, observacoes: v.observacoes, ...r.data };
    });
}

/** Confere a lista de arquivos de um envio (tipo, tamanho, quantidade). O conteúdo é conferido nas ações. */
export function conferirArquivos(arquivos: { name: string; type: string; size: number }[], obrigatorio: boolean): string | null {
  if (arquivos.length === 0) return obrigatorio ? "Escolha pelo menos um arquivo." : null;
  if (arquivos.length > ARQUIVOS_POR_ENVIO) return `Envie no máximo ${ARQUIVOS_POR_ENVIO} arquivos por vez.`;
  for (const a of arquivos) {
    if (!TIPOS_ARQUIVO[a.type]) return `"${a.name}": envie PDF, JPG ou PNG.`;
    if (a.size > TAMANHO_MAXIMO_ARQUIVO) return `"${a.name}" passa de 10 MB.`;
  }
  if (arquivos.reduce((t, a) => t + a.size, 0) > TAMANHO_MAXIMO_ENVIO) return "Os arquivos juntos passam de 20 MB. Envie em partes.";
  return null;
}

/** Vencimento em relação a hoje (datas AAAA-MM-DD). */
export type SituacaoVencimento = { tipo: "sem_validade" } | { tipo: "vencido"; dias: number } | { tipo: "a_vencer"; dias: number };

export function situacaoDoVencimento(venceEm: string | null, hoje: string): SituacaoVencimento {
  if (!venceEm) return { tipo: "sem_validade" };
  const dia = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  const dias = Math.round((dia(venceEm) - dia(hoje)) / 86_400_000);
  return dias < 0 ? { tipo: "vencido", dias: -dias } : { tipo: "a_vencer", dias };
}

/** "1 ano", "6 meses", "180 dias". */
export function textoValidade(quantidade: number | null, unidade: string | null): string {
  if (!quantidade || !unidade) return "Sem validade";
  const singular: Record<string, string> = { dias: "dia", meses: "mês", anos: "ano" };
  return `${quantidade} ${quantidade === 1 ? singular[unidade] : unidade}`;
}
