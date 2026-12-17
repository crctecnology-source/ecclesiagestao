import "server-only";

/**
 * Conferências comuns dos arquivos enviados (comprovantes, documentos).
 * O tipo informado pelo navegador não basta: o conteúdo é conferido pela assinatura.
 */

export function conteudoConfere(bytes: Uint8Array, tipo: string): boolean {
  const inicio = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  switch (tipo) {
    case "application/pdf":
      return inicio(0x25, 0x50, 0x44, 0x46); // %PDF
    case "image/jpeg":
      return inicio(0xff, 0xd8, 0xff);
    case "image/png":
      return inicio(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp":
      return inicio(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    default:
      return false;
  }
}

/** Nome exibido do arquivo: sem caracteres de controle, até 200 caracteres. */
export function nomeDoArquivo(nome: string, padrao: string): string {
  return nome.replace(/[\u0000-\u001f]/g, "").trim().slice(-200) || padrao;
}
