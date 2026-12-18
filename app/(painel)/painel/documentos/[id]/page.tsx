import type { Metadata } from "next";
import { Aviso, Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao, Dados, LinkTexto, Selo } from "@/components/ui/pagina";
import { nomesDeUsuarios } from "@/features/batismo/consultas";
import { arquivarDocumento, editarDocumento, enviarArquivos, confirmarArquivos, reativarDocumento, registrarVersao, removerArquivo } from "@/features/documentos/actions";
import { type Arquivo, alcanceDocumentos, editaDocumento, lerDocumento, listarArquivos, listarTipos, listarVersoes } from "@/features/documentos/consultas";
import { ARQUIVOS_POR_ENVIO, OPCOES_VALIDADE, textoValidade } from "@/features/documentos/schemas";
import { lerPessoaJuridica, lerUnidade } from "@/features/organizacao/consultas";
import { formatarCnpj } from "@/lib/cnpj";
import { formatarData, hoje as hojeEmBrasilia } from "@/lib/datas";
import { exigirPermissao } from "@/lib/sessao";
import { Vencimento, formatoMomento, tamanho } from "../comum";

export const metadata: Metadata = { title: "Documento" };

const ACEITOS = "application/pdf,image/jpeg,image/png";
const DICA_ARQUIVOS = `PDF, JPG ou PNG, até 10 MB cada; até ${ARQUIVOS_POR_ENVIO} arquivos e 20 MB por envio.`;

function ListaDeArquivos({ arquivos, removivel, documentoId }: { arquivos: Arquivo[]; removivel: boolean; documentoId: string }) {
  if (arquivos.length === 0) return <p className="text-sm text-ink-muted">Nenhum arquivo.</p>;
  return (
    <ul className="divide-y divide-line text-sm">
      {arquivos.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="min-w-0">
            {/* Rota que gera um link temporário do Storage (não é navegação do app). */}
            <a href={`/painel/documentos/arquivos/${a.id}`} target="_blank" rel="noopener" className="font-medium break-all text-brand-700 hover:underline">
              {a.nome_arquivo}
            </a>
            <span className="ml-2 text-xs text-ink-muted">{tamanho(a.tamanho)}</span>
          </span>
          {removivel && <Formulario acao={removerArquivo.bind(null, a.id, documentoId)} rotuloBotao="Remover" variante="perigo" className="flex items-center gap-2" />}
        </li>
      ))}
    </ul>
  );
}

