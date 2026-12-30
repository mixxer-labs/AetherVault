import React, { useEffect, useRef, useState } from 'react';
import { Eraser, Trash2 } from 'lucide-react';

/** Eingebetteter HTML5-Skizzenblock */
export function SketchCanvasBlock({
  dataUrl,
  onSave,
}: {
  dataUrl?: string;
  onSave: (url: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState('#38BDF8');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [eraser, setEraser] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (dataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = dataUrl;
    }
  }, []);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    const { x, y } = getCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (eraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = strokeWidth * 4;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = color;
      ctx.lineWidth = strokeWidth;
    }
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      onSave(canvas.toDataURL('image/png'));
    }
  };

  const clearSketch = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    onSave('');
  };

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/70 dark:bg-slate-900/50 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          {['#38BDF8', '#A78BFA', '#34D399', '#FBBF24', '#FB7185', '#F8FAFC', '#0F172A'].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Stiftfarbe ${c}`}
              onClick={() => {
                setColor(c);
                setEraser(false);
              }}
              className={`h-5 w-5 rounded-full border transition-transform ${
                !eraser && color === c ? 'scale-115 ring-2 ring-sky-400 border-white' : 'border-slate-400/40'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <span className="mx-1 text-slate-400">|</span>
          {[2, 4, 7].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setStrokeWidth(w)}
              className={`px-2 py-0.5 rounded-md ${
                strokeWidth === w
                  ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 font-medium'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {w}px
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setEraser((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors ${
              eraser
                ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                : 'text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" />
            Radierer
          </button>
          <button
            type="button"
            onClick={clearSketch}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Leeren
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={760}
        height={240}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerLeave={handleUp}
        data-testid="sketch-canvas"
        className="w-full h-48 rounded-lg bg-white/80 dark:bg-slate-950/75 border border-slate-200/70 dark:border-white/10 cursor-crosshair touch-none"
      />
    </div>
  );
}
