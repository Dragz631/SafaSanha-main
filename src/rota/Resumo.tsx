/** O DIA: quanto falta em cada rua, o que voltou, e o fim do turno (mandar o resumo e fechar o dia). */
import { useMemo, useState } from 'react';
import { DeliveryHistoryModal } from '../components/DeliveryHistoryModal';
import { contarPacotes, pacotesDaRua, pacotesSemRua, ruasDosPacotes } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import type { DeliveryData } from '../types';
import { buildDailySummaryWhatsAppMessage, copyTextToClipboard, shareOrOpenWhatsApp } from '../utils/whatsappHelper';
import { Esteira } from './Esteira';
import { NaoDeu } from './NaoDeu';
import { Traco, plural } from './pecas';

interface Props {
  pacotes: DeliveryData[];
  ruas: string[];
  onRua: (rua: string) => void;
  onMudar: (d: DeliveryData) => void;
  onFecharDia: () => void;
  onAvisar: (texto: string) => void;
}

export function Resumo({ pacotes, ruas, onRua, onMudar, onFecharDia, onAvisar }: Props) {
  const [falhas, setFalhas] = useState(false);
  const [historico, setHistorico] = useState(false);
  const { total, entregues, insucessos, pendentes } = contarPacotes(pacotes);
  const porRua = useMemo(() => {
    const nomes = new Map<string, string>();
    for (const r of [...ruas, ...ruasDosPacotes(pacotes)]) if (r.trim() && !nomes.has(chaveTexto(r))) nomes.set(chaveTexto(r), r.trim());
    return [...nomes.values()]
      .map((nome) => {
        const l = pacotesDaRua(pacotes, nome);
        return { nome, l, ...contarPacotes(l) };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => b.pendentes - a.pendentes || b.total - a.total);
  }, [ruas, pacotes]);
  const semRua = pacotesSemRua(pacotes).length;
  const mensagem = () =>
    buildDailySummaryWhatsAppMessage({ total, delivered: entregues, pending: pendentes, insucesso: insucessos, streets: porRua.map((r) => ({ name: r.nome, total: r.total, delivered: r.entregues, insucesso: r.insucessos, pending: r.pendentes })) });

  return (
    <div className="rt">
      <div className="rt-titulo" style={{ padding: 0 }}>
        <h1>Seu dia</h1>
        {total > 0 && <p className="rt-falta"><b key={pendentes}>{pendentes}</b>{pendentes === 1 ? 'falta' : 'faltam'} de {total}</p>}
      </div>
      <div style={{ margin: '0 -1rem 1.2rem' }}><Esteira pacotes={pacotes} /></div>

      {semRua > 0 && <p className="rt-aviso">{plural(semRua, 'pacote')} sem rua: não {semRua === 1 ? 'aparece' : 'aparecem'} na rota. Corrija o endereço.</p>}
      {insucessos > 0 && <button type="button" className="rt-aviso rt-largo" onClick={() => setFalhas(true)}><b>{plural(insucessos, 'pacote')} não {insucessos === 1 ? 'deu' : 'deram'}</b><span>Ver os motivos</span></button>}

      {total === 0 && <div className="rt-fim"><h2>Nenhum pacote hoje</h2><p>Quando a rota chegar, o andamento de cada rua aparece aqui.</p></div>}
      {porRua.length > 0 && (
        <ul className="rt-paradas">
          {porRua.map((r) => (
            <li key={r.nome} className="rt-parada rt-porrua">
              <button type="button" onClick={() => onRua(r.nome)}>
                <span><b>{r.nome}</b><span>{r.pendentes ? `${r.pendentes === 1 ? 'falta' : 'faltam'} ${r.pendentes} de ${r.total}` : `${plural(r.entregues, 'entregue')}${r.insucessos ? `, ${plural(r.insucessos, 'volta', 'voltam')}` : ''}`}</span></span>
                <Esteira pacotes={r.l} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {total > 0 && (
        <div className="rt-acoes">
          <button type="button" className={pendentes ? 'rt-fraco' : 'rt-forte'} onClick={onFecharDia}><Traco d="certo" />Fechar o dia</button>
          <div className="rt-botoes">
            <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={() => void shareOrOpenWhatsApp(mensagem())}>Mandar o resumo no WhatsApp</button>
            <button type="button" className="rt-fraco" onClick={async () => onAvisar((await copyTextToClipboard(mensagem())) ? 'Resumo copiado.' : 'O celular não deixou copiar.')}>Copiar</button>
          </div>
        </div>
      )}
      <button type="button" className="rt-link" onClick={() => setHistorico(true)}>Ver os dias anteriores</button>

      {falhas && insucessos > 0 && <NaoDeu pacotes={pacotes.filter((p) => p.status === 'insucesso')} onFechar={() => setFalhas(false)} onRua={onRua} onMudar={onMudar} />}
      <DeliveryHistoryModal isOpen={historico} onClose={() => setHistorico(false)} />
    </div>
  );
}
