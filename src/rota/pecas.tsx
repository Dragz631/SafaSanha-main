/** Peças pequenas da tela do ajudante: ícones de traço, a folha que sobe e a caixinha com o número da casa. */
import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';

const TRACO = {
  rota: 'M3 7h11v10H3zM14 10h4l3 3.500V17h-7zM7.500 19.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17.500 19.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  resumo: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  pessoas: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.700 3.500 5.500',
  perfil: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c.6-4.200 3.400-6 7.500-6s6.900 1.800 7.500 6',
  mais: 'M12 5v14M5 12h14',
  menos: 'M5 12h14',
  mapa: 'M9 4L3.500 6.500V20L9 17.500l6 2.500 5.500-2.500V4L15 6.500 9 4zM9 4v13.500M15 6.500V20',
  alvo: 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 2.500V6M12 18v3.500M2.500 12H6M18 12h3.500',
  x: 'M6 6l12 12M18 6L6 18',
  certo: 'M5 12.500l4.500 4.500L19 7.500',
  desce: 'M6 9.500l6 6 6-6',
  lupa: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  voz: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 12a6 6 0 0 0 12 0M12 18v3',
  camera: 'M4 8h3.500L9 5.500h6L16.500 8H20v11H4zM12 16.500a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
} as const;

export const Traco = ({ d }: { d: keyof typeof TRACO }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d={TRACO[d]} /></svg>
);

export const Numero = ({ n }: { n: string }) => <span className={`rt-n ${n.length > 4 ? 'longo' : ''}`}>{n}</span>;

export const plural = (n: number, um: string, varios = `${um}s`) => `${n} ${n === 1 ? um : varios}`;

/** Folha que sobe de baixo: ao alcance do polegar. Fecha no X, tocando fora ou no Esc. */
export function Folha({ titulo, cheia = false, onFechar, children }: { titulo: ReactNode; cheia?: boolean; onFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onFechar();
    window.addEventListener('keydown', tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
    };
  }, [onFechar]);
  return createPortal(
    <div className={`rt-folha ${cheia ? 'cheia' : ''}`} role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onFechar()}>
      <div>
        <header><h2>{titulo}</h2><button type="button" onClick={onFechar} aria-label="Fechar"><Traco d="x" /></button></header>
        {children}
      </div>
    </div>,
    document.body,
  );
}
