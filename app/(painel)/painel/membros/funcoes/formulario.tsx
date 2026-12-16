import { OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarFuncaoMinisterial } from "@/features/membros/actions";
import type { FuncaoMinisterial } from "@/features/membros/consultas";

export function FormularioFuncao({ funcao }: { funcao?: FuncaoMinisterial }) {
  return (
    <Formulario acao={salvarFuncaoMinisterial.bind(null, funcao?.id ?? null)} rotuloBotao="Salvar">
      <Campo nome="nome" rotulo="Nome" required maxLength={80} defaultValue={funcao?.nome} />
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={funcao?.situacao ?? "ativa"} />
    </Formulario>
  );
}
