import type { Metadata } from "next";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, Selo, Tabela } from "@/components/ui/pagina";
import { fecharMes, reabrirMes } from "@/features/financeiro/actions";
import { cnpjsComNivel, listarFechamentos } from "@/features/financeiro/consultas";
import { listarPessoasJuridicas } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { deslocarMes, formatarMes, hoje } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuFinanceiro } from "../submenu";

export const metadata: Metadata = { title: "Fechamentos mensais" };

const formatoMomento = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

export default async function FechamentosPage() {
  const { organizacao } = await exigirPermissao("financeiro", 1);
  const [fechamentos, cnpjs, administrados] = await Promise.all([
    listarFechamentos(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    cnpjsComNivel(organizacao.id, 3),
  ]);
  const nomeCnpj = new Map(cnpjs.map((c) => [c.id, `${formatarCnpj(c.cnpj)} — ${c.razao_social}`]));
  const podeFechar = cnpjs.filter((c) => administrados.has(c.id));

  return (
    <>
      <CabecalhoPagina titulo="Financeiro" descricao="Mês fechado não aceita inclusão, alteração nem cancelamento de lançamentos do CNPJ." />
      <SubmenuFinanceiro atual="fechamentos" />

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Tabela
          linhas={fechamentos}
          chave={(f) => f.id}
          vazio="Nenhum mês fechado ainda."
          colunas={[
            { titulo: "Mês", valor: (f) => <span className="capitalize">{formatarMes(f.competencia)}</span> },
            { titulo: "CNPJ", valor: (f) => nomeCnpj.get(f.pessoa_juridica_id) ?? "—" },
            { titulo: "Fechado em", valor: (f) => formatoMomento.format(new Date(f.criado_em)) },
            {
              titulo: "Situação",
              valor: (f) =>
                f.situacao === "fechado" ? (
                  <Selo cor="azul">Fechado</Selo>
                ) : (
                  <span>
                    <Selo cor="alerta">Reaberto</Selo>
                    <span className="mt-1 block text-xs text-ink-muted">
                      {f.reaberto_em ? `${formatoMomento.format(new Date(f.reaberto_em))}: ` : ""}
                      {f.motivo_reabertura}
                    </span>
                  </span>
                ),
            },
            ...(organizacao.adminOrganizacao
              ? [
                  {
                    titulo: "Reabrir",
                    valor: (f: (typeof fechamentos)[number]) =>
                      f.situacao === "fechado" ? (
                        <details>
                          <summary className="cursor-pointer text-sm font-medium text-brand-700">Reabrir…</summary>
                          <div className="mt-2 w-64">
                            <Formulario acao={reabrirMes.bind(null, f.id)} rotuloBotao="Reabrir mês" variante="perigo">
                              <Campo nome="motivo" rotulo="Motivo" required maxLength={500} />
                            </Formulario>
                          </div>
                        </details>
                      ) : (
                        "—"
                      ),
                  },
                ]
              : []),
          ]}
        />

        {podeFechar.length > 0 && (
          <Cartao titulo="Fechar um mês">
            <p className="mb-3 text-sm text-ink-muted">
              Confira os lançamentos e comprovantes antes. Só o administrador da organização pode reabrir, informando o motivo.
            </p>
            <Formulario acao={fecharMes} rotuloBotao="Fechar mês">
              <Selecao
                nome="pessoaJuridicaId"
                rotulo="CNPJ"
                required
                vazio="Selecione"
                opcoes={podeFechar.map((c) => ({ valor: c.id, rotulo: nomeCnpj.get(c.id) ?? c.cnpj }))}
                defaultValue={podeFechar.length === 1 ? podeFechar[0].id : ""}
              />
              <Campo nome="competencia" rotulo="Mês" type="month" required defaultValue={deslocarMes(hoje().slice(0, 7), -1)} />
            </Formulario>
          </Cartao>
        )}
      </div>
    </>
  );
}
