import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff } from 'lucide-react';
import { Language } from '../../shared/types';
import { pickText } from '../lib/i18n';

interface QrScannerBoxProps {
  lang: Language;
  onScan: (payload: string) => void;
}

export function QrScannerBox({ lang, onScan }: QrScannerBoxProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastScannedRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      try {
        setError(null);
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const tick = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code && code.data) {
                const now = Date.now();
                if (
                  code.data !== lastScannedRef.current.value ||
                  now - lastScannedRef.current.time > 3000
                ) {
                  lastScannedRef.current = { value: code.data, time: now };
                  onScan(code.data);
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        setError(
          (err as Error).message ||
            pickText(lang, 'ካሜራውን መክፈት አልተቻለም።', 'Unable to access camera. Check browser permissions.')
        );
        setActive(false);
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [active, lang, onScan]);

  return (
    <div className="rounded-xl border border-[#DFD2BA] bg-[#FAF6EE] p-4 space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h4 className="text-sm font-semibold text-[#3D2314]">
            {pickText(lang, 'የካሜራ QR መቃኛ', 'Camera QR Scanner')}
          </h4>
          <p className="text-xs text-[#6D4422]">
            {pickText(
              lang,
              'የተማሪውን የመታወቂያ ጀርባ QR ኮድ ወደ ካሜራው ያቅርቡ',
              'Point the camera at the QR code on the back of a student ID card'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActive((v) => !v)}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            active
              ? 'bg-[#3D2314] text-[#FAF6EE]'
              : 'bg-[#5C1616] text-[#FAF6EE] hover:bg-[#430E0E]'
          }`}
        >
          {active ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
          <span>
            {active
              ? pickText(lang, 'ካሜራ አቁም', 'Stop Camera')
              : pickText(lang, 'ካሜራ ክፈት', 'Start Camera')}
          </span>
        </button>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-[#5C1616]/10 border border-[#5C1616]/30 text-xs text-[#5C1616]">
          {error}
        </div>
      )}

      {active && (
        <div className="relative rounded-lg overflow-hidden bg-black aspect-video max-h-64">
          <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
          <canvas ref={canvasRef} className="hidden" />
          <div className="absolute inset-0 border-2 border-[#D4A24C]/60 pointer-events-none m-6 rounded-lg" />
        </div>
      )}
    </div>
  );
}
