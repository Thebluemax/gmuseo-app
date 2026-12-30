import { CapturedPhoto } from '../models/submission.model';

/**
 * Photo capture capability. Implemented twice: `.web.ts` (file input) and
 * `.native.ts` (@capacitor/camera). The application layer injects this only.
 */
export abstract class CameraPort {
  /**
   * Returns one or more photos (web allows multi-select; native yields one).
   * `onReducing` is called once there are photos chosen and their reduction
   * starts: not while the person is still choosing, which may never end.
   */
  abstract capturePhotos(onReducing?: () => void): Promise<CapturedPhoto[]>;
  /** Images already on the device; `[]` when the person chooses none. */
  abstract pickFromGallery(onReducing?: () => void): Promise<CapturedPhoto[]>;
}
