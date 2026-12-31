export interface Coordinates {
  latitude: number;
  longitude: number;
}

/** `device` as long as the person has not moved away from what was read. */
export type LocationSource = 'device' | 'manual';

/** The place the person confirmed, and where it came from. */
export interface ConfirmedLocation {
  coordinates: Coordinates;
  source: LocationSource;
}

/** One place an address search found. */
export interface AddressResult extends Coordinates {
  label: string;
}

/** The shortest and longest text the address search takes. */
export const ADDRESS_QUERY_LIMITS = { min: 3, max: 200 } as const;

/**
 * The address search did not answer with results, which is not the same as
 * finding none. `limited`: this account searched too much (429). `unavailable`:
 * the search cannot be served now (503). `retryAfter` is in seconds, when the
 * server says it.
 */
export class AddressSearchError extends Error {
  constructor(
    readonly reason: 'limited' | 'unavailable' | 'failed',
    readonly retryAfter: number | null = null
  ) {
    super(reason);
    this.name = 'AddressSearchError';
  }
}

/** Thrown when the API rejects a write with 401 — the session is dead. */
export class UnauthorizedError extends Error {
  constructor(message = 'Sesión expirada.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

/**
 * Thrown when the API answers 422: the request was understood and refused for
 * a reason it states. `message` is that reason, ready to show; `errors` keeps
 * the per-field detail for anyone who needs it.
 */
export class ValidationError extends Error {
  constructor(message: string, readonly errors: Record<string, string[]> = {}) {
    super(message);
    this.name = 'ValidationError';
  }
}

/** Thrown on a 413: the request as a whole is over what the server takes. */
export class PayloadTooLargeError extends Error {
  constructor(message = 'Las fotos pesan demasiado para enviarlas juntas. Quitá alguna o elegí otras.') {
    super(message);
    this.name = 'PayloadTooLargeError';
  }
}

/**
 * The upload got no answer. A 413 sent without CORS headers (a proxy's own)
 * also lands here: the browser hides its status from the app.
 */
export class NetworkError extends Error {
  constructor(message = 'No se pudo enviar. Revisá la conexión e intentá de nuevo.') {
    super(message);
    this.name = 'NetworkError';
  }
}

/**
 * Why the device gave no position. Each case is resolved by a different action
 * — grant the permission, switch location on, or simply try again — so the
 * form must tell them apart instead of showing one generic failure.
 */
export type LocationFailure = 'permission_denied' | 'unavailable' | 'timeout';

export class LocationError extends Error {
  constructor(readonly reason: LocationFailure, message?: string) {
    super(message ?? reason);
    this.name = 'LocationError';
  }
}

/**
 * What one upload accepts, as `graffiti/subida-de-fotos` fixes it: up to six
 * files of up to 4 MB each. Checked here before sending so a selection the
 * server would refuse never leaves the device; the server still has the last
 * word.
 */
export const UPLOAD_LIMITS = {
  maxFiles: 6,
  maxBytesPerFile: 4 * 1024 * 1024,
} as const;

/**
 * A photo captured from the device. `blob` is what gets uploaded (multipart);
 * `previewUrl` is an object URL for showing it in the form.
 */
export interface CapturedPhoto {
  blob: Blob;
  previewUrl: string;
  fileName: string;
}

/**
 * One or more photos could not be reduced, so they are not offered for upload.
 * `reduced` carries the others of the same selection, which are still good.
 */
export class PhotoReductionError extends Error {
  constructor(readonly failed = 1, readonly reduced: CapturedPhoto[] = []) {
    super(
      failed === 1
        ? 'No se pudo reducir una foto y no se añadió. Elegí otra.'
        : `No se pudieron reducir ${failed} fotos y no se añadieron. Elegí otras.`
    );
    this.name = 'PhotoReductionError';
  }
}

export interface Artist {
  id: string;
  name: string;
}

/**
 * Who the person says painted it: a catalogue artist, or, with no `id`, a name
 * that publishing adds to the catalogue.
 */
export interface ArtistChoice {
  id?: string;
  name: string;
}

export const ARTIST_NAME_MAX_LENGTH = 120;

/** Whether two names are the same artist to the server: case and accents do not count. */
export function sameArtistName(a: string, b: string): boolean {
  const key = (name: string) => name.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().trim();
  return key(a) === key(b);
}

/** What the person observed, with the label they read. The order is the one offered. */
export const GRAFFITI_STATES = [
  { value: 'original', label: 'Original' },
  { value: 'retouched', label: 'Retocado' },
  { value: 'partially_covered', label: 'Parcialmente tapado' },
  { value: 'covered', label: 'Tapado' },
  { value: 'restored', label: 'Restaurado' },
] as const;

export type GraffitiState = (typeof GRAFFITI_STATES)[number]['value'];

/**
 * Payload to record a new graffiti. The API creates the graffiti, its first
 * sighting and the photos in a single multipart request, so artist + state +
 * description live alongside category/coordinates.
 */
export interface NewGraffiti {
  category: string; // UUID
  /**
   * Catalogue artist, or absent for unknown authorship — the majority case.
   * Anonymous is *not* sending an artist: there is no anonymous artist to point
   * at, and inventing one would be a placeholder for the absence of data.
   */
  artistId?: string; // UUID
  /** A new artist, by name. Never together with `artistId`. */
  artistName?: string;
  latitude: number;
  longitude: number;
  locationSource: LocationSource;
  /**
   * The person's own statement that the photos are theirs and show nobody
   * recognisable. The server records it as such, so it is only ever sent when
   * they made it: never filled in on their behalf.
   */
  declaredRights: boolean;
  state?: GraffitiState;
  description?: string;
}
