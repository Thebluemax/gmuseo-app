import { PhotoReductionError } from '../domain/models/submission.model';

/**
 * Downscale + re-encode an image before upload (raw camera photos are several
 * MB). Throws `PhotoReductionError` if the browser cannot decode or encode it:
 * the original is never handed back, because it must not be sent.
 */
export async function compressImage(
  file: Blob,
  maxDim = 2048,
  quality = 0.8
): Promise<Blob> {
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new PhotoReductionError();
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    );
    if (!blob) throw new PhotoReductionError();
    return blob;
  } catch {
    throw new PhotoReductionError();
  } finally {
    bitmap?.close?.();
  }
}
