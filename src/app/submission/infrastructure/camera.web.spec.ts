import { CameraWeb } from './camera.web';
import { CameraNative } from './camera.native';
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

describe('the gallery', () => {
  async function fileOfSize(width: number): Promise<File> {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = 10;
    canvas.getContext('2d')!.fillRect(0, 0, width, 10);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    return new File([blob], `${width}.png`, { type: 'image/png' });
  }

  for (const [name, camera] of [['CameraWeb', () => new CameraWeb()], ['CameraNative', () => new CameraNative()]] as const) {
    describe(name, () => {
      it('opens the system picker for several images, never the camera', async () => {
        let input!: HTMLInputElement;
        spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (this: HTMLInputElement) {
          input = this;
          this.dispatchEvent(new Event('cancel'));
        });

        await camera().pickFromGallery();

        expect(input.multiple).toBeTrue();
        expect(input.accept).toBe('image/*');
        expect(input.hasAttribute('capture')).toBeFalse();
      });

      it('hands over nothing, and no error, when it is closed without choosing', async () => {
        spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (this: HTMLInputElement) {
          this.dispatchEvent(new Event('cancel'));
        });

        expect(await camera().pickFromGallery()).toEqual([]);
      });

      it('reduces what was chosen, in the order chosen', async () => {
        choose([await fileOfSize(4096), await fileOfSize(100)]);

        const photos = await camera().pickFromGallery();

        const widths = [];
        for (const p of photos) widths.push((await createImageBitmap(p.blob)).width);
        expect(widths).toEqual([2048, 100]);
        expect(photos.every((p) => p.blob.type === 'image/jpeg')).toBeTrue();
      });
    });
  }
});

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

describe('the notice that reduction starts', () => {
  for (const [name, camera] of [['CameraWeb', () => new CameraWeb()], ['CameraNative', () => new CameraNative()]] as const) {
    it(`${name} gives it once photos are chosen in the gallery, not when it is closed`, async () => {
      const onReducing = jasmine.createSpy('onReducing');
      const click = spyOn(HTMLInputElement.prototype, 'click').and.callFake(function (this: HTMLInputElement) {
        this.dispatchEvent(new Event('cancel'));
      });
      await camera().pickFromGallery(onReducing);
      expect(onReducing).not.toHaveBeenCalled();

      const file = await picture();
      click.and.callFake(function (this: HTMLInputElement) {
        const selection = new DataTransfer();
        selection.items.add(file);
        this.files = selection.files;
        this.dispatchEvent(new Event('change'));
      });
      await camera().pickFromGallery(onReducing);
      expect(onReducing).toHaveBeenCalledTimes(1);
    });
  }

  it('CameraWeb gives it when the camera hands over files', async () => {
    const onReducing = jasmine.createSpy('onReducing');
    choose([await picture()]);

    await new CameraWeb().capturePhotos(onReducing);

    expect(onReducing).toHaveBeenCalledTimes(1);
  });
});
