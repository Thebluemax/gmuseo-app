import { AddressResult, Artist, NewGraffiti } from './models/submission.model';

/** How much of the request body has left the device, in bytes. */
export interface UploadProgress {
  sent: number;
  total: number;
}

export type UploadProgressListener = (progress: UploadProgress) => void;

export abstract class SubmissionRepository {
  /**
   * Creates a graffiti with its first sighting and photos in one multipart
   * request. `files` go in the order chosen, the first being the cover.
   * Returns the new graffiti id.
   */
  abstract create(
    graffiti: NewGraffiti, files: Blob[], onProgress?: UploadProgressListener
  ): Promise<string>;
  /** Whether the server announces `alta-v1`. Rejects when it cannot be asked. */
  abstract supportsAltaV1(): Promise<boolean>;
  /** Up to five places for the text. Rejects with `AddressSearchError`. */
  abstract searchAddress(query: string): Promise<AddressResult[]>;
  /** The first page of the artists whose name contains `search`. */
  abstract searchArtists(search: string): Promise<Artist[]>;
}
