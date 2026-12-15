import { CamposEndereco, OPCOES_SITUACAO } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarUnidade } from "@/features/organizacao/actions";
import type { Igreja, PessoaJuridica, Unidade } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { TIPOS_UNIDADE } from "@/lib/permissoes";

export function FormularioUnidade({
  unidade,
  igrejas,
  unidades,
  cnpjs,
}: {
  unidade?: Unidade;
  /** Igrejas em que o usuário pode criar unidades. */
  igrejas: Igreja[];
  unidades: Unidade[];
  cnpjs: PessoaJuridica[];
}) {
  const nomeIgreja = new Map(igrejas.map((i) => [i.id, i.nome]));
  const superiores = unidades
    .filter((u) => u.id !== unidade?.id && (!unidade || u.igreja_id === unidade.igreja_id))
    .map((u) => ({ valor: u.id, rotulo: unidade ? u.nome : `${nomeIgreja.get(u.igreja_id) ?? "Igreja"} › ${u.nome}` }));

  return (
    <Formulario acao={salvarUnidade.bind(null, unidade?.id ?? null)} rotuloBotao="Salvar">
      {unidade ? (
        <p className="text-sm">
          <span className="text-ink-muted">Igreja: </span>
          <span className="font-semibold">{nomeIgreja.get(unidade.igreja_id) ?? "—"}</span>
        </p>
      ) : (
        <Selecao
          nome="igrejaId"
          rotulo="Igreja"
          required
          vazio="Selecione"
          opcoes={igrejas.filter((i) => i.situacao === "ativa").map((i) => ({ valor: i.id, rotulo: i.nome }))}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="nome" rotulo="Nome da unidade" required defaultValue={unidade?.nome} />
        <Selecao nome="tipo" rotulo="Tipo" required opcoes={TIPOS_UNIDADE} defaultValue={unidade?.tipo ?? "filial"} />
      </div>
      <Selecao
        nome="unidadeSuperiorId"
        rotulo="Ligada a (unidade superior)"
        vazio="Nenhuma"
        opcoes={superiores}
        defaultValue={unidade?.unidade_superior_id ?? ""}
        dica="Ex.: a congregação ligada a uma filial. Precisa ser da mesma igreja. A sede não fica abaixo de outra unidade."
      />
      <Selecao
        nome="pessoaJuridicaId"
        rotulo="CNPJ responsável"
        vazio="Nenhum"
        opcoes={cnpjs
          .filter((c) => c.situacao === "ativa" || c.id === unidade?.pessoa_juridica_id)
          .map((c) => ({ valor: c.id, rotulo: `${formatarCnpj(c.cnpj)} — ${c.razao_social}` }))}
        defaultValue={unidade?.pessoa_juridica_id ?? ""}
        dica="O CNPJ cujo livro caixa registra o movimento desta unidade."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo nome="email" rotulo="E-mail" type="email" defaultValue={unidade?.email ?? ""} />
        <Campo nome="telefone" rotulo="Telefone" inputMode="tel" defaultValue={unidade?.telefone ?? ""} />
      </div>
      <CamposEndereco valores={unidade} />
      <Selecao nome="situacao" rotulo="Situação" opcoes={OPCOES_SITUACAO} defaultValue={unidade?.situacao ?? "ativa"} />
    </Formulario>
  );
}
