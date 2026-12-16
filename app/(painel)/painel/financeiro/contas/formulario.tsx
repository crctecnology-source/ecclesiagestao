import { OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarConta } from "@/features/financeiro/actions";
import type { Conta } from "@/features/financeiro/consultas";
import type { PessoaJuridica } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { centavosParaCampo } from "@/lib/dinheiro";
import { TIPOS_CONTA } from "@/lib/permissoes";

export function FormularioConta({ conta, cnpjs, dataPadrao }: { conta?: Conta; cnpjs: PessoaJuridica[]; dataPadrao: string }) {
  const doCnpj = cnpjs.find((c) => c.id === conta?.pessoa_juridica_id);
  return (
    <Formulario acao={salvarConta.bind(null, conta?.id ?? null)} rotuloBotao="Salvar">
      {conta ? (
        <p className="text-sm">
          <span className="text-ink-muted">CNPJ: </span>
          <span className="font-semibold">{doCnpj ? `${formatarCnpj(doCnpj.cnpj)} — ${doCnpj.razao_social}` : "—"}</span>
        </p>
      ) : (
        <Selecao
          nome="pessoaJuridicaId"
          rotulo="CNPJ"
          required
          vazio="Selecione"
          opcoes={cnpjs.map((c) => ({ valor: c.id, rotulo: `${formatarCnpj(c.cnpj)} — ${c.razao_social}` }))}
          dica="A conta pertence ao livro caixa deste CNPJ. Não pode ser trocado depois."
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="nome" rotulo="Nome da conta" required maxLength={80} defaultValue={conta?.nome} placeholder="Ex.: Caixa da secretaria" />
        <Selecao nome="tipo" rotulo="Tipo" required opcoes={TIPOS_CONTA} defaultValue={conta?.tipo ?? "conta_corrente"} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo nome="banco" rotulo="Banco" maxLength={80} defaultValue={conta?.banco ?? ""} />
        <Campo nome="agencia" rotulo="Agência" maxLength={20} defaultValue={conta?.agencia ?? ""} />
        <Campo nome="numeroConta" rotulo="Número da conta" maxLength={30} defaultValue={conta?.numero_conta ?? ""} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo
          nome="saldoInicial"
          rotulo="Saldo inicial (R$)"
          required
          inputMode="decimal"
          defaultValue={conta ? centavosParaCampo(conta.saldoInicial) : "0,00"}
          dica="Saldo no início do controle. Pode ser negativo."
        />
        <Campo
          nome="dataSaldoInicial"
          rotulo="Data do saldo inicial"
          type="date"
          required
          defaultValue={conta?.data_saldo_inicial ?? dataPadrao}
          dica="Não se lança antes desta data."
        />
      </div>
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={conta?.situacao ?? "ativa"} />
    </Formulario>
  );
}
