/**
 * Pure geometry and spring-physics helper for the iOS 26-style Liquid Glass
 * sliding capsule navigation bar. Decoupled for deterministic unit testing.
 */

export interface PillScrubInput {
  /** Pointer horizontal coordinate (clientX) */
  clientX: number;
  /** Left edge of the pill inner track (px) */
  trackLeft: number;
  /** Inner width of the pill track (px) */
  trackWidth: number;
  /** Number of tabs inside the pill */
  tabCount: number;
  /** Horizontal pointer delta since previous frame (px) for jelly stretch */
  velocityPx?: number;
}

export interface PillScrubState {
  /** Resolved tab index under the finger (0 .. tabCount - 1) */
  tabIndex: number;
  /** Clamped left offset of the Liquid Glass lens within the track (px) */
  lensLeftPx: number;
  /** Base width of one tab slot (px) */
  slotWidthPx: number;
  /** Normalized progress across tabs (0 .. tabCount - 1) */
  progress: number;
  /** Subtle horizontal stretch factor driven by finger velocity (1 .. 1.16) */
  stretchX: number;
  /** Subtle vertical counter-squeeze factor (0.93 .. 1.06) */
  stretchY: number;
}

export function computePillScrubState(input: PillScrubInput): PillScrubState {
  const count = Math.max(1, Math.floor(input.tabCount));
  const width = Math.max(1, input.trackWidth);
  const slotWidthPx = width / count;

  // Relative X clamped inside the track
  const rawRelX = input.clientX - input.trackLeft;
  const clampedRelX = Math.max(0, Math.min(width, rawRelX));

  // Lens centers on finger, clamped so it never leaves the pill track
  const halfSlot = slotWidthPx / 2;
  const lensLeftPx = Math.max(0, Math.min(width - slotWidthPx, clampedRelX - halfSlot));

  const tabIndex = Math.min(count - 1, Math.max(0, Math.floor(clampedRelX / slotWidthPx)));
  const progress =
    count <= 1 ? 0 : Math.max(0, Math.min(count - 1, lensLeftPx / slotWidthPx));

  // Subtle organic liquid jelly stretch based on horizontal drag speed
  const speed = Math.min(40, Math.abs(input.velocityPx ?? 0));
  const stretchRatio = speed / 40; // 0..1
  const stretchX = Number((1.05 + stretchRatio * 0.11).toFixed(3));
  const stretchY = Number((1.08 - stretchRatio * 0.1).toFixed(3));

  return {
    tabIndex,
    lensLeftPx: Number(lensLeftPx.toFixed(2)),
    slotWidthPx: Number(slotWidthPx.toFixed(2)),
    progress: Number(progress.toFixed(4)),
    stretchX,
    stretchY,
  };
}
