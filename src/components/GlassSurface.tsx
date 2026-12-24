import React from 'react';
import type { CardTint } from '../types';

interface GlassSurfaceProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  strong?: boolean;
  sheen?: boolean;
  tint?: CardTint;
  className?: string;
}

/**
 * Dezente, ruhige Karten- und Overlay-Oberfläche ohne Glow- oder Glanz-Effekte.
 * Nutzt feine Hairline-Ränder und sanfte Papier-/Graphit-Tönungen.
 */
const TINT_OVERLAY: Record<CardTint, string> = {
  neutral: '',
  sky: 'bg-sky-50/70 dark:bg-sky-950/25 border-sky-200/70 dark:border-sky-800/35',
  indigo: 'bg-indigo-50/70 dark:bg-indigo-950/25 border-indigo-200/70 dark:border-indigo-800/35',
  emerald: 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200/70 dark:border-emerald-800/35',
  amber: 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200/70 dark:border-amber-800/35',
  rose: 'bg-rose-50/70 dark:bg-rose-950/25 border-rose-200/70 dark:border-rose-800/35',
  violet: 'bg-violet-50/70 dark:bg-violet-950/25 border-violet-200/70 dark:border-violet-800/35',
};

export function GlassSurface({
  children,
  strong = false,
  sheen: _sheen = false,
  tint = 'neutral',
  className = '',
  ...rest
}: GlassSurfaceProps) {
  return (
    <div
      className={`relative ${strong ? 'liquid-glass-strong' : 'liquid-glass'} ${TINT_OVERLAY[tint]} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
