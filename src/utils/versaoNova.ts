/** O Street se atualiza sozinho: ao voltar para o app, se saiu versão nova, recarrega (nunca com câmera ou folha aberta). */
export const pacoteDaPagina = (html: string): string | null => /\/assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;

export function vigiarVersao(): () => void {
  const minha = [...document.scripts].map((s) => pacoteDaPagina(s.src)).find(Boolean);
  if (!minha) return () => undefined; // desenvolvimento
  let ultima = Date.now();
  const conferir = async () => {
    if (document.visibilityState !== 'visible' || Date.now() - ultima < 60_000) return;
    ultima = Date.now();
    try {
      const nova = pacoteDaPagina(await (await fetch('/', { cache: 'no-store' })).text());
      const ocupado = document.querySelector('[role=dialog], .cam') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
      if (nova && nova !== minha && !ocupado) window.location.reload();
    } catch {
      // sem internet: confere na próxima
    }
  };
  const id = window.setInterval(conferir, 5 * 60_000);
  document.addEventListener('visibilitychange', conferir);
  return () => {
    window.clearInterval(id);
    document.removeEventListener('visibilitychange', conferir);
  };
}
