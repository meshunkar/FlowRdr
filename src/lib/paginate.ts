import type { ThoughtGroup } from '../types';

export interface GroupLayoutMetric {
  globalIndex: number;
  top: number;
  bottom: number;
}

export interface PageSlice {
  startIndex: number;
  endIndex: number;
}

export interface PageParagraph {
  pIdx: number;
  items: Array<{ group: ThoughtGroup; globalIndex: number }>;
}

/**
 * Splits thought groups into clean page slices using real rendered DOM measurements.
 * Never splits a thought-group chunk or contraction mid-phrase, and always keeps at
 * least one group per page even if a single group exceeds the column height.
 */
export function computePageSlicesFromMetrics(
  metrics: GroupLayoutMetric[],
  columnHeight: number
): PageSlice[] {
  if (metrics.length === 0) return [];
  const maxPageHeight = Math.max(180, columnHeight - 10);

  const slices: PageSlice[] = [];
  let pageStart = metrics[0].globalIndex;
  let pageTop = metrics[0].top;
  let lastIndex = metrics[0].globalIndex;
  let hasItemsOnPage = true;

  for (let i = 1; i < metrics.length; i++) {
    const m = metrics[i];
    const projectedHeight = m.bottom - pageTop;

    if (hasItemsOnPage && projectedHeight > maxPageHeight) {
      slices.push({ startIndex: pageStart, endIndex: lastIndex });
      pageStart = m.globalIndex;
      pageTop = m.top;
      lastIndex = m.globalIndex;
      hasItemsOnPage = true;
    } else {
      lastIndex = m.globalIndex;
      hasItemsOnPage = true;
    }
  }

  slices.push({ startIndex: pageStart, endIndex: lastIndex });
  return slices;
}

/**
 * Finds the 0-based page index containing a given thought-group global index.
 */
export function findPageIndexForGroup(pages: PageSlice[], groupIndex: number): number {
  if (pages.length === 0) return 0;
  const idx = pages.findIndex(
    (slice) => groupIndex >= slice.startIndex && groupIndex <= slice.endIndex
  );
  if (idx >= 0) return idx;
  if (groupIndex < pages[0].startIndex) return 0;
  return pages.length - 1;
}

/**
 * Groups the thought-group items inside a page slice back into ordered paragraph blocks
 * so paragraph spacing matches Scroll mode seamlessly.
 */
export function groupSliceIntoParagraphs(
  groups: ThoughtGroup[],
  slice: PageSlice
): PageParagraph[] {
  const map = new Map<number, Array<{ group: ThoughtGroup; globalIndex: number }>>();
  const safeStart = Math.max(0, slice.startIndex);
  const safeEnd = Math.min(groups.length - 1, slice.endIndex);

  for (let i = safeStart; i <= safeEnd; i++) {
    const group = groups[i];
    if (!group) continue;
    const list = map.get(group.paragraphIndex) ?? [];
    list.push({ group, globalIndex: i });
    map.set(group.paragraphIndex, list);
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([pIdx, items]) => ({ pIdx, items }));
}
