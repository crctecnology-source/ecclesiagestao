import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Aviso, Formulario } from "@/components/ui/formulario";
import { sair } from "@/features/autenticacao/actions";
import { aceitarConvite } from "@/features/usuarios/actions";
import { exigirSessao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Convite" };

type DadosConvite = {
  organizacao: string;
  papel: string;
  email_mascarado: string;
  valido: boolean;
  situacao: string;
  email_confere: boolean;
};

const MOTIVO: Record<string, string> = {
  aceito: "Este convite já foi usado.",
  cancelado: "Este convite foi cancelado. Peça um novo ao responsável.",
  expirado: "Este convite expirou. Peça um novo ao responsável.",
  organizacao_suspensa: "A organização deste convite está suspensa.",
};

/** Aceite do convite (exige login; o proxy manda para /entrar e volta para cá). */
export default function ConvitePage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p className="text-sm text-ink-muted">Carregando convite…</p>}>
      <Convite params={params} />
    </Suspense>
  );
}

async function Convite({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { usuario }] = await Promise.all([params, exigirSessao()]);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("consultar_convite", { p_token: token });
  if (error) throw new Error(`Falha ao ler o convite: ${error.message}`);
  const convite = data as DadosConvite | null;

  if (!convite) {
    return (
      <>
        <h1 className="text-xl font-semibold text-ink">Convite não encontrado</h1>
        <p className="mt-2 text-sm text-ink-muted">Confira se o link foi copiado inteiro.</p>
      </>
    );
  }

  return (
    <>
      <h1 className="text-xl font-semibold text-ink">Convite</h1>
      <p className="mt-2 mb-6 text-sm text-ink-muted">
        Você foi convidado para participar de <strong className="text-ink">{convite.organizacao}</strong> como{" "}
        <strong className="text-ink">{convite.papel}</strong>.
      </p>
      {!convite.valido ? (
        <Aviso tipo="erro">{MOTIVO[convite.situacao] ?? "Este convite não é mais válido."}</Aviso>
      ) : !convite.email_confere ? (
        <div className="space-y-4">
          <Aviso tipo="alerta">
            O convite foi enviado para {convite.email_mascarado}, mas você entrou como {usuario.email}. Saia e entre (ou crie
            uma conta) com o e-mail convidado.
          </Aviso>
          <form action={sair}>
            <input type="hidden" name="proximo" value={`/convite/${token}`} />
            <button type="submit" className="text-sm font-medium text-brand-700 hover:underline">
              Sair e trocar de conta
            </button>
          </form>
        </div>
      ) : (
        <Formulario acao={aceitarConvite.bind(null, token)} rotuloBotao="Aceitar convite" larguraTotal />
      )}
      <p className="mt-6 text-center text-sm">
        <Link href="/painel" className="text-ink-muted hover:text-ink">
          Agora não
        </Link>
      </p>
    </>
  );
}
