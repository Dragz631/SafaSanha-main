/** Quem recebeu o pacote: o texto que vai no registro e o nome curto que a memória do destino aprende. */
import type { ReceiverType } from '../types';
import { cleanDoormanName } from '../utils/recebedorTexto';

export const PARENTESCOS = ['Mãe', 'Pai', 'Filho', 'Filha', 'Esposa', 'Marido', 'Irmão', 'Irmã', 'Avó', 'Avô', 'Tio(a)', 'Sobrinho(a)'];

export interface Recebedor {
  tipo: ReceiverType;
  /** Só para familiar. */
  parentesco: string;
  /** Nome, número da casa do vizinho ou onde ficou. */
  detalhe: string;
}

const limpo = (r: Recebedor) => (r.tipo === 'portaria' ? cleanDoormanName(r.detalhe) : r.tipo === 'vizinho' ? r.detalhe.trim().replace(/^(\d+\w?)\b/, 'Nº $1') : r.detalhe.trim());

/** Ex.: "Próprio Morador", "Vizinho (Nº 12)", "Familiar (Filho: João)", "Portaria (Seu Zé)". */
export function descreverRecebedor(r: Recebedor): string {
  const d = limpo(r);
  switch (r.tipo) {
    case 'proprio_morador': return 'Próprio Morador';
    case 'vizinho': return d ? `Vizinho (${d})` : 'Vizinho';
    case 'familiar': return r.parentesco || d ? `Familiar (${[r.parentesco, d].filter(Boolean).join(': ')})` : 'Familiar / Parente';
    case 'portaria': return d ? `Portaria (${d})` : 'Portaria / Zelador';
    case 'local_seguro': return d ? `Local Seguro (${d})` : 'Local seguro (Grade/Portão)';
    default: return d ? `Terceiros (${d})` : 'Terceiros';
  }
}

/** O que a memória guarda para sugerir da próxima vez. Vazio = nada a aprender. */
export function rotuloDoRecebedor(r: Recebedor): string {
  const d = limpo(r);
  const rotulo = r.tipo === 'proprio_morador' ? '' : r.tipo === 'familiar' && r.parentesco ? (d ? `${r.parentesco} (${d})` : r.parentesco) : d;
  return rotulo.length >= 2 ? rotulo : '';
}

/** O caminho de volta: tocou num conhecido ("Filho (João)") e os campos se preenchem. */
export function recebedorDoRotulo(tipo: ReceiverType, rotulo: string): Recebedor {
  if (tipo === 'familiar') {
    const p = PARENTESCOS.find((x) => rotulo === x || rotulo.startsWith(`${x} (`));
    if (p) return { tipo, parentesco: p, detalhe: rotulo.slice(p.length).replace(/^ \((.*)\)$/, '$1') };
  }
  return { tipo, parentesco: '', detalhe: rotulo.replace(/^Nº /, '') };
}
