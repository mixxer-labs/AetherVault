export interface HistoryStack<T> {
  past: T[];
  present: T;
  future: T[];
}

const DEFAULT_MAX_DEPTH = 40;

export function createHistoryStack<T>(initial: T): HistoryStack<T> {
  return { past: [], present: initial, future: [] };
}

export function pushHistory<T>(
  stack: HistoryStack<T>,
  next: T,
  maxDepth = DEFAULT_MAX_DEPTH
): HistoryStack<T> {
  const nextPast = [...stack.past, stack.present];
  const trimmedPast =
    nextPast.length > maxDepth ? nextPast.slice(nextPast.length - maxDepth) : nextPast;
  return {
    past: trimmedPast,
    present: next,
    future: [],
  };
}

export function undoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function redoHistory<T>(stack: HistoryStack<T>): HistoryStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}

export function canUndo<T>(stack: HistoryStack<T>): boolean {
  return stack.past.length > 0;
}

export function canRedo<T>(stack: HistoryStack<T>): boolean {
  return stack.future.length > 0;
}

/**
 * Wraps or unwraps a selected range inside a string with Markdown delimiters
 * (used by Cmd/Ctrl+B, Cmd/Ctrl+I, Cmd/Ctrl+E and the floating format bar).
 */
export function toggleInlineDelimiter(
  content: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string
): { content: string; selectionStart: number; selectionEnd: number } | null {
  if (end <= start || start < 0 || end > content.length) return null;
  const selected = content.slice(start, end);
  if (!selected) return null;

  const alreadyWrapped =
    selected.startsWith(prefix) &&
    selected.endsWith(suffix) &&
    selected.length >= prefix.length + suffix.length;

  const replacement = alreadyWrapped
    ? selected.slice(prefix.length, selected.length - suffix.length)
    : `${prefix}${selected}${suffix}`;

  return {
    content: content.slice(0, start) + replacement + content.slice(end),
    selectionStart: start,
    selectionEnd: start + replacement.length,
  };
}
