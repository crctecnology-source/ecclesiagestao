"use client";

import {
  createContext,
  useActionState,
  useContext,
  useId,
  useMemo,
  useState,
} from "react";
import { ESTADO_INICIAL, type EstadoFormulario } from "@/lib/formularios";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { classesDeBotao, type VarianteBotao } from "./botao";

/**
 * Formulário ligado a uma Server Action. Mostra a mensagem geral, os erros por
 * campo e preserva o que foi digitado quando há erro. A validação que vale é a
 * do servidor; aqui só exibimos o resultado.
 */
type Acao = (
  anterior: EstadoFormulario,
  formData: FormData,
) => Promise<EstadoFormulario>;

/** Confirma os arquivos enviados: ids que chegaram ao Storage e ids que falharam. */
type Confirmar = (enviados: string[], falharam: string[]) => Promise<EstadoFormulario>;

/**
 * Envio direto ao Storage: os arquivos do campo não vão para a Server Action
 * (só nome, tipo e tamanho, no campo "<campo>Descricao"). A ação registra e
 * devolve links de envio; o navegador envia cada arquivo e chama a confirmação.
 */
function comEnvioDireto(acao: Acao, campo: string, confirmar: Confirmar): Acao {
  return async (anterior, formData) => {
    const arquivos = formData.getAll(campo).filter((a): a is File => a instanceof File && a.size > 0);
    formData.delete(campo);
    formData.set(`${campo}Descricao`, JSON.stringify(arquivos.map((a) => ({ nome: a.name, tipo: a.type, tamanho: a.size }))));
    const preparado = await acao(anterior, formData);
    const plano = preparado.envioDireto;
    if (!plano?.envios.length) return preparado;

    const supabase = createSupabaseBrowserClient();
    const enviados: string[] = [];
    const falharam: string[] = [];
    for (const envio of plano.envios) {
      const arquivo = arquivos[envio.indice];
      const { error } = arquivo
        ? await supabase.storage.from(plano.bucket).uploadToSignedUrl(envio.caminho, envio.token, arquivo, { contentType: arquivo.type })
        : { error: new Error("arquivo ausente") };
      (error ? falharam : enviados).push(envio.id);
    }
    const final = await confirmar(enviados, falharam);
    return { ...final, mensagem: [preparado.mensagem, final.mensagem].filter(Boolean).join(" ") };
  };
}

const ContextoFormulario = createContext<EstadoFormulario>(ESTADO_INICIAL);
/** Prefixo dos ids dos campos: único por formulário, para dois formulários na mesma tela não repetirem ids. */
const PrefixoCampos = createContext("campo");

