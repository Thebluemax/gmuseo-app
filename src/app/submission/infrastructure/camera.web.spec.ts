import { CameraWeb } from './camera.web';
import { PhotoReductionError } from '../domain/models/submission.model';

async function picture(): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 10;
  canvas.getContext('2d')!.fillRect(0, 0, 10, 10);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
  return new File([blob], 'ok.png', { type: 'image/png' });
}

/** Stands in for the person picking `files` in the file dialog. */
function choose(files: File[]): void {
  spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (this: HTMLInputElement) {
    const selection = new DataTransfer();
    files.forEach((f) => selection.items.add(f));
    this.files = selection.files;
    this.dispatchEvent(new Event('change'));
  });
}

describe('CameraWeb', () => {
  it('rejects only the photo that cannot be reduced and hands over the rest', async () => {
    choose([await picture(), new File(['nope'], 'bad.jpg', { type: 'image/jpeg' })]);

    const error = await new CameraWeb().capturePhotos().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(PhotoReductionError);
    expect((error as PhotoReductionError).failed).toBe(1);
    expect((error as PhotoReductionError).reduced.length).toBe(1);
    expect((error as PhotoReductionError).reduced[0].blob.type).toBe('image/jpeg');
  });
});
