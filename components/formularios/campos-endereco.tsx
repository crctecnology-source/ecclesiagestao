import { Campo, Selecao } from "@/components/ui/formulario";
import { UFS } from "@/features/organizacao/schemas";

type Endereco = {
  cep?: string | null;
  logradouro?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  uf?: string | null;
};

/** Campos de endereço (todos opcionais), usados em CNPJs e unidades. */
export function CamposEndereco({ valores = {} }: { valores?: Endereco }) {
  return (
    <fieldset className="space-y-4">
      <legend className="mb-1 text-sm font-semibold text-ink">Endereço</legend>
      <div className="grid gap-4 sm:grid-cols-3">
        <Campo nome="cep" rotulo="CEP" inputMode="numeric" maxLength={9} defaultValue={valores.cep ?? ""} />
        <div className="sm:col-span-2">
          <Campo nome="logradouro" rotulo="Logradouro" defaultValue={valores.logradouro ?? ""} />
        </div>
        <Campo nome="numero" rotulo="Número" defaultValue={valores.numero ?? ""} />
        <div className="sm:col-span-2">
          <Campo nome="complemento" rotulo="Complemento" defaultValue={valores.complemento ?? ""} />
        </div>
        <Campo nome="bairro" rotulo="Bairro" defaultValue={valores.bairro ?? ""} />
        <Campo nome="cidade" rotulo="Cidade" defaultValue={valores.cidade ?? ""} />
        <Selecao nome="uf" rotulo="UF" vazio="—" opcoes={UFS.map((uf) => ({ valor: uf, rotulo: uf }))} defaultValue={valores.uf ?? ""} />
      </div>
    </fieldset>
  );
}

export const OPCOES_SITUACAO = [
  { valor: "ativa", rotulo: "Ativa" },
  { valor: "inativa", rotulo: "Inativa" },
] as const;
