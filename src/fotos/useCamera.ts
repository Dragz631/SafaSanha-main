/** A câmera de trás aberta dentro do app, com lanterna quando o celular deixa. */
import { useEffect, useRef, useState } from 'react';

export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const [fluxo, setFluxo] = useState<MediaStream | null>(null);
  const [semCamera, setSemCamera] = useState<string | null>(null);
  const [pronta, setPronta] = useState(false);
  const [luz, setLuz] = useState<boolean | null>(null);

  useEffect(() => {
    let vivo = true;
    let meu: MediaStream | null = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      setSemCamera('Este navegador não abre a câmera aqui dentro.');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } } })
      .then((s) => {
        meu = s;
        if (!vivo) return s.getTracks().forEach((t) => t.stop());
        setFluxo(s);
        const c = s.getVideoTracks()[0]?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        if (c?.torch) setLuz(false);
      })
      .catch((e: Error) => vivo && setSemCamera(e.name === 'NotAllowedError' ? 'A câmera está bloqueada para o Street. Libere no cadeado do endereço, ou use a câmera do celular.' : 'A câmera não abriu.'));
    return () => {
      vivo = false;
      meu?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  useEffect(() => {
    if (video.current && fluxo) video.current.srcObject = fluxo;
  }, [fluxo]);

  const acender = async () => {
    const t = fluxo?.getVideoTracks()[0];
    if (!t || luz === null) return;
    await t.applyConstraints({ advanced: [{ torch: !luz } as MediaTrackConstraintSet] }).catch(() => undefined);
    setLuz(!luz);
  };
  return { video, semCamera, pronta, onPronta: () => setPronta(true), luz, acender };
}
