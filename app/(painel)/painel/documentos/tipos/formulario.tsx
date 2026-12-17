import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarTipo } from "@/features/documentos/actions";
import type { TipoDocumento } from "@/features/documentos/consultas";
import { OPCOES_VALIDADE } from "@/features/documentos/schemas";

const SITUACOES = [
  { valor: "ativo", rotulo: "Ativo" },
  { valor: "inativo", rotulo: "Inativo" },
];

export function FormularioTipo({ tipo }: { tipo?: TipoDocumento }) {
  return (
    <Formulario acao={salvarTipo.bind(null, tipo?.id ?? null)} rotuloBotao="Salvar">
      <Campo nome="nome" rotulo="Nome" required maxLength={80} defaultValue={tipo?.nome} />
      <div className="grid grid-cols-2 gap-3">
        <Campo nome="validadeQuantidade" rotulo="Validade padrão" type="number" min={1} max={3650} defaultValue={tipo?.validade_quantidade ?? undefined} />
        <Selecao nome="validadeUnidade" rotulo="Unidade da validade" opcoes={OPCOES_VALIDADE} defaultValue={tipo?.validade_unidade ?? ""} />
      </div>
      <p className="text-xs text-ink-muted">Escolha &quot;Sem validade&quot; para documentos permanentes (estatuto, atas). Cada versão pode ajustar a validade.</p>
      {tipo && <Selecao nome="situacao" rotulo="Situação" opcoes={SITUACOES} defaultValue={tipo.situacao} />}
    </Formulario>
  );
}
