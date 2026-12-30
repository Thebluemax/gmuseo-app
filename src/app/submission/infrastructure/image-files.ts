import { CapturedPhoto, PhotoReductionError } from '../domain/models/submission.model';
import { compressImage } from './image.util';

/**
 * Opens the file dialog for images; `[]` when the person closes it without
 * choosing. In the Android WebView a file input without `capture` is the
 * system's picker, which needs no storage or media permission.
 */
export function chooseImageFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/**
 * Reduces the files, in order and one at a time: several full-size photos
 * decoded at once can run a phone out of memory. One that cannot be reduced
 * does not take the others with it: they travel in the `PhotoReductionError`.
 */
export async function toPhotos(files: Blob[]): Promise<CapturedPhoto[]> {
  const photos: CapturedPhoto[] = [];
  let failed = 0;
  for (const file of files) {
    try {
      const blob = await compressImage(file);
      photos.push({ blob, previewUrl: URL.createObjectURL(blob), fileName: 'graffiti.jpg' });
    } catch {
      failed++;
    }
  }
  if (failed > 0) throw new PhotoReductionError(failed, photos);
  return photos;
}
