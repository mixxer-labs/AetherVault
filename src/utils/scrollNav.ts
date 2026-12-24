export interface ScrollNavInput {
  prevVisible: boolean;
  prevScrollY: number;
  currentScrollY: number;
  topRevealThreshold?: number;
  downThreshold?: number;
  upThreshold?: number;
}

/**
 * Pure scroll-direction visibility logic for floating mobile navigation.
 * - Always visible near the top of the scroll container.
 * - Hides smoothly when scrolling down past the downThreshold.
 * - Reappears smoothly when scrolling up past the upThreshold.
 * - Ignores sub-threshold micro-jitter so touch scrolling never flickers.
 */
export function resolveScrollNavVisibility({
  prevVisible,
  prevScrollY,
  currentScrollY,
  topRevealThreshold = 24,
  downThreshold = 8,
  upThreshold = 6,
}: ScrollNavInput): boolean {
  const safeCurrent = Math.max(0, currentScrollY);
  const safePrev = Math.max(0, prevScrollY);

  if (safeCurrent <= topRevealThreshold) {
    return true;
  }

  const delta = safeCurrent - safePrev;
  if (delta >= downThreshold) {
    return false;
  }
  if (delta <= -upThreshold) {
    return true;
  }
  return prevVisible;
}
