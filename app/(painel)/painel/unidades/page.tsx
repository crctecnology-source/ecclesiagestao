import type { Metadata } from "next";
import { CabecalhoPagina, LinkTexto, SeloSituacao, Tabela } from "@/components/ui/pagina";
import { igrejasAdministradas, listarIgrejas, listarUnidades, unidadesEditaveis } from "@/features/organizacao/consultas";
import { TIPOS_UNIDADE, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Unidades" };

export default async function UnidadesPage() {
  const { organizacao } = await exigirPermissao("organizacional", 1);
  const [unidades, igrejas, editaveis, administradas] = await Promise.all([
    listarUnidades(organizacao.id),
    listarIgrejas(organizacao.id),
    unidadesEditaveis(organizacao.id),
    igrejasAdministradas(organizacao.id, organizacao.adminOrganizacao),
  ]);
  const nomeIgreja = new Map(igrejas.map((i) => [i.id, i.nome]));
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]));
  const ordenadas = [...unidades].sort(
    (a, b) =>
      (nomeIgreja.get(a.igreja_id) ?? "").localeCompare(nomeIgreja.get(b.igreja_id) ?? "", "pt-BR") ||
      Number(b.tipo === "sede") - Number(a.tipo === "sede") ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );

  return (
    <>
      <CabecalhoPagina
        titulo="Unidades"
        descricao="Sedes, filiais, congregações e pontos de pregação. O acesso dos usuários é definido por unidade."
        acao={administradas.length > 0 ? { href: "/painel/unidades/nova", rotulo: "Nova unidade" } : undefined}
      />
      <Tabela
        linhas={ordenadas}
        chave={(u) => u.id}
        vazio="Nenhuma unidade visível para você."
        colunas={[
          { titulo: "Unidade", valor: (u) => (editaveis.has(u.id) ? <LinkTexto href={`/painel/unidades/${u.id}`}>{u.nome}</LinkTexto> : u.nome) },
          { titulo: "Tipo", valor: (u) => rotuloDe(TIPOS_UNIDADE, u.tipo) },
          { titulo: "Igreja", valor: (u) => nomeIgreja.get(u.igreja_id) ?? "—" },
          { titulo: "Ligada a", valor: (u) => (u.unidade_superior_id ? nomeUnidade.get(u.unidade_superior_id) ?? "—" : "—") },
          { titulo: "Situação", valor: (u) => <SeloSituacao situacao={u.situacao} /> },
        ]}
      />
    </>
  );
}
