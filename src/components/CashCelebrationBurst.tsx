import React, { useState, useEffect } from 'react';
import { onCelebration, CelebrationEventData, FloatingParticle } from '../utils/rewardEffect';

export const CashCelebrationBurst: React.FC = () => {
  const [activeEvent, setActiveEvent] = useState<CelebrationEventData | null>(null);

  useEffect(() => {
    const unsub = onCelebration((data) => {
      setActiveEvent(data);
      const timer = setTimeout(() => {
        setActiveEvent(null);
      }, 1800);

      return () => clearTimeout(timer);
    });

    return unsub;
  }, []);

  if (!activeEvent) return null;

  return (
    <div className="fixed inset-0 pointer-events-none z-50 overflow-hidden">
      {/* 1. Partículas Voadoras Físicas de Moedas e Cifrões saindo do Ponto de Clique */}
      {activeEvent.particles.map((p) => {
        return (
          <div
            key={p.id}
            className="absolute select-none will-change-transform text-2xl sm:text-3xl"
            style={{
              left: `${p.x}px`,
              top: `${p.y}px`,
              animation: 'moneyBurstFly 1.4s cubic-bezier(0.12, 0.8, 0.32, 1) forwards',
              '--target-x': `${p.vx * 0.9}px`,
              '--target-y': `${p.vy * 0.9}px`,
              '--rot': `${p.rotation}deg`,
              '--scale': p.scale,
            } as React.CSSProperties}
          >
            {p.emoji}
          </div>
        );
      })}

      {/* 2. `count` já vem em moedas (2 por entrega). Um aviso só, curto, no alto: some sozinho e não tampa o próximo pacote. */}
      <div className="absolute top-16 sm:top-20 inset-x-0 flex justify-center px-4">
        <div className="flex items-center gap-3 max-w-full bg-lime-300 text-slate-950 pl-3.5 pr-4 py-2.5 rounded-xl shadow-2xl animate-fadeIn">
          <span className="text-2xl leading-none">🪙</span>
          <div className="min-w-0">
            <p className="font-black text-base leading-tight whitespace-nowrap">+{activeEvent.count} moedas</p>
            <p className="text-xs font-semibold leading-tight truncate">
              {activeEvent.count > 2 ? `${activeEvent.count / 2} entregas de uma vez` : activeEvent.clientName || 'Entregue'}
            </p>
          </div>
        </div>
      </div>

      <style>{`
        @keyframes moneyBurstFly {
          0% {
            opacity: 1;
            transform: translate(-50%, -50%) translate(0px, 0px) scale(0.6) rotate(0deg);
          }
          60% {
            opacity: 1;
            transform: translate(-50%, -50%) translate(var(--target-x), var(--target-y)) scale(var(--scale)) rotate(var(--rot));
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) translate(var(--target-x), calc(var(--target-y) + 80px)) scale(0.4) rotate(calc(var(--rot) + 180deg));
          }
        }
      `}</style>
    </div>
  );
};
