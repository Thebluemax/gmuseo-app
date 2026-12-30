import { Artist, NewGraffiti } from './models/submission.model';

export abstract class SubmissionRepository {
  /**
   * Creates a graffiti with its first sighting and photos in one multipart
   * request. Returns the new graffiti id.
   */
  abstract create(graffiti: NewGraffiti, files: Blob[]): Promise<string>;
  /**
   * Whether the server announces `alta-v1`. `false` also when it cannot be
   * asked: an unknown server is treated as the previous one.
   */
  abstract supportsAltaV1(): Promise<boolean>;
  /** Artists for the submission picker. */
  abstract listArtists(): Promise<Artist[]>;
}
