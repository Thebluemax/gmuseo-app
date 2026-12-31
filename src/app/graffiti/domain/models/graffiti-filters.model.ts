/** `latest` is the API's default; `nearest` needs a reference position. */
export type GraffitiSort = 'latest' | 'oldest' | 'nearest';

/** The `artist` value that selects artworks with no artist. */
export const UNIDENTIFIED_ARTIST = 'unidentified';

export interface GraffitiFilters {
  page?: number;
  perPage?: number;
  /** Category UUIDs. Any of them matches: several values add up, filters cross. */
  category?: string[];
  /** Artist UUIDs and/or `UNIDENTIFIED_ARTIST`. Any of them matches. */
  artist?: string[];
  sort?: GraffitiSort;
  /** Reference position, for `radius`, `nearest` and `distance`. Send both or neither. */
  latitude?: number;
  longitude?: number;
  /** Metres from the reference position. The API ignores it without a valid position. */
  radius?: number;
}
