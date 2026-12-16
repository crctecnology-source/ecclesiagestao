import type { Metadata } from "next";
import { Suspense } from "react";
import { CamposEndereco } from "@/components/formularios/campos-endereco";
import { Aceite, Campo, Formulario, Selecao } from "@/components/ui/formulario";
import { consultarLinkPublico } from "@/features/secretaria/consultas";
import { enviarSolicitacao } from "@/features/secretaria/publico";
import { textoDoConsentimento } from "@/lib/consentimento";
import { ESTADOS_CIVIS, SEXOS } from "@/lib/permissoes";

export const metadata: Metadata = { title: "Cadastro de membro", robots: { index: false, follow: false } };

const MOTIVO: Record<string, string> = {
  expirado: "Este link expirou. Peça um novo link à igreja.",
  esgotado: "Este link já recebeu o número máximo de cadastros. Peça um novo link à igreja.",
  indisponivel: "Este link não está mais recebendo cadastros. Peça um novo link à igreja.",
};

/** Formulário público de cadastro (sem login). O envio vira uma solicitação para a igreja analisar. */
export default function FormularioPublicoPage({ params }: { params: Promise<{ codigo: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Carregando formulário…</p>}>
      <FormularioPublico params={params} />
    </Suspense>
  );
}

async function FormularioPublico({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const link = await consultarLinkPublico(codigo);

  if (!link) {
    return (
      <>
        <h1 className="text-xl font-semibold text-ink">Link não encontrado</h1>
        <p className="mt-2 text-sm text-ink-muted">Confira se o link foi copiado inteiro ou peça um novo à igreja.</p>
      </>
    );
  }

  return (
    <>
      <p className="text-sm font-medium text-brand-700">{link.organizacao}</p>
      <h1 className="mt-1 text-xl font-semibold text-ink">{link.titulo}</h1>
      <p className="mt-1 mb-6 text-sm text-ink-muted">{link.unidade}</p>

      {link.situacao !== "aberto" ? (
        <p className="rounded-lg border border-alerta-200 bg-alerta-50 p-3 text-sm text-alerta-700">{MOTIVO[link.situacao]}</p>
      ) : (
        <Formulario acao={enviarSolicitacao.bind(null, codigo)} rotuloBotao="Enviar cadastro" larguraTotal ocultarAposSucesso className="space-y-6">
          <p className="text-sm text-ink-muted">
            Preencha seus dados. Só o nome é obrigatório. A igreja vai analisar o pedido antes de incluir você no cadastro de membros.
          </p>
          {/* Campo invisível para robôs. */}
          <div aria-hidden="true" className="hidden">
            <label>
              Não preencha
              <input type="text" name="site" tabIndex={-1} autoComplete="off" />
            </label>
          </div>

          <fieldset className="space-y-4">
            <legend className="mb-1 text-sm font-semibold text-ink">Seus dados</legend>
            <Campo nome="nome" rotulo="Nome completo" required maxLength={160} autoComplete="name" />
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo nome="dataNascimento" rotulo="Data de nascimento" type="date" />
              <Selecao nome="sexo" rotulo="Sexo" vazio="Prefiro não informar" opcoes={SEXOS} />
              <Selecao nome="estadoCivil" rotulo="Estado civil" vazio="Prefiro não informar" opcoes={ESTADOS_CIVIS} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Campo nome="cpf" rotulo="CPF" inputMode="numeric" maxLength={14} dica="Opcional." />
              <Campo nome="telefone" rotulo="Telefone" inputMode="tel" autoComplete="tel" />
              <Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" />
            </div>
          </fieldset>

          <CamposEndereco />

          <fieldset className="space-y-4">
            <legend className="mb-1 text-sm font-semibold text-ink">Vida na igreja</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo nome="dataBatismo" rotulo="Data do batismo" type="date" dica="Se já foi batizado(a)." />
              <Campo nome="igrejaAnterior" rotulo="Igreja anterior" maxLength={160} />
            </div>
            <Campo nome="mensagem" rotulo="Mensagem para a igreja" maxLength={1000} dica="Opcional." />
          </fieldset>

          <Aceite nome="aceite">{textoDoConsentimento(link.organizacao)}</Aceite>
        </Formulario>
      )}
    </>
  );
}
