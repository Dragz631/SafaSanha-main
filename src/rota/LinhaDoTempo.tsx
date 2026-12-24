/** Tudo o que aconteceu com um pacote, na ordem, com a hora. É o que responde uma acareação. */
import { useState } from 'react';
import type { DeliveryData } from '../types';
import { buildProofOfDeliveryText, ensurePackageTimeline } from '../utils/historyHelper';
import { copyTextToClipboard, shareOrOpenWhatsApp } from '../utils/whatsappHelper';
import { Folha } from './pecas';

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
/** Registros antigos foram gravados com emoji no título. */
const semEmoji = (t: string) => t.replace(/^[^\p{L}\d]+/u, '');

export function LinhaDoTempo({ p, onFechar }: { p: DeliveryData; onFechar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <Folha titulo={<>{p.nome_destinatario || 'Morador'}<small>{p.codigo_pacote}</small></>} onFechar={onFechar}>
      <div className="rt-corpo">
        <ol className="rt-tempo">
          {ensurePackageTimeline(p).map((e) => <li key={e.id} className={e.tipo}><time>{quando(e.timestamp)}</time><b>{semEmoji(e.titulo)}</b><p>{e.descricao}</p></li>)}
        </ol>
      </div>
      <footer className="rt-pe">
        <div className="rt-botoes">
          <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={async () => setCopiado(await copyTextToClipboard(buildProofOfDeliveryText(p)))}>{copiado ? 'Copiado' : 'Copiar'}</button>
          <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={() => void shareOrOpenWhatsApp(buildProofOfDeliveryText(p))}>Mandar no WhatsApp</button>
        </div>
      </footer>
    </Folha>
  );
}