export function Formulario({
  acao,
  rotuloBotao,
  children,
  variante = "primario",
  larguraTotal = false,
  className = "space-y-4",
  ocultarAposSucesso = false,
  envioDireto,
}: {
  acao: Acao;
  rotuloBotao: string;
  children?: React.ReactNode;
  variante?: VarianteBotao;
  larguraTotal?: boolean;
  className?: string;
  /** Depois do sucesso, mostra só a mensagem (ex.: "verifique seu e-mail"). */
  ocultarAposSucesso?: boolean;
  /** Campo de arquivos enviado direto ao Storage, e a ação que confirma o envio. */
  envioDireto?: { campo: string; confirmar: Confirmar };
}) {
  const campoDireto = envioDireto?.campo;
  const confirmarDireto = envioDireto?.confirmar;
  const acaoFinal = useMemo(
    () => (campoDireto && confirmarDireto ? comEnvioDireto(acao, campoDireto, confirmarDireto) : acao),
    [acao, campoDireto, confirmarDireto],
  );
  const [estado, executar, pendente] = useActionState(acaoFinal, ESTADO_INICIAL);
  const prefixo = `campo${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  if (ocultarAposSucesso && estado.tipo === "sucesso") {
    return <Aviso tipo="sucesso">{estado.mensagem}</Aviso>;
  }

  return (
    <ContextoFormulario.Provider value={estado}>
      <PrefixoCampos.Provider value={prefixo}>
        <form action={executar} className={className} noValidate>
          <Aviso tipo={estado.tipo}>{estado.mensagem}</Aviso>
          {children}
          {estado.dado && <LinkCopiavel valor={estado.dado} />}
          <button
            type="submit"
            disabled={pendente}
            aria-busy={pendente}
            className={classesDeBotao(
              variante,
              larguraTotal ? "h-11 w-full" : "",
            )}
          >
            {pendente ? "Aguarde…" : rotuloBotao}
          </button>
        </form>
      </PrefixoCampos.Provider>
    </ContextoFormulario.Provider>
  );
}

export function Aviso({
  tipo,
  children,
}: {
  tipo?: "erro" | "sucesso" | "alerta";
  children?: React.ReactNode;
}) {
  if (!children) return null;
  const cores =
    tipo === "sucesso"
      ? "border-verde-100 bg-verde-50 text-verde-700"
      : tipo === "alerta"
        ? "border-alerta-200 bg-alerta-50 text-alerta-700"
        : "border-perigo-200 bg-perigo-50 text-perigo-700";
  return (
    <div
      role={tipo === "erro" ? "alert" : "status"}
      className={`rounded-lg border px-3 py-2 text-sm ${cores}`}
    >
      {children}
    </div>
  );
}

function LinkCopiavel({ valor }: { valor: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="space-y-2 rounded-lg border border-verde-100 bg-verde-50 p-3">
      <p className="text-sm font-medium text-verde-700">
        Envie este link para a pessoa convidada. Ele vale por 7 dias e só
        aparece agora.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          readOnly
          value={valor}
          className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 text-sm"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          className={classesDeBotao("secundario")}
          onClick={async () => {
            await navigator.clipboard.writeText(valor);
            setCopiado(true);
          }}
        >
          {copiado ? "Copiado" : "Copiar link"}
        </button>
      </div>
    </div>
  );
}

function useCampo(nome: string) {
  const estado = useContext(ContextoFormulario);
  const prefixo = useContext(PrefixoCampos);
  return {
    erros: estado.erros?.[nome],
    valor: estado.valores?.[nome],
    id: `${prefixo}-${nome}`,
  };
}

const classeEntrada =
  "block h-10 w-full rounded-lg border bg-surface px-3 text-sm text-ink shadow-xs outline-none transition-colors placeholder:text-ink-muted/70 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-canvas";

function Rotulo({
  id,
  rotulo,
  obrigatorio,
}: {
  id: string;
  rotulo: string;
  obrigatorio?: boolean;
}) {
  return (
    <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
      {rotulo}
      {obrigatorio && <span className="text-perigo-600"> *</span>}
    </label>
  );
}

function Erros({ id, erros }: { id: string; erros?: string[] }) {
  if (!erros?.length) return null;
  return (
    <p id={id} className="mt-1 text-sm text-perigo-700">
      {erros[0]}
    </p>
  );
}

type CampoProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "name"> & {
  nome: string;
  rotulo: string;
  dica?: string;
};

export function Campo({
  nome,
  rotulo,
  dica,
  defaultValue,
  required,
  ...resto
}: CampoProps) {
  const { erros, valor, id } = useCampo(nome);
  return (
    <div>
      <Rotulo id={id} rotulo={rotulo} obrigatorio={required} />
      <input
        id={id}
        name={nome}
        // A key muda quando o servidor devolve o valor digitado, para o campo voltar preenchido.
        key={valor ?? "inicial"}
        defaultValue={valor ?? defaultValue}
        required={required}
        aria-invalid={erros ? true : undefined}
        aria-describedby={
          erros ? `${id}-erro` : dica ? `${id}-dica` : undefined
        }
        className={`${classeEntrada} ${erros ? "border-perigo-600" : "border-line-strong"}`}
        {...resto}
      />
      {dica && !erros && (
        <p id={`${id}-dica`} className="mt-1 text-xs text-ink-muted">
          {dica}
        </p>
      )}
      <Erros id={`${id}-erro`} erros={erros} />
    </div>
  );
}

export function Selecao({
  nome,
  rotulo,
  opcoes,
  defaultValue,
  required,
  vazio,
  dica,
}: {
  nome: string;
  rotulo: string;
  opcoes: readonly { valor: string; rotulo: string }[];
  defaultValue?: string;
  required?: boolean;
  /** Texto da opção vazia (sem ela, o primeiro item fica selecionado). */
  vazio?: string;
  dica?: string;
}) {
  const { erros, valor, id } = useCampo(nome);
  return (
    <div>
      <Rotulo id={id} rotulo={rotulo} obrigatorio={required} />
      <select
        id={id}
        name={nome}
        key={valor ?? "inicial"}
        defaultValue={valor ?? defaultValue ?? ""}
        required={required}
        aria-invalid={erros ? true : undefined}
        className={`${classeEntrada} ${erros ? "border-perigo-600" : "border-line-strong"}`}
      >
        {vazio !== undefined && <option value="">{vazio}</option>}
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
      {dica && !erros && <p className="mt-1 text-xs text-ink-muted">{dica}</p>}
      <Erros id={`${id}-erro`} erros={erros} />
    </div>
  );
}

/** Lista de caixas de seleção (vários valores com o mesmo nome). */
export function Caixas({
  nome,
  rotulo,
  opcoes,
  vazio,
}: {
  nome: string;
  rotulo: string;
  opcoes: readonly { valor: string; rotulo: string; detalhe?: string }[];
  vazio: string;
}) {
  const { erros, id } = useCampo(nome);
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-ink">{rotulo}</legend>
      {opcoes.length === 0 ? (
        <p className="text-sm text-ink-muted">{vazio}</p>
      ) : (
        <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-line-strong p-2">
          {opcoes.map((o) => (
            <label
              key={o.valor}
              className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-canvas"
            >
              <input
                type="checkbox"
                name={nome}
                value={o.valor}
                className="mt-0.5 size-4 accent-brand-800"
              />
              <span>
                {o.rotulo}
                {o.detalhe && (
                  <span className="block text-xs text-ink-muted">
                    {o.detalhe}
                  </span>
                )}
              </span>
            </label>
          ))}
        </div>
      )}
      <Erros id={`${id}-erro`} erros={erros} />
    </fieldset>
  );
}

/** Caixa única de aceite (ex.: uso dos dados). Envia "sim" quando marcada. */
export function Aceite({
  nome,
  children,
}: {
  nome: string;
  children: React.ReactNode;
}) {
  const { erros, valor, id } = useCampo(nome);
  return (
    <div>
      <label
        htmlFor={id}
        className="flex cursor-pointer items-start gap-3 rounded-lg border border-line-strong p-3 text-sm text-ink"
      >
        <input
          id={id}
          key={valor ?? "inicial"}
          type="checkbox"
          name={nome}
          value="sim"
          required
          defaultChecked={valor === "sim"}
          aria-invalid={(erros?.length ?? 0) > 0}
          aria-describedby={erros?.length ? `${id}-erro` : undefined}
          className="mt-0.5 size-4 shrink-0 accent-brand-800"
        />
        <span>{children}</span>
      </label>
      <Erros id={`${id}-erro`} erros={erros} />
    </div>
  );
}
