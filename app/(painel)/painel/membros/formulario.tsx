import { CamposEndereco } from "@/components/formularios/campos-endereco";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { salvarMembro } from "@/features/membros/actions";
import type { DadosPessoais, Membro } from "@/features/membros/consultas";
import type { Unidade } from "@/features/organizacao/consultas";
import { formatarCpf } from "@/lib/cpf";
import { ESTADOS_CIVIS, SEXOS } from "@/lib/permissoes";

/** Cadastro do membro: dados básicos e pessoais (gravados juntos, numa só transação). */
export function FormularioMembro({
  membro,
  dados,
  unidades,
}: {
  membro?: Membro;
  dados?: DadosPessoais | null;
  /** Unidades em que o usuário pode cadastrar/editar membros. */
  unidades: Unidade[];
}) {
  return (
    <Formulario acao={salvarMembro.bind(null, membro?.id ?? null)} rotuloBotao="Salvar" className="space-y-6">
      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-semibold text-ink">Dados básicos</legend>
        <Campo nome="nome" rotulo="Nome completo" required maxLength={160} defaultValue={membro?.nome} autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Selecao
            nome="unidadeId"
            rotulo="Unidade"
            required
            vazio="Selecione"
            opcoes={unidades.map((u) => ({ valor: u.id, rotulo: u.nome }))}
            defaultValue={membro?.unidade_id ?? (unidades.length === 1 ? unidades[0].id : "")}
            dica={membro ? "Só unidades da mesma igreja. Para outra igreja, use a transferência." : undefined}
          />
          <Campo nome="membroDesde" rotulo="Membro desde" type="date" defaultValue={membro?.membro_desde ?? ""} />
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-semibold text-ink">Dados pessoais</legend>
        <p className="text-xs text-ink-muted">Visíveis só para quem edita membros desta unidade. Preencha apenas o que a igreja precisa.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo nome="dataNascimento" rotulo="Data de nascimento" type="date" defaultValue={dados?.data_nascimento ?? ""} />
          <Selecao nome="sexo" rotulo="Sexo" vazio="Não informado" opcoes={SEXOS} defaultValue={dados?.sexo ?? ""} />
          <Selecao nome="estadoCivil" rotulo="Estado civil" vazio="Não informado" opcoes={ESTADOS_CIVIS} defaultValue={dados?.estado_civil ?? ""} />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo
            nome="cpf"
            rotulo="CPF"
            inputMode="numeric"
            maxLength={14}
            defaultValue={dados?.cpf ? formatarCpf(dados.cpf) : ""}
            dica="Opcional. Ex.: para recibos de doação."
          />
          <Campo nome="telefone" rotulo="Telefone" inputMode="tel" defaultValue={dados?.telefone ?? ""} />
          <Campo nome="email" rotulo="E-mail" type="email" defaultValue={dados?.email ?? ""} />
        </div>
      </fieldset>

      <CamposEndereco valores={dados ?? undefined} />

      <fieldset className="space-y-4">
        <legend className="mb-1 text-sm font-semibold text-ink">Vida na igreja</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo nome="dataBatismo" rotulo="Data do batismo" type="date" defaultValue={dados?.data_batismo ?? ""} />
          <Campo nome="igrejaAnterior" rotulo="Igreja anterior" maxLength={160} defaultValue={dados?.igreja_anterior ?? ""} />
        </div>
        <Campo nome="observacoes" rotulo="Observações" maxLength={1000} defaultValue={dados?.observacoes ?? ""} />
      </fieldset>
    </Formulario>
  );
}
