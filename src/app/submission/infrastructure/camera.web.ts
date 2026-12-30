import { Injectable } from '@angular/core';
import { CameraPort } from '../domain/ports/camera.port';
import { CapturedPhoto, PhotoReductionError } from '../domain/models/submission.model';
import { compressImage } from './image.util';

/** Web capture via a hidden file input (`capture` hints the rear camera on mobile web). */
@Injectable()
export class CameraWeb extends CameraPort {
  capturePhotos(): Promise<CapturedPhoto[]> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = true;
      input.setAttribute('capture', 'environment');
      input.onchange = async () => {
        const files = Array.from(input.files ?? []);
        if (files.length === 0) {
          reject(new Error('No se seleccionó ninguna imagen.'));
          return;
        }
        // One photo that cannot be reduced must not take the others with it.
        const results = await Promise.allSettled(
          files.map(async (file) => {
            const blob = await compressImage(file);
            return {
              blob,
              previewUrl: URL.createObjectURL(blob),
              fileName: 'graffiti.jpg',
            };
          })
        );
        const photos = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
        const failed = results.length - photos.length;
        if (failed > 0) reject(new PhotoReductionError(failed, photos));
        else resolve(photos);
      };
      input.click();
    });
  }
}
