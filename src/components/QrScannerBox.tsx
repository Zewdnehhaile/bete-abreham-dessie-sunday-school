import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { AlertTriangle, Camera, CameraOff, CheckCircle2 } from 'lucide-react';
import { Language } from '../../shared/types';
import { pickText } from '../lib/i18n';

export interface QrScanFeedback {
  status: 'present' | 'already' | 'error';
  studentName?: string;
  idNumber?: string;
  department?: string;
  date?: string;
  message: string;
}

interface QrScannerBoxProps {
  lang: Language;
  onScan: (payload: string) => void;
  feedback?: QrScanFeedback | null;
}

export function QrScannerBox({ lang, onScan, feedback }: QrScannerBoxProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onScanRef = useRef(onScan);
  const langRef = useRef(lang);
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastScannedRef = useRef<{ value: string; time: number }>({ value: '', time: 0 });

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;
    let lastDecodeAt = 0;

    const startCamera = async () => {
      try {
        setError(null);
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }

        const tick = (nowMs: number) => {
          if (cancelled) return;
          if (nowMs - lastDecodeAt >= 130) {
            lastDecodeAt = nowMs;
            const currentVideo = videoRef.current;
            const canvas = canvasRef.current;
            if (
              currentVideo &&
              canvas &&
              currentVideo.readyState >= currentVideo.HAVE_CURRENT_DATA &&
              currentVideo.videoWidth > 0 &&
              currentVideo.videoHeight > 0
            ) {
              const targetW = Math.min(640, currentVideo.videoWidth);
              const scale = targetW / currentVideo.videoWidth;
              const targetH = Math.max(1, Math.round(currentVideo.videoHeight * scale));
              if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
              }
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(currentVideo, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const code = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: 'dontInvert',
                });
                if (code && code.data) {
                  const now = Date.now();
                  if (
                    code.data !== lastScannedRef.current.value ||
                    now - lastScannedRef.current.time > 2500
                  ) {
                    lastScannedRef.current = { value: code.data, time: now };
                    onScanRef.current(code.data);
                  }
                }
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch (err) {
        if (!cancelled) {
          setError(
            (err as Error).message ||
              pickText(langRef.current, 'ካሜራውን መክፈት አልተቻለም።', 'Unable to access camera. Check browser permissions.')
          );
          setActive(false);
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (videoRef.current && videoRef.current.srcObject) {
        videoRef.current.srcObject = null;
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [active]);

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
          <video ref={videoRef} className="w-full h-full object-cover" muted playsInline autoPlay />
          <canvas ref={canvasRef} className="hidden" />
          <div className="absolute inset-0 border-2 border-[#D4A24C]/60 pointer-events-none m-6 rounded-lg" />

          {feedback && (
            <div
              className={`absolute inset-x-3 bottom-3 px-3 py-2 rounded-lg border shadow-md backdrop-blur-sm text-xs flex items-center gap-2 ${
                feedback.status === 'present'
                  ? 'bg-emerald-900/90 border-emerald-400 text-white'
                  : feedback.status === 'already'
                    ? 'bg-amber-900/90 border-amber-300 text-white'
                    : 'bg-red-950/90 border-red-400 text-white'
              }`}
            >
              {feedback.status === 'present' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="font-bold truncate">{feedback.message}</div>
                {feedback.studentName && (
                  <div className="text-[11px] opacity-90 truncate">
                    {feedback.studentName} {feedback.idNumber ? `· ${feedback.idNumber}` : ''}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {feedback && !active && (
        <div
          className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
            feedback.status === 'present'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : feedback.status === 'already'
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-red-50 border-red-300 text-red-900'
          }`}
        >
          {feedback.status === 'present' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="font-semibold">{feedback.message}</span>
            {feedback.studentName && (
              <span className="ml-1.5 opacity-90">
                — {feedback.studentName} {feedback.idNumber ? `(${feedback.idNumber})` : ''}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
