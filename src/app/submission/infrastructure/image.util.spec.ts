import { compressImage } from './image.util';
import { PhotoReductionError } from '../domain/models/submission.model';

async function image(width: number, height: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.fillRect(0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
}

async function sizeOf(blob: Blob): Promise<[number, number]> {
  const bitmap = await createImageBitmap(blob);
  return [bitmap.width, bitmap.height];
}

describe('compressImage', () => {
  it('reduces the long side to 2048 px, keeping the proportion, as JPEG', async () => {
    const reduced = await compressImage(await image(4096, 3072));

    expect(await sizeOf(reduced)).toEqual([2048, 1536]);
    expect(reduced.type).toBe('image/jpeg');
  });

  it('applies the same bound to a portrait photo', async () => {
    const reduced = await compressImage(await image(3000, 4000));

    expect(await sizeOf(reduced)).toEqual([1536, 2048]);
  });

  it('does not enlarge a smaller photo', async () => {
    const reduced = await compressImage(await image(800, 600));

    expect(await sizeOf(reduced)).toEqual([800, 600]);
  });

  it('encodes at quality 80', async () => {
    const encode = spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callThrough();
    const source = await image(100, 100);
    encode.calls.reset();

    await compressImage(source);

    expect(encode).toHaveBeenCalledOnceWith(jasmine.any(Function), 'image/jpeg', 0.8);
  });
});

describe('compressImage on a file it cannot reduce', () => {
  it('fails instead of handing back the original', async () => {
    const notAnImage = new Blob(['not an image'], { type: 'image/jpeg' });

    await expectAsync(compressImage(notAnImage)).toBeRejectedWithError(PhotoReductionError);
  });

  it('fails when the browser cannot encode', async () => {
    const source = await image(10, 10);
    spyOn(HTMLCanvasElement.prototype, 'toBlob').and.callFake((done: BlobCallback) => done(null));

    await expectAsync(compressImage(source)).toBeRejectedWithError(PhotoReductionError);
  });
});
