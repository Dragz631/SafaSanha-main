/** Vários pacotes escritos de uma vez: um por linha (ou separados por vírgula), como "563 apto 302 Diego". */
export interface LinhaDoLote {
  numero: string;
  complemento: string;
  nome: string;
}

const COMPLEMENTO = /\b(?:apto|apartamento|bloco|casa|fundos|sobrado|loja|sala|sl|quadra|qd|lote|lt)\b(?:\s*(?:\d[\w\-/]*|[a-z]\b))?/i;

export function lerLote(texto: string): LinhaDoLote[] {
  return texto.split(/[\n,;]+/).map((l) => l.trim()).filter(Boolean).map((linha) => {
    // "casa 45" no começo é o número da rua, não complemento.
    let resto = linha.replace(/^casa\s+(?=\d)/i, '');
    let complemento = '';
    const entre = resto.match(/\((.*?)\)/) ?? resto.match(COMPLEMENTO);
    if (entre) {
      complemento = (entre[1] ?? entre[0]).trim();
      resto = resto.replace(entre[0], ' ');
    }
    const m = resto.trim().match(/^(\d+[a-z]?)\b\s*[-:/]?\s*(.*)$/i);
    return { numero: m ? m[1] : 'S/N', complemento, nome: (m ? m[2] : resto).replace(/\s+/g, ' ').trim() };
  });
}
