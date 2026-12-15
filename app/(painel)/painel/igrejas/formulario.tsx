import { OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarIgreja } from "@/features/organizacao/actions";
import type { Denominacao, Igreja } from "@/features/organizacao/consultas";

export function FormularioIgreja({ igreja, denominacoes }: { igreja?: Igreja; denominacoes: Denominacao[] }) {
  const opcoes = denominacoes
    .filter((d) => d.situacao === "ativa" || d.id === igreja?.denominacao_id)
    .map((d) => ({ valor: d.id, rotulo: d.sigla ? `${d.nome} (${d.sigla})` : d.nome }));
  return (
    <Formulario acao={salvarIgreja.bind(null, igreja?.id ?? null)} rotuloBotao="Salvar">
      <Campo nome="nome" rotulo="Nome da igreja" required defaultValue={igreja?.nome} />
      <Selecao
        nome="denominacaoId"
        rotulo="Denominação"
        vazio="Nenhuma (igreja independente)"
        opcoes={opcoes}
        defaultValue={igreja?.denominacao_id ?? ""}
      />
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={igreja?.situacao ?? "ativa"} />
    </Formulario>
  );
}
