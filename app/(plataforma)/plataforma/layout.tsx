import { Suspense } from "react";
import { PainelShell } from "@/components/layout/painel-shell";
import { CarregandoPainel } from "@/components/ui/pagina";
import { sair, trocarOrganizacao } from "@/features/autenticacao/actions";
import { exigirAdminPlataforma } from "@/lib/sessao";

/** Área do administrador da plataforma: só o cadastro das organizações, sem dados internos delas. */
export default function PlataformaLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense fallback={<CarregandoPainel />}>
      <Plataforma>{children}</Plataforma>
    </Suspense>
  );
}

async function Plataforma({ children }: { children: React.ReactNode }) {
  const contexto = await exigirAdminPlataforma();
  return (
    <PainelShell
      dados={{
        area: "plataforma",
        menu: [{ href: "/plataforma", rotulo: "Organizações", icone: "organizacao", modulo: "organizacional", minimo: 0 }],
        usuario: contexto.usuario,
        organizacao: null,
        organizacoes: [],
        adminPlataforma: contexto.organizacao !== null,
      }}
      sair={sair}
      trocarOrganizacao={trocarOrganizacao}
    >
      {children}
    </PainelShell>
  );
}
