import { CamposEndereco, OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarCnpj } from "@/features/organizacao/actions";
import type { PessoaJuridica } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";

export function FormularioCnpj({ pj }: { pj?: PessoaJuridica }) {
  return (
    <Formulario acao={salvarCnpj.bind(null, pj?.id ?? null)} rotuloBotao="Salvar">
      {pj ? (
        <p className="text-sm">
          <span className="text-ink-muted">CNPJ: </span>
          <span className="font-semibold">{formatarCnpj(pj.cnpj)}</span>
          <span className="block text-xs text-ink-muted">O número do CNPJ não pode ser alterado.</span>
        </p>
      ) : (
        <Campo nome="cnpj" rotulo="CNPJ" required dica="Aceita o formato numérico e o novo formato alfanumérico." maxLength={18} />
      )}
      <Campo nome="razaoSocial" rotulo="Razão social" required defaultValue={pj?.razao_social} />
      <Campo nome="nomeFantasia" rotulo="Nome fantasia" defaultValue={pj?.nome_fantasia ?? ""} />
      <CamposEndereco valores={pj} />
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={pj?.situacao ?? "ativa"} />
    </Formulario>
  );
}
