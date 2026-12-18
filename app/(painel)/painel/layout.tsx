import { Suspense } from "react";
import { PainelShell } from "@/components/layout/painel-shell";
import { CarregandoPainel } from "@/components/ui/pagina";
import { menuVisivel } from "@/config/navegacao";
import { sair, trocarOrganizacao } from "@/features/autenticacao/actions";
import { atualizarNotificacoes } from "@/features/notificacoes/consultas";
import { pode } from "@/lib/permissoes";
import { exigirOrganizacao } from "@/lib/sessao";

/**
 * Painel da organização. Exige login e organização ativa (conferido no servidor
 * a cada requisição); o menu mostra só o que o usuário pode usar.
 */
export default function PainelLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<CarregandoPainel />}>
      <Painel>{children}</Painel>
    </Suspense>
  );
}

async function Painel({ children }: { children: React.ReactNode }) {
  const contexto = await exigirOrganizacao();
  const { organizacao } = contexto;
  // Ao abrir o painel: gera os avisos de vencimento e conta os avisos em aberto.
  const avisos = pode(organizacao.permissoes, "notificacoes", 1) ? await atualizarNotificacoes(organizacao.id) : null;
  return (
    <PainelShell
      dados={{
        area: "painel",
        menu: menuVisivel(organizacao.permissoes, organizacao.adminOrganizacao),
        usuario: contexto.usuario,
        organizacao: { id: organizacao.id, nome: organizacao.nome, papelNome: organizacao.papelNome },
        organizacoes: contexto.organizacoes.map((o) => ({ id: o.id, nome: o.nome })),
        adminPlataforma: contexto.adminPlataforma,
        avisos,
      }}
      sair={sair}
      trocarOrganizacao={trocarOrganizacao}
    >
      {children}
    </PainelShell>
  );
}
