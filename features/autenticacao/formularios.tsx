"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Aviso, Campo, Formulario } from "@/components/ui/formulario";
import { cadastrar, entrar, recuperarSenha, redefinirSenha } from "./actions";

const MENSAGENS_DA_URL: Record<string, string> = {
  link: "O link expirou ou já foi usado. Peça um novo para continuar.",
};

export function FormularioEntrar() {
  const params = useSearchParams();
  const erroDaUrl = MENSAGENS_DA_URL[params.get("erro") ?? ""];
  return (
    <>
      {erroDaUrl && (
        <div className="mb-4">
          <Aviso tipo="erro">{erroDaUrl}</Aviso>
        </div>
      )}
      <Formulario acao={entrar} rotuloBotao="Entrar" larguraTotal>
        <input type="hidden" name="proximo" value={params.get("proximo") ?? ""} />
        <Campo rotulo="E-mail" nome="email" type="email" autoComplete="email" inputMode="email" required />
        <Campo rotulo="Senha" nome="senha" type="password" autoComplete="current-password" required />
        <div className="flex justify-end">
          <Link href="/recuperar-senha" className="text-sm font-medium text-brand-700 hover:underline">
            Esqueci minha senha
          </Link>
        </div>
      </Formulario>
      <p className="mt-6 text-center text-sm text-ink-muted">
        Recebeu um convite e ainda não tem conta?{" "}
        <Link
          href={params.get("proximo") ? `/cadastro?proximo=${encodeURIComponent(params.get("proximo") ?? "")}` : "/cadastro"}
          className="font-medium text-brand-700 hover:underline"
        >
          Criar conta
        </Link>
      </p>
    </>
  );
}

export function FormularioCadastro() {
  const params = useSearchParams();
  return (
    <Formulario acao={cadastrar} rotuloBotao="Criar conta" larguraTotal ocultarAposSucesso>
      <input type="hidden" name="proximo" value={params.get("proximo") ?? ""} />
      <Campo rotulo="Seu nome" nome="nome" autoComplete="name" required />
      <Campo rotulo="E-mail" nome="email" type="email" autoComplete="email" inputMode="email" required />
      <Campo
        rotulo="Senha"
        nome="senha"
        type="password"
        autoComplete="new-password"
        required
        dica="Mínimo de 8 caracteres, com letras e números."
      />
      <Campo rotulo="Confirme a senha" nome="confirmarSenha" type="password" autoComplete="new-password" required />
    </Formulario>
  );
}

export function FormularioRecuperarSenha() {
  return (
    <Formulario acao={recuperarSenha} rotuloBotao="Enviar link" larguraTotal ocultarAposSucesso>
      <Campo rotulo="E-mail" nome="email" type="email" autoComplete="email" inputMode="email" required />
    </Formulario>
  );
}

export function FormularioNovaSenha() {
  return (
    <Formulario acao={redefinirSenha} rotuloBotao="Salvar nova senha" larguraTotal>
      <Campo
        rotulo="Nova senha"
        nome="senha"
        type="password"
        autoComplete="new-password"
        required
        dica="Mínimo de 8 caracteres, com letras e números."
      />
      <Campo rotulo="Confirme a nova senha" nome="confirmarSenha" type="password" autoComplete="new-password" required />
    </Formulario>
  );
}
