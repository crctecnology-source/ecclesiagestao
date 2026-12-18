import { describe, expect, it } from "vitest";
import { filtrosDoRelatorio, parametrosDosFiltros } from "@/features/relatorios/filtros";
import { celulaCsv, paraCsv } from "@/lib/csv";

describe("CSV", () => {
  it("neutraliza fórmulas e escapa separadores e aspas", () => {
    expect(celulaCsv("=HYPERLINK(\"x\")")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(celulaCsv("+55 11")).toBe("'+55 11");
    expect(celulaCsv("-1")).toBe("'-1");
    expect(celulaCsv("@soma")).toBe("'@soma");
    expect(celulaCsv("Silva; Souza")).toBe(`"Silva; Souza"`);
    expect(celulaCsv(null)).toBe("");
    expect(celulaCsv(12)).toBe("12");
  });

  it("monta o arquivo com BOM, ; e quebra de linha do Windows", () => {
    const csv = paraCsv([{ nome: "Ana", total: 3 }], [
      { titulo: "Nome", valor: (l) => l.nome },
      { titulo: "Total", valor: (l) => l.total },
    ]);
    expect(csv).toBe("﻿Nome;Total\r\nAna;3\r\n");
  });
});

describe("filtros do relatório de membros", () => {
  it("usa o ano até hoje e o mês atual quando a URL não traz nada válido", () => {
    expect(filtrosDoRelatorio({}, "2026-12-18")).toEqual({ inicio: "2026-01-01", fim: "2026-12-18", mes: 12 });
    expect(filtrosDoRelatorio({ inicio: "x", fim: "2026-02-30", mes: "13" }, "2026-03-05")).toEqual({ inicio: "2026-01-01", fim: "2026-03-05", mes: 3 });
  });

  it("inverte período ao contrário e mantém o mês escolhido", () => {
    expect(filtrosDoRelatorio({ inicio: "2026-06-30", fim: "2026-01-01", mes: "5" }, "2026-12-18")).toEqual({ inicio: "2026-01-01", fim: "2026-06-30", mes: 5 });
    expect(parametrosDosFiltros({ inicio: "2026-01-01", fim: "2026-06-30", mes: 5 })).toBe("inicio=2026-01-01&fim=2026-06-30&mes=5");
  });
});
