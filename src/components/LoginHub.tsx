/**
 * Entrar / Criar conta do ajudante (Street). A conta vive no HUB: o pedido de conta chega lá como
 * PENDENTE e só funciona depois que o Hugo aprova. O PIN é digitado aqui e nunca fica guardado.
 */
import React, { useState } from 'react';
import { SUFIXO_USUARIO, TAMANHO_PIN, normalizarUsuario, validarNovaConta, validarPin, validarUsuario } from '../domain/conta';
import type { DadosNovaConta } from '../domain/conta';

export interface RetornoLogin {
  tipo: 'ok' | 'erro';
  texto: string;
}

interface Props {
  onEntrar: (usuario: string, pin: string) => Promise<RetornoLogin>;
  onCriarConta: (dados: DadosNovaConta) => Promise<RetornoLogin>;
}

const campo = 'rt-campo';

export const LoginHub: React.FC<Props> = ({ onEntrar, onCriarConta }) => {
  const [aba, setAba] = useState<'entrar' | 'criar'>('entrar');
  const [ocupado, setOcupado] = useState(false);
  const [retorno, setRetorno] = useState<RetornoLogin | null>(null);
  const [form, setForm] = useState<DadosNovaConta>({ nome: '', usuario: '', pin: '', confirmarPin: '', telefone: '', veiculo: '' });
  const set = (k: keyof DadosNovaConta) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const soNumeros = (k: 'pin' | 'confirmarPin') => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value.replace(/\D/g, '').slice(0, TAMANHO_PIN) });

  const usuario = normalizarUsuario(form.usuario);
  const podeEntrar = !validarUsuario(usuario) && !validarPin(form.pin);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    try {
      if (aba === 'entrar') {
        const r = await onEntrar(usuario, form.pin);
        setRetorno(r);
        if (r.tipo === 'ok') setForm({ ...form, pin: '', confirmarPin: '' });
        else setForm({ ...form, pin: '' });
      } else {
        const erros = validarNovaConta(form);
        if (erros.length) {
          setRetorno({ tipo: 'erro', texto: erros.join(' ') });
          return;
        }
        const r = await onCriarConta(form);
        setRetorno(r);
        if (r.tipo === 'ok') {
          setForm({ nome: '', usuario, pin: '', confirmarPin: '', telefone: '', veiculo: '' });
          setAba('entrar');
        }
      }
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div data-testid="login-hub" style={{ display: 'grid', gap: '0.7rem' }}>
      <form onSubmit={enviar}>
        {aba === 'criar' && <input value={form.nome} onChange={set('nome')} placeholder="Seu nome" aria-label="Nome" autoComplete="name" className={campo} />}
        <div>
          <input value={form.usuario} onChange={set('usuario')} placeholder="Usuário" aria-label="Usuário" autoCapitalize="none" autoComplete="username" className={campo} />
          <span>{SUFIXO_USUARIO}</span>
        </div>
        <input value={form.pin} onChange={soNumeros('pin')} placeholder={`PIN de ${TAMANHO_PIN} números`} aria-label="PIN" type="password" inputMode="numeric" autoComplete={aba === 'entrar' ? 'current-password' : 'new-password'} className={campo} />
        {aba === 'criar' && (
          <>
            <input value={form.confirmarPin} onChange={soNumeros('confirmarPin')} placeholder="Repita o PIN" aria-label="Repita o PIN" type="password" inputMode="numeric" autoComplete="new-password" className={campo} />
            <input value={form.telefone} onChange={set('telefone')} placeholder="Telefone (opcional)" aria-label="Telefone" inputMode="tel" className={campo} />
            <input value={form.veiculo} onChange={set('veiculo')} placeholder="Veículo (opcional)" aria-label="Veículo" className={campo} />
          </>
        )}
        <button type="submit" disabled={ocupado || (aba === 'entrar' && !podeEntrar)} className="rt-forte">{ocupado ? 'Aguarde…' : aba === 'entrar' ? 'Entrar' : 'Pedir a conta'}</button>
      </form>
      {aba === 'criar' && <p>O pedido vai para o Hugo. Você entra depois que ele aprovar.</p>}
      {retorno && <p role="status" className={retorno.tipo === 'ok' ? '' : 'rt-aviso'} style={{ margin: 0 }}>{retorno.texto}</p>}
      <button type="button" className="rt-link" onClick={() => { setAba(aba === 'entrar' ? 'criar' : 'entrar'); setRetorno(null); }}>{aba === 'entrar' ? 'Primeira vez? Criar conta' : 'Já tenho conta'}</button>
    </div>
  );
};
