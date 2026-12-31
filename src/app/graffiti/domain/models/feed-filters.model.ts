import { GraffitiSort } from './graffiti-filters.model';

/**
 * What the person chose for the list. It is kept as chosen even when the list
 * cannot apply it yet: without a position there is no distance and no nearest
 * order, and the choice comes back with the position.
 */
export interface FeedFilters {
  /** Category UUIDs; any of them matches. */
  category: string[];
  /** Artist UUIDs and/or `unidentified`; any of them matches. */
  artist: string[];
  /** Metres from the position. `null` is "Todo". */
  radius: number | null;
  sort: GraffitiSort;
}

/** The v1 default distance: 1 km. */
export const DEFAULT_RADIUS = 1000;

/** The v1 defaults: within 1 km, nearest first, no category and no artist. */
export function defaultFeedFilters(): FeedFilters {
  return { category: [], artist: [], radius: DEFAULT_RADIUS, sort: 'nearest' };
}

/**
 * The order the list really applies. Nearest needs a position: without one it
 * becomes newest first, and the other orders are kept as chosen.
 */
export function effectiveSort(sort: GraffitiSort, hasPosition: boolean): GraffitiSort {
  if (hasPosition || sort !== 'nearest') return sort;
  return 'latest';
}

/**
 * How many of the sections the sheet offers differ from their default: the
 * number on the "Filtros" button. Without a position the sheet offers category,
 * artist and order; distance is not offered, so it is not counted. Newest first
 * is the default without a position, so only "Más antiguas" counts there.
 */
export function activeFilterCount(filters: FeedFilters, hasPosition: boolean): number {
  let count = 0;
  if (hasPosition) {
    if (filters.radius !== DEFAULT_RADIUS) count++;
    if (filters.sort !== 'nearest') count++;
  } else if (effectiveSort(filters.sort, false) !== 'latest') {
    count++;
  }
  if (filters.category.length > 0) count++;
  if (filters.artist.length > 0) count++;
  return count;
}

/**
 * "Limpiar" in the sheet: the offered sections go back to their defaults. Without
 * a position the distance is not offered, so it is kept; the order offered goes
 * back to newest first.
 */
export function resetOffered(filters: FeedFilters, hasPosition: boolean): FeedFilters {
  if (hasPosition) return defaultFeedFilters();
  return { ...filters, category: [], artist: [], sort: 'latest' };
}

/** "Ampliar búsqueda": the same choices, without the distance limit. */
export function withoutDistance(filters: FeedFilters): FeedFilters {
  return { ...filters, radius: null };
}
