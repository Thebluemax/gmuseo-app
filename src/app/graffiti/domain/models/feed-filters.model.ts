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

/** The v1 defaults: within 1 km, nearest first, no category and no artist. */
export function defaultFeedFilters(): FeedFilters {
  return { category: [], artist: [], radius: 1000, sort: 'nearest' };
}
