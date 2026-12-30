/**
 * Pure, deterministic windowing math for 1D virtualized lists and 2D virtualized grids.
 * Designed to keep DOM node counts under ~40 items even with 5,000+ notes.
 */

export interface VirtualRangeInput {
  itemCount: number;
  itemHeight: number;
  gap?: number;
  viewportHeight: number;
  scrollTop: number;
  overscan?: number;
}

export interface VirtualRangeResult {
  startIndex: number;
  endIndex: number; // exclusive
  totalHeight: number;
  offsetTop: number;
  stride: number;
  visibleCount: number;
}

export interface VirtualGridInput {
  itemCount: number;
  columns: number;
  rowHeight: number;
  rowGap?: number;
  viewportHeight: number;
  scrollTop: number;
  overscanRows?: number;
}

export interface VirtualGridResult {
  startIndex: number;
  endIndex: number; // exclusive
  startRow: number;
  endRow: number; // exclusive
  totalRows: number;
  totalHeight: number;
  offsetTop: number;
  rowStride: number;
  visibleCount: number;
}

export function computeVirtualRange(input: VirtualRangeInput): VirtualRangeResult {
  const itemCount = Math.max(0, Math.floor(input.itemCount));
  const itemHeight = Math.max(1, input.itemHeight);
  const gap = Math.max(0, input.gap ?? 0);
  const stride = itemHeight + gap;
  const viewportHeight = Math.max(1, input.viewportHeight);
  const overscan = Math.max(0, Math.floor(input.overscan ?? 4));

  if (itemCount === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      totalHeight: 0,
      offsetTop: 0,
      stride,
      visibleCount: 0,
    };
  }

  const totalHeight = Math.max(0, itemCount * stride - gap);
  const clampedScroll = Math.max(0, Math.min(input.scrollTop, Math.max(0, totalHeight - viewportHeight)));

  const rawStart = Math.floor(clampedScroll / stride);
  const rawEnd = Math.ceil((clampedScroll + viewportHeight) / stride);

  const startIndex = Math.max(0, rawStart - overscan);
  const endIndex = Math.min(itemCount, rawEnd + overscan);
  const offsetTop = startIndex * stride;

  return {
    startIndex,
    endIndex,
    totalHeight,
    offsetTop,
    stride,
    visibleCount: Math.max(0, endIndex - startIndex),
  };
}

export function computeVirtualGridRange(input: VirtualGridInput): VirtualGridResult {
  const itemCount = Math.max(0, Math.floor(input.itemCount));
  const columns = Math.max(1, Math.floor(input.columns));
  const rowHeight = Math.max(1, input.rowHeight);
  const rowGap = Math.max(0, input.rowGap ?? 0);
  const rowStride = rowHeight + rowGap;
  const viewportHeight = Math.max(1, input.viewportHeight);
  const overscanRows = Math.max(0, Math.floor(input.overscanRows ?? 2));

  if (itemCount === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      startRow: 0,
      endRow: 0,
      totalRows: 0,
      totalHeight: 0,
      offsetTop: 0,
      rowStride,
      visibleCount: 0,
    };
  }

  const totalRows = Math.ceil(itemCount / columns);
  const totalHeight = Math.max(0, totalRows * rowStride - rowGap);
  const clampedScroll = Math.max(0, Math.min(input.scrollTop, Math.max(0, totalHeight - viewportHeight)));

  const rawStartRow = Math.floor(clampedScroll / rowStride);
  const rawEndRow = Math.ceil((clampedScroll + viewportHeight) / rowStride);

  const startRow = Math.max(0, rawStartRow - overscanRows);
  const endRow = Math.min(totalRows, rawEndRow + overscanRows);

  const startIndex = startRow * columns;
  const endIndex = Math.min(itemCount, endRow * columns);
  const offsetTop = startRow * rowStride;

  return {
    startIndex,
    endIndex,
    startRow,
    endRow,
    totalRows,
    totalHeight,
    offsetTop,
    rowStride,
    visibleCount: Math.max(0, endIndex - startIndex),
  };
}

export function getScrollOffsetForIndex(
  index: number,
  itemHeight: number,
  gap: number,
  viewportHeight: number,
  currentScrollTop: number
): number | null {
  if (index < 0) return null;
  const stride = Math.max(1, itemHeight) + Math.max(0, gap);
  const itemTop = index * stride;
  const itemBottom = itemTop + itemHeight;

  if (itemTop < currentScrollTop) {
    return itemTop;
  }
  if (itemBottom > currentScrollTop + viewportHeight) {
    return Math.max(0, itemBottom - viewportHeight);
  }
  return null;
}

export function resolveGridColumns(containerWidth: number): number {
  if (containerWidth >= 960) return 3;
  if (containerWidth >= 600) return 2;
  return 1;
}
