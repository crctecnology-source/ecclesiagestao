import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { criarLink } from "@/features/secretaria/actions";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { listarUnidades } from "@/features/organizacao/consultas";
import { deslocarDias, hoje } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Novo link público" };

export default async function NovoLinkPage() {
  const { organizacao } = await exigirPermissao("secretaria", 2);
  const [unidades, editaveis] = await Promise.all([listarUnidades(organizacao.id), unidadesComNivel(organizacao.id, "secretaria", 2)]);
  const permitidas = unidades.filter((u) => editaveis.has(u.id) && u.situacao === "ativa");
  if (permitidas.length === 0) notFound();
  const dataHoje = hoje();
  return (
    <>
      <CabecalhoPagina titulo="Novo link público" descricao="Quem tiver o link poderá enviar um pedido de cadastro para a unidade escolhida." />
      <Cartao className="max-w-xl">
        <Formulario acao={criarLink} rotuloBotao="Criar link">
          <Campo nome="titulo" rotulo="Título" required maxLength={120} defaultValue="Cadastro de novos membros" dica="Aparece no topo do formulário." />
          <Selecao
            nome="unidadeId"
            rotulo="Unidade"
            required
            vazio="Selecione"
            opcoes={permitidas.map((u) => ({ valor: u.id, rotulo: u.nome }))}
            defaultValue={permitidas.length === 1 ? permitidas[0].id : ""}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo
              nome="validoAte"
              rotulo="Vale até"
              type="date"
              required
              min={deslocarDias(dataHoje, 1)}
              max={deslocarDias(dataHoje, 365)}
              defaultValue={deslocarDias(dataHoje, 30)}
              dica="No máximo 1 ano."
            />
            <Campo nome="limiteEnvios" rotulo="Limite de envios" inputMode="numeric" dica="Opcional. Em branco = sem limite." />
          </div>
        </Formulario>
      </Cartao>
    </>
  );
}
