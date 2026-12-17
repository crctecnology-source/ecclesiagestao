import type { Metadata } from "next";
import { Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, LinkTexto } from "@/components/ui/pagina";
import { lerMembro, listarFamiliares } from "@/features/membros/consultas";
import { unidadesComNivel } from "@/features/secretaria/consultas";
import { registrarSaidaExterna, solicitarTransferencia } from "@/features/transferencias/actions";
import { transferenciasDoMembro, unidadesDaOrganizacao } from "@/features/transferencias/consultas";
import { hoje as hojeEmBrasilia } from "@/lib/datas";
import { PARENTESCOS, rotuloDe } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/sessao";
import { nomeDaUnidade } from "../comum";

export const metadata: Metadata = { title: "Transferir membro" };

export default async function NovaTransferenciaPage({ searchParams }: { searchParams: Promise<{ membro?: string }> }) {
  const [{ organizacao }, { membro: membroId }] = await Promise.all([exigirPermissao("transferencias", 2), searchParams]);
  if (!membroId || !/^[0-9a-f-]{36}$/.test(membroId)) {
    return (
      <>
        <CabecalhoPagina titulo="Transferir membro" />
        <p className="text-sm text-ink-muted">
          Abra a ficha do membro em <LinkTexto href="/painel/membros">Membros</LinkTexto> e use &quot;Transferir membro&quot;.
        </p>
      </>
    );
  }
  const membro = await lerMembro(organizacao.id, membroId);
  const [unidades, editaveis, historico, familiares] = await Promise.all([
    unidadesDaOrganizacao(organizacao.id),
    unidadesComNivel(organizacao.id, "transferencias", 2),
    transferenciasDoMembro(membro.id),
    listarFamiliares(membro.id).catch(() => []),
  ]);
  const mapa = new Map(unidades.map((u) => [u.id, u]));
  const pendente = historico.find((t) => t.situacao === "pendente");
  const pode = editaveis.has(membro.unidade_id);
  const destinos = unidades.filter((u) => u.id !== membro.unidade_id).map((u) => ({ valor: u.id, rotulo: `${u.igreja} — ${u.nome}` }));

  return (
    <>
      <CabecalhoPagina titulo={`Transferir ${membro.nome}`} descricao={`Unidade atual: ${nomeDaUnidade(mapa, membro.unidade_id)}`} />
      {!pode ? (
        <p className="text-sm text-ink-muted">Só quem edita transferências na unidade do membro pode transferi-lo.</p>
      ) : membro.situacao === "transferido" ? (
        <p className="text-sm text-ink-muted">Este membro já foi transferido para outra igreja.</p>
      ) : pendente ? (
        <p className="text-sm text-ink-muted">
          Já existe um pedido pendente para este membro: <LinkTexto href={`/painel/transferencias/${pendente.id}`}>ver pedido</LinkTexto>.
        </p>
      ) : (
        <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
          {familiares.length > 0 && (
            <div className="lg:col-span-2">
              <Cartao titulo="Família registrada na ficha">
                <p className="mb-2 text-sm text-ink-muted">A transferência é de uma pessoa por vez. Se algum familiar também for membro, peça a transferência dele pela ficha dele.</p>
                <ul className="text-sm">
                  {familiares.map((f) => (
                    <li key={f.id}>
                      {f.nome} <span className="text-ink-muted">({rotuloDe(PARENTESCOS, f.parentesco)})</span>
                    </li>
                  ))}
                </ul>
              </Cartao>
            </div>
          )}
          <Cartao titulo="Para outra unidade da organização">
            <p className="mb-3 text-sm text-ink-muted">
              O pedido vai para quem edita transferências na unidade de destino, que aceita ou recusa. Só ao aceitar o membro muda de unidade, e as
              funções em exercício são encerradas.
            </p>
            {membro.situacao !== "ativo" ? (
              <p className="text-sm text-ink-muted">Só membros ativos podem ser transferidos entre unidades. Reative o membro antes.</p>
            ) : (
              <Formulario acao={solicitarTransferencia.bind(null, membro.id)} rotuloBotao="Pedir transferência">
                <Selecao nome="unidadeDestinoId" rotulo="Unidade de destino" required vazio="Escolha a unidade" opcoes={destinos} />
                <Campo nome="observacao" rotulo="Observação para o destino" maxLength={500} placeholder="Ex.: mudou de bairro e vai congregar lá" />
              </Formulario>
            )}
          </Cartao>
          <Cartao titulo="Para outra igreja (fora do sistema)">
            <p className="mb-3 text-sm text-ink-muted">
              Registra a saída: o membro passa a &quot;transferido&quot;, as funções são encerradas e o cadastro fica no histórico. Depois você pode
              imprimir a carta de transferência.
            </p>
            <Formulario acao={registrarSaidaExterna.bind(null, membro.id)} rotuloBotao="Registrar saída" variante="perigo">
              <Campo nome="destino" rotulo="Igreja de destino" required maxLength={200} />
              <Campo nome="cidade" rotulo="Cidade" maxLength={100} placeholder="Ex.: Campinas/SP" />
              <Campo nome="data" rotulo="Data da transferência" type="date" required defaultValue={hojeEmBrasilia()} max={hojeEmBrasilia()} />
              {/* Nome próprio: a página tem dois formulários e o id do campo vem do nome. */}
              <Campo nome="observacaoSaida" rotulo="Observação" maxLength={500} />
            </Formulario>
          </Cartao>
        </div>
      )}
      <p className="mt-6 text-sm">
        <LinkTexto href={`/painel/membros/${membro.id}`}>Voltar à ficha</LinkTexto>
      </p>
    </>
  );
}