export default async function DocumentoPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ organizacao }, { id }] = await Promise.all([exigirPermissao("documentos", 1), params]);
  const documento = await lerDocumento(organizacao.id, id);
  const [versoes, arquivos, tipos, alcance, dono] = await Promise.all([
    listarVersoes(id),
    listarArquivos(id),
    listarTipos(organizacao.id),
    alcanceDocumentos(organizacao.id, 2),
    documento.unidade_id
      ? lerUnidade(organizacao.id, documento.unidade_id).then((u) => `Unidade ${u.nome}`)
      : lerPessoaJuridica(organizacao.id, documento.pessoa_juridica_id!).then((p) => `CNPJ ${p.razao_social} (${formatarCnpj(p.cnpj)})`),
  ]);
  const nomes = await nomesDeUsuarios([documento.criado_por, ...versoes.map((v) => v.criado_por)]);
  const hoje = hojeEmBrasilia();
  const tipo = tipos.find((t) => t.id === documento.tipo_id);
  const vigente = versoes.find((v) => v.situacao === "vigente");
  const anteriores = versoes.filter((v) => v.situacao !== "vigente");
  const ativo = documento.situacao === "ativo";
  const edita = editaDocumento(documento, alcance);
  const arquivosDa = (versaoId: string) => arquivos.filter((a) => a.versao_id === versaoId);
  const tiposDoForm = tipos.filter((t) => t.situacao === "ativo" || t.id === documento.tipo_id);
  const autor = (id: string | null) => (id ? nomes.get(id) ?? "usuário" : "—");

  return (
    <>
      <CabecalhoPagina titulo={documento.titulo} descricao={`${tipo?.nome ?? "Documento"} · ${dono}`} />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {!ativo && (
            <Aviso tipo="alerta">
              Documento arquivado. Motivo: {documento.motivo_arquivamento}. Ele não conta nos vencimentos e não recebe novas versões.
            </Aviso>
          )}
          {ativo && !vigente && <Aviso tipo="alerta">Nenhuma versão registrada ainda. Registre a versão atual com os arquivos e a validade.</Aviso>}

          <Cartao titulo="Situação atual">
            <Dados
              linhas={[
                ["Tipo", tipo?.nome ?? "—"],
                ["Pertence a", dono],
                ["Versão vigente", vigente ? `${vigente.numero}` : "Nenhuma"],
                ["Emissão", vigente ? formatarData(vigente.emitido_em) : "—"],
                ["Validade", vigente ? textoValidade(vigente.validade_quantidade, vigente.validade_unidade) : "—"],
                ["Vencimento", <Vencimento key="v" documento={documento} hoje={hoje} />],
                ["Número", vigente?.numero_documento ?? "—"],
                ["Observações", documento.observacoes ?? "—"],
                ["Cadastrado", `${formatoMomento.format(new Date(documento.criado_em))} por ${autor(documento.criado_por)}`],
              ]}
            />
          </Cartao>

          {vigente && (
            <Cartao titulo={`Arquivos da versão ${vigente.numero}`}>
              <ListaDeArquivos arquivos={arquivosDa(vigente.id)} removivel={edita && ativo} documentoId={documento.id} />
              {edita && ativo && (
                <div className="mt-4 border-t border-line pt-4">
                  <Formulario
                    key={vigente.id}
                    acao={enviarArquivos.bind(null, documento.id, vigente.id)}
                    envioDireto={{ campo: "arquivos", confirmar: confirmarArquivos.bind(null, documento.id) }}
                    rotuloBotao="Anexar arquivos"
                    variante="secundario"
                  >
                    <Campo nome="arquivos" rotulo="Arquivos" type="file" multiple accept={ACEITOS} dica={DICA_ARQUIVOS} />
                  </Formulario>
                </div>
              )}
            </Cartao>
          )}

          <Cartao titulo="Versões anteriores">
            {anteriores.length === 0 ? (
              <p className="text-sm text-ink-muted">Nenhuma renovação registrada.</p>
            ) : (
              <ul className="space-y-4">
                {anteriores.map((v) => (
                  <li key={v.id} className="rounded-lg border border-line p-3">
                    <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                      Versão {v.numero} <Selo>Substituída</Selo>
                    </p>
                    <Dados
                      linhas={[
                        ["Emissão", formatarData(v.emitido_em)],
                        ["Vencimento", v.vence_em ? formatarData(v.vence_em) : "Sem validade"],
                        ["Número", v.numero_documento ?? "—"],
                        ["Registrada", `${formatoMomento.format(new Date(v.criado_em))} por ${autor(v.criado_por)}`],
                      ]}
                    />
                    <div className="mt-2">
                      <ListaDeArquivos arquivos={arquivosDa(v.id)} removivel={false} documentoId={documento.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </div>

        {edita && (
          <div className="space-y-4">
            {ativo ? (
              <>
                <Cartao titulo={vigente ? "Registrar renovação" : "Registrar versão atual"}>
                  <p className="mb-3 text-sm text-ink-muted">
                    {vigente
                      ? `A versão ${vigente.numero} passa a ser substituída e fica no histórico. Os vencimentos passam a seguir a nova.`
                      : "Informe a emissão e a validade do documento atual e anexe os arquivos."}
                  </p>
                  <Formulario
                    acao={registrarVersao.bind(null, documento.id)}
                    envioDireto={{ campo: "arquivos", confirmar: confirmarArquivos.bind(null, documento.id) }}
                    rotuloBotao={vigente ? "Registrar renovação" : "Registrar versão"}
                  >
                    <Campo nome="emitidoEm" rotulo="Data de emissão" type="date" required max={hoje} />
                    <div className="grid grid-cols-2 gap-3">
                      <Campo
                        nome="validadeQuantidade"
                        rotulo="Validade"
                        type="number"
                        min={1}
                        max={3650}
                        defaultValue={tipo?.validade_quantidade ?? undefined}
                      />
                      <Selecao nome="validadeUnidade" rotulo="Unidade da validade" opcoes={OPCOES_VALIDADE} defaultValue={tipo?.validade_unidade ?? ""} />
                    </div>
                    <p className="text-xs text-ink-muted">
                      Padrão do tipo: {tipo ? textoValidade(tipo.validade_quantidade, tipo.validade_unidade).toLowerCase() : "—"}. O vencimento é calculado a
                      partir da emissão.
                    </p>
                    <Campo nome="numeroDocumento" rotulo="Número do documento" maxLength={80} />
                    <Campo nome="observacoes" rotulo="Observações da versão" maxLength={1000} />
                    <Campo nome="arquivos" rotulo="Arquivos" type="file" multiple required accept={ACEITOS} dica={DICA_ARQUIVOS} />
                  </Formulario>
                </Cartao>

                <Cartao titulo="Dados do documento">
                  <Formulario acao={editarDocumento.bind(null, documento.id)} rotuloBotao="Salvar dados" variante="secundario">
                    <Selecao nome="tipoId" rotulo="Tipo" required opcoes={tiposDoForm.map((t) => ({ valor: t.id, rotulo: t.nome }))} defaultValue={documento.tipo_id} />
                    <Campo nome="titulo" rotulo="Título" required maxLength={160} defaultValue={documento.titulo} />
                    <Campo nome="observacoes" rotulo="Observações" maxLength={1000} defaultValue={documento.observacoes ?? undefined} />
                  </Formulario>
                  <p className="mt-3 text-xs text-ink-muted">A unidade ou o CNPJ não muda. Se foi escolhido errado, arquive e cadastre outro documento.</p>
                </Cartao>

                <Cartao titulo="Arquivar">
                  <p className="mb-3 text-sm text-ink-muted">
                    Para documentos que deixaram de ser necessários (ex.: imóvel devolvido). Nada é apagado e é possível reativar.
                  </p>
                  <Formulario acao={arquivarDocumento.bind(null, documento.id)} rotuloBotao="Arquivar documento" variante="perigo">
                    <Campo nome="motivo" rotulo="Motivo" required maxLength={500} />
                  </Formulario>
                </Cartao>
              </>
            ) : (
              <Cartao titulo="Reativar">
                <Formulario acao={reativarDocumento.bind(null, documento.id)} rotuloBotao="Reativar documento" variante="secundario" />
              </Cartao>
            )}
          </div>
        )}
      </div>
      <p className="mt-6 text-sm">
        <LinkTexto href="/painel/documentos">Voltar aos documentos</LinkTexto>
      </p>
    </>
  );
}
