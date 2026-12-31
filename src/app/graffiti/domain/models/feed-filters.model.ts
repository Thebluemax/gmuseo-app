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
 * How many of the sections the sheet offers differ from their default: the
 * number on the "Filtros" button. Without a position the sheet offers only
 * category and artist, so distance and order are not counted; the newest-first
 * order the app applies there is never a filter.
 */
export function activeFilterCount(filters: FeedFilters, hasPosition: boolean): number {
  let count = 0;
  if (hasPosition) {
    if (filters.radius !== DEFAULT_RADIUS) count++;
    if (filters.sort !== 'nearest') count++;
  }
  if (filters.category.length > 0) count++;
  if (filters.artist.length > 0) count++;
  return count;
}

/**
 * "Limpiar" in the sheet: the offered sections go back to their defaults. Without
 * a position the distance and the order are not offered, so they are kept.
 */
export function resetOffered(filters: FeedFilters, hasPosition: boolean): FeedFilters {
  if (hasPosition) return defaultFeedFilters();
  return { ...filters, category: [], artist: [] };
}

/** "Ampliar búsqueda": the same choices, without the distance limit. */
export function withoutDistance(filters: FeedFilters): FeedFilters {
  return { ...filters, radius: null };
}
