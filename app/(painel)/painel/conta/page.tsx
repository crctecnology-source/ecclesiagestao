import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Formulario } from "@/components/ui/formulario";
import { CabecalhoPagina, Cartao } from "@/components/ui/pagina";
import { salvarConta } from "@/features/autenticacao/actions";
import { exigirSessao } from "@/lib/sessao";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Minha conta" };

export default async function ContaPage() {
  const { usuario } = await exigirSessao();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("perfis").select("nome, telefone").eq("id", usuario.id).single();
  if (error) throw new Error(`Falha ao ler o perfil: ${error.message}`);

  return (
    <>
      <CabecalhoPagina titulo="Minha conta" descricao={usuario.email} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Cartao titulo="Dados pessoais">
          <Formulario acao={salvarConta} rotuloBotao="Salvar">
            <Campo nome="nome" rotulo="Nome" required defaultValue={data.nome} />
            <Campo nome="telefone" rotulo="Telefone" inputMode="tel" defaultValue={data.telefone ?? ""} />
          </Formulario>
        </Cartao>
        <Cartao titulo="Senha">
          <p className="mb-4 text-sm text-ink-muted">Troque sua senha quando quiser. Use uma senha que você não usa em outros sites.</p>
          <Link href="/redefinir-senha" className="font-medium text-brand-700 hover:underline">
            Alterar senha
          </Link>
        </Cartao>
      </div>
    </>
  );
}
