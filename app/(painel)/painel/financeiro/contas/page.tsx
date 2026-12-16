import type { Metadata } from "next";
import { CabecalhoPagina, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { cnpjsComNivel, listarContas, saldosDasContas } from "@/features/financeiro/consultas";
import { listarPessoasJuridicas } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { formatarData, hoje } from "@/lib/datas";
import { formatarCentavos } from "@/lib/dinheiro";
import { TIPOS_CONTA, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { SubmenuFinanceiro, Valor } from "../submenu";

export const metadata: Metadata = { title: "Contas financeiras" };

export default async function ContasPage() {
  const { organizacao } = await exigirPermissao("financeiro", 1);
  const dataHoje = hoje();
  const [contas, cnpjs, administrados, saldos] = await Promise.all([
    listarContas(organizacao.id),
    listarPessoasJuridicas(organizacao.id),
    cnpjsComNivel(organizacao.id, 3),
    saldosDasContas(organizacao.id, dataHoje),
  ]);
  const cnpj = new Map(cnpjs.map((c) => [c.id, formatarCnpj(c.cnpj)]));
  const limitado = !organizacao.adminOrganizacao;

  return (
    <>
      <CabecalhoPagina
        titulo="Financeiro"
        descricao="Caixas e contas bancárias de cada CNPJ, com o saldo até hoje."
        acao={administrados.size > 0 ? { href: "/painel/financeiro/contas/nova", rotulo: "Nova conta" } : undefined}
      />
      <SubmenuFinanceiro atual="contas" />
      <Tabela
        linhas={contas}
        chave={(c) => c.id}
        vazio="Nenhuma conta cadastrada para os CNPJs que você acessa."
        colunas={[
          {
            titulo: "Conta",
            valor: (c) => (administrados.has(c.pessoa_juridica_id) ? <LinkTexto href={`/painel/financeiro/contas/${c.id}`}>{c.nome}</LinkTexto> : c.nome),
          },
          { titulo: "Tipo", valor: (c) => rotuloDe(TIPOS_CONTA, c.tipo) },
          { titulo: "CNPJ", valor: (c) => cnpj.get(c.pessoa_juridica_id) ?? "—" },
          { titulo: "Saldo inicial", valor: (c) => `${formatarCentavos(c.saldoInicial)} em ${formatarData(c.data_saldo_inicial)}` },
          {
            titulo: "Saldo até hoje",
            className: "md:text-right",
            valor: (c) => {
              const saldo = saldos.get(c.id) ?? c.saldoInicial;
              return (
                <Valor tipo="saldo" centavos={saldo}>
                  {formatarCentavos(saldo)}
                </Valor>
              );
            },
          },
          { titulo: "Situação", valor: (c) => <SeloSituacao situacao={c.situacao} /> },
        ]}
      />
      {limitado && (
        <p className="mt-3 text-xs text-ink-muted">
          O saldo considera só os lançamentos das unidades que você acessa. O saldo completo do CNPJ aparece para quem acessa todas as unidades dele.
        </p>
      )}
    </>
  );
}
