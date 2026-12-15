import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Testes automatizados (Vitest):
 * - tests/unit: regras da aplicação e do banco (migrations e RLS no PGlite).
 */
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      // O Next.js resolve "server-only" internamente; nos testes ele vira um módulo vazio.
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
