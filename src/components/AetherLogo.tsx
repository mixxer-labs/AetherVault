import React from 'react';

interface AetherLogoProps {
  className?: string;
  size?: number;
}

/**
 * Minimalistisches Aether-Vault Markenzeichen:
 * Geometrisches Tresor-Prisma im ruhigen CI-Stil (ohne Neon-Glow).
 */
export function AetherLogo({ className = '', size = 22 }: AetherLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="2"
        y="2"
        width="24"
        height="24"
        rx="7.5"
        fill="var(--aether-accent)"
        fillOpacity="0.14"
        stroke="var(--aether-accent)"
        strokeWidth="1.5"
      />
      <path
        d="M14 7.2L20 18.8H16.8L14 13.1L11.2 18.8H8L14 7.2Z"
        fill="var(--aether-accent)"
      />
      <circle cx="14" cy="18.2" r="1.55" fill="var(--aether-accent)" />
    </svg>
  );
}
