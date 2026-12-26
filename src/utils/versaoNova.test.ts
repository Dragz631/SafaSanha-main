import { expect, it } from 'vitest';
import { pacoteDaPagina } from './versaoNova';
it('acha o pacote da página, com ou sem endereço na frente', () => {
  expect(pacoteDaPagina('<script type="module" src="/assets/index-Ab_9-x.js"></script>')).toBe('/assets/index-Ab_9-x.js');
  expect(pacoteDaPagina('https://safa-sanha.vercel.app/assets/index-Ab_9-x.js')).toBe('/assets/index-Ab_9-x.js');
  expect(pacoteDaPagina('<html></html>')).toBeNull();
});
