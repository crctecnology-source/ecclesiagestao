import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarLancamento } from "@/features/financeiro/actions";
import type { Categoria, Conta, Lancamento } from "@/features/financeiro/consultas";
import type { PessoaJuridica, Unidade } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { centavosParaCampo } from "@/lib/dinheiro";
import { FORMAS_PAGAMENTO, TIPOS_LANCAMENTO } from "@/lib/permissoes";

/**
 * Formulário de lançamento. O CNPJ não é escolhido: vem da unidade (no banco).
 * A conta precisa ser desse mesmo CNPJ e a categoria, do mesmo tipo — o servidor
 * e o banco conferem; aqui as opções já vêm agrupadas para facilitar a escolha.
 */
export function FormularioLancamento({
  lancamento,
  unidades,
  contas,
  categorias,
  cnpjs,
  dataPadrao,
}: {
  lancamento?: Lancamento;
  /** Unidades em que o usuário pode lançar (já com CNPJ). */
  unidades: Unidade[];
  contas: Conta[];
  categorias: Categoria[];
  cnpjs: PessoaJuridica[];
  dataPadrao: string;
}) {
  const cnpj = new Map(cnpjs.map((c) => [c.id, formatarCnpj(c.cnpj)]));
  const ativaOuAtual = <T extends { id: string; situacao: string }>(itens: T[], atual?: string) =>
    itens.filter((i) => i.situacao === "ativa" || i.id === atual);

  return (
    <Formulario acao={salvarLancamento.bind(null, lancamento?.id ?? null)} rotuloBotao={lancamento ? "Salvar alterações" : "Lançar"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Selecao nome="tipo" rotulo="Tipo" required opcoes={TIPOS_LANCAMENTO} defaultValue={lancamento?.tipo ?? "receita"} />
        <Campo nome="data" rotulo="Data" type="date" required defaultValue={lancamento?.data ?? dataPadrao} />
      </div>
      <Campo nome="descricao" rotulo="Descrição" required maxLength={200} defaultValue={lancamento?.descricao} placeholder="Ex.: Dízimos do culto de domingo" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          nome="valor"
          rotulo="Valor (R$)"
          required
          inputMode="decimal"
          placeholder="0,00"
          defaultValue={lancamento ? centavosParaCampo(lancamento.valor) : ""}
        />
        <Selecao nome="formaPagamento" rotulo="Forma de pagamento" vazio="Não informada" opcoes={FORMAS_PAGAMENTO} defaultValue={lancamento?.forma_pagamento ?? ""} />
      </div>
      <Selecao
        nome="unidadeId"
        rotulo="Unidade"
        required
        vazio="Selecione"
        opcoes={unidades.map((u) => ({ valor: u.id, rotulo: `${u.nome} (CNPJ ${cnpj.get(u.pessoa_juridica_id ?? "") ?? "—"})` }))}
        defaultValue={lancamento?.unidade_id ?? (unidades.length === 1 ? unidades[0].id : "")}
        dica="O lançamento vai para o livro caixa do CNPJ responsável pela unidade."
      />
      <Selecao
        nome="contaId"
        rotulo="Conta"
        required
        vazio="Selecione"
        opcoes={ativaOuAtual(contas, lancamento?.conta_id).map((c) => ({
          valor: c.id,
          rotulo: `${c.nome} (CNPJ ${cnpj.get(c.pessoa_juridica_id) ?? "—"})`,
        }))}
        defaultValue={lancamento?.conta_id ?? ""}
        dica="Escolha uma conta do mesmo CNPJ da unidade."
      />
      <Selecao
        nome="categoriaId"
        rotulo="Categoria"
        required
        vazio="Selecione"
        opcoes={ativaOuAtual(categorias, lancamento?.categoria_id).map((c) => ({
          valor: c.id,
          rotulo: `${c.tipo === "receita" ? "Receita" : "Despesa"} › ${c.nome}`,
        }))}
        defaultValue={lancamento?.categoria_id ?? ""}
        dica="A categoria precisa ser do mesmo tipo do lançamento."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="documento" rotulo="Documento" maxLength={60} defaultValue={lancamento?.documento ?? ""} placeholder="Nº da nota, recibo…" />
        <Campo nome="observacao" rotulo="Observação" maxLength={500} defaultValue={lancamento?.observacao ?? ""} />
      </div>
    </Formulario>
  );
}
