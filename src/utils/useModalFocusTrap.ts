import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return true;
  });
}

/**
 * WCAG 2.2 AA Modal Focus Management:
 * - Captures previously focused element and restores focus on close
 * - Moves initial focus inside the dialog if focus is outside
 * - Traps Tab / Shift+Tab within the dialog container
 * - Closes cleanly on Escape when `onClose` is provided
 */
export function useModalFocusTrap(
  active: boolean,
  onClose?: () => void
): React.RefObject<HTMLDivElement | null> {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active || typeof document === 'undefined') return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = containerRef.current;

    const rafId = window.requestAnimationFrame(() => {
      const el = containerRef.current;
      if (!el) return;
      if (!el.contains(document.activeElement)) {
        const focusables = getFocusableElements(el);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          el.focus();
        }
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      const el = containerRef.current ?? container;
      if (!el) return;

      if (e.key === 'Escape') {
        if (onCloseRef.current) {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key !== 'Tab') return;

      const focusables = getFocusableElements(el);
      if (focusables.length === 0) {
        e.preventDefault();
        el.focus();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!current || current === first || !el.contains(current)) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (!current || current === last || !el.contains(current)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown, true);
      if (previouslyFocused && document.contains(previouslyFocused)) {
        window.requestAnimationFrame(() => {
          try {
            previouslyFocused.focus();
          } catch {
            // ignore unfocusable restored element
          }
        });
      }
    };
  }, [active]);

  return containerRef;
}
