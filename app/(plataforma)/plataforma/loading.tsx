import { Carregando } from "@/components/ui/pagina";

/**
 * Limite de Suspense das páginas: o menu continua na tela enquanto os dados da
 * página carregam, e a navegação entre telas não fica bloqueada.
 */
export default function Loading() {
  return <Carregando />;
}
