/** Falar em vez de digitar: "casa 45 apartamento 302 Maria" vira número, complemento e nome. */
import { useRef, useState } from 'react';

export interface Falado {
  numero?: string;
  complemento?: string;
  nome?: string;
}

export function entenderFala(frase: string): Falado {
  let resto = frase;
  const r: Falado = {};
  // "casa 45" sozinho é o número da rua; "45 casa 2" tem número antes, então a casa é complemento.
  const c = resto.match(/(?:apto|apartamento|bloco|fundos|sobrado|loja|sala)\s*[\d\w]*/i) ?? resto.match(/(?<=\d[a-z]?\s+)casa\s*[\d\w]+/i);
  if (c) {
    r.complemento = c[0].trim();
    resto = resto.replace(c[0], ' ');
  }
  const n = resto.match(/(?:casa|número|numero)?\s*(\d+[a-zA-Z]?)\b/i);
  if (n) {
    r.numero = n[1];
    resto = resto.replace(n[0], ' ');
  }
  const nome = resto.replace(/\s+/g, ' ').trim();
  if (nome) r.nome = nome;
  return r;
}

export const useVoz = (aoOuvir: (f: Falado) => void) => useVozLivre((frase) => aoOuvir(entenderFala(frase)));

/** Devolve a frase inteira, sem interpretar. */
export function useVozLivre(aoOuvir: (frase: string) => void) {
  const Reconhecedor = typeof window === 'undefined' ? undefined : ((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);
  const atual = useRef<any>(null);
  const [ouvindo, setOuvindo] = useState(false);
  const alternar = () => {
    if (ouvindo) return atual.current?.stop();
    const r = new Reconhecedor();
    r.lang = 'pt-BR';
    r.onresult = (e: any) => aoOuvir(e.results[0][0].transcript.trim());
    r.onerror = r.onend = () => setOuvindo(false);
    atual.current = r;
    try {
      r.start();
      setOuvindo(true);
    } catch {
      setOuvindo(false);
    }
  };
  return { tem: !!Reconhecedor, ouvindo, alternar };
}
