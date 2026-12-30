import { inject, Injectable } from '@angular/core';
import { SubmissionRepository, UploadProgressListener } from '../domain/submission.repository';
import {
  ArtistChoice, CapturedPhoto, ConfirmedLocation, GraffitiState,
} from '../domain/models/submission.model';

export interface CreateGraffitiInput {
  category: string;
  /** Absent for unknown authorship, which is how most pieces are filed. */
  artist?: ArtistChoice;
  location: ConfirmedLocation;
  photos: CapturedPhoto[];
  declaredRights: boolean;
  state?: GraffitiState;
  description?: string;
}

@Injectable({ providedIn: 'root' })
export class CreateGraffitiUseCase {
  private repo = inject(SubmissionRepository);

  /** Creates the graffiti (with sighting + photos) in one request; returns its id. */
  execute(input: CreateGraffitiInput, onProgress?: UploadProgressListener): Promise<string> {
    const { coordinates, source } = input.location;
    return this.repo.create(
      {
        category: input.category,
        artistId: input.artist?.id,
        artistName: input.artist && !input.artist.id ? input.artist.name : undefined,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        locationSource: source,
        declaredRights: input.declaredRights,
        state: input.state,
        description: input.description,
      },
      input.photos.map((p) => p.blob),
      onProgress
    );
  }
}
