import { OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarDenominacao } from "@/features/organizacao/actions";
import type { Denominacao } from "@/features/organizacao/consultas";

export function FormularioDenominacao({ denominacao }: { denominacao?: Denominacao }) {
  return (
    <Formulario acao={salvarDenominacao.bind(null, denominacao?.id ?? null)} rotuloBotao="Salvar">
      <Campo nome="nome" rotulo="Nome" required defaultValue={denominacao?.nome} />
      <Campo nome="sigla" rotulo="Sigla" defaultValue={denominacao?.sigla ?? ""} />
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={denominacao?.situacao ?? "ativa"} />
    </Formulario>
  );
}
