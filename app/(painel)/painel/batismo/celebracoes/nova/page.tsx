import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { criarCelebracao } from "@/features/batismo/actions";
import { listarUnidades } from "@/features/organizacao/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { deslocarDias, hoje } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";

export const metadata: Metadata = { title: "Nova celebração de batismo" };

export default async function NovaCelebracaoPage() {
  const { organizacao } = await exigirPermissao("batismo", 2);
  const [unidades, editaveis] = await Promise.all([listarUnidades(organizacao.id), unidadesComNivel(organizacao.id, "batismo", 2)]);
  const permitidas = unidades.filter((u) => editaveis.has(u.id) && u.situacao === "ativa");
  if (permitidas.length === 0) notFound();
  const dataHoje = hoje();
  return (
    <>
      <CabecalhoPagina titulo="Nova celebração de batismo" descricao="Depois de criar, agende nela os candidatos aprovados." />
      <Cartao className="max-w-xl">
        <Formulario acao={criarCelebracao} rotuloBotao="Criar celebração">
          <Selecao
            nome="unidadeId"
            rotulo="Unidade"
            required
            vazio="Selecione"
            opcoes={permitidas.map((u) => ({ valor: u.id, rotulo: u.nome }))}
            defaultValue={permitidas.length === 1 ? permitidas[0].id : ""}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo nome="data" rotulo="Data" type="date" required max={deslocarDias(dataHoje, 730)} defaultValue={deslocarDias(dataHoje, 30)} />
            <Campo nome="horario" rotulo="Horário" type="time" dica="Opcional." />
          </div>
          <Campo nome="local" rotulo="Local" maxLength={200} dica="Opcional. Ex.: templo, rio, sítio." />
          <Campo nome="observacoes" rotulo="Observações" maxLength={1000} dica="Opcional." />
        </Formulario>
      </Cartao>
    </>
  );
}
