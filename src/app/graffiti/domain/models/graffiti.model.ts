import { ArtistRef } from '../../../artists/domain/artist.model';

export interface PhotoFiles {
  lg: string;
  md: string;
  sm: string;
  thumb: string;
}

/** The API's observed state. Open on purpose: an unknown value must be tolerated. */
export type SightingState =
  | 'original' | 'retouched' | 'partially_covered' | 'covered' | 'restored'
  | (string & {});

/**
 * A photo as the artwork lists it: the capture and its variants. No uploader —
 * the listing is public and names nobody.
 */
export interface GraffitiPhoto {
  id: string;
  files: PhotoFiles;
  createdAt: string;
  /** The observed state of the sighting this photo belongs to; `null` when none was declared. */
  state: SightingState | null;
}

/** A photo inside a sighting, which is where attribution lives. */
export interface SightingPhoto extends GraffitiPhoto {
  owner: string;
  updatedAt: string;
}

export interface GraffitiSighting {
  id: string;
  spottedBy: string;
  spottedAt: string;
  /** `null` when nobody said: there is no default state. */
  state: SightingState | null;
  description: string | null;
  photos: SightingPhoto[];
}

/** What a graffiti is, whether it is read from the listing or on its own. */
export interface GraffitiBase {
  id: string;
  category: string;
  /**
   * Who painted it, or `null` when authorship is unknown — the majority case in
   * street art. `null` is the real answer, not a missing value: never render a
   * placeholder artist for it.
   */
  artist: ArtistRef | null;
  latitude: number;
  longitude: number;
  /**
   * When the artwork entered the system, not when anyone saw it on the wall —
   * that date is `spottedAt` on a sighting. `null` for legacy rows with no
   * date recorded; a screen omits it rather than inventing one.
   */
  createdAt: string | null;
  /**
   * The public alias of the account that recorded it, or `null` when there is
   * no account or it has no alias. Nothing else about the account is public.
   */
  author: string | null;
  vote: number;
  active: boolean;
  cover: string;
  /** Every photo of the artwork, newest visit first. */
  photos: GraffitiPhoto[];
  /**
   * How many photos there are, as the API counts them. The feed draws its dots
   * from this number and never from `photos.length`.
   */
  photosCount: number;
}

/**
 * The artwork as the listing serves it: flattened, with its photos already
 * resolved. This is what the feed renders.
 */
export interface Graffiti extends GraffitiBase {
  /**
   * Metres from the reference position sent with the listing, whole metres.
   * `null` without a valid position or when the artwork has no coordinates.
   */
  distance: number | null;
}

/**
 * The artwork read on its own: everything the listing carries plus its
 * sightings. A separate type on purpose — an artwork from the listing has no
 * sightings, and an empty array there would mean "not loaded", which nothing
 * could tell apart from "never seen". It has no `distance`: the detail gets no
 * reference position.
 */
export interface GraffitiDetail extends GraffitiBase {
  sightings: GraffitiSighting[];
}
