import { OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarCategoria } from "@/features/financeiro/actions";
import type { Categoria } from "@/features/financeiro/consultas";
import { TIPOS_LANCAMENTO } from "@/lib/permissoes";

export function FormularioCategoria({ categoria }: { categoria?: Categoria }) {
  return (
    <Formulario acao={salvarCategoria.bind(null, categoria?.id ?? null)} rotuloBotao="Salvar">
      {categoria ? (
        <p className="text-sm">
          <span className="text-ink-muted">Tipo: </span>
          <span className="font-semibold">{categoria.tipo === "receita" ? "Receita" : "Despesa"}</span>
        </p>
      ) : (
        <Selecao nome="tipo" rotulo="Tipo" required opcoes={TIPOS_LANCAMENTO} defaultValue="receita" />
      )}
      <Campo nome="nome" rotulo="Nome" required maxLength={80} defaultValue={categoria?.nome} />
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={categoria?.situacao ?? "ativa"} />
    </Formulario>
  );
}
