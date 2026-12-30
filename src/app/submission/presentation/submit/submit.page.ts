import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  IonContent, IonItem, IonSelect, IonSelectOption,
  IonButton, IonIcon, IonText, IonSpinner, IonNote,
  ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { cameraOutline, locationOutline, closeOutline, arrowBackOutline } from 'ionicons/icons';
import { CameraPort } from '../../domain/ports/camera.port';
import { GeolocationPort } from '../../domain/ports/geolocation.port';
import {
  CapturedPhoto, Coordinates, LocationError, LocationFailure, PayloadTooLargeError,
  PhotoReductionError,  UnauthorizedError,
  UPLOAD_LIMITS, ValidationError,
} from '../../domain/models/submission.model';
import { CreateGraffitiUseCase } from '../../application/create-graffiti.usecase';
import { CategoryService } from '../../../catalog/application/category.service';
import { AuthService } from '../../../auth/application/auth.service';

/** The steps of the form, in order. */
const STEPS = ['Fotos', 'Ubicación', 'Publicación'] as const;

/**
 * What each location failure means for the person, and what fixes it. Three
 * cases, three actions: grant the permission, switch location on, or wait and
 * try again.
 */
const LOCATION_MESSAGES: Record<LocationFailure, string> = {
  permission_denied:
    'La ubicación es necesaria para publicar. El permiso está denegado: concedelo en los ajustes del dispositivo y reintentá.',
  unavailable:
    'La ubicación del dispositivo está desactivada. Activala y reintentá.',
  timeout:
    'No se pudo fijar la posición a tiempo. Reintentá.',
};

/**
 * The form in three steps: photos, location and publication data. Everything
 * chosen is held here, so moving between steps loses nothing. Sending is
 * disabled until the required things are in, and the form says which one is
 * missing instead of leaving a dead button.
 */
@Component({
  selector: 'gm-submit',
  templateUrl: './submit.page.html',
  styleUrls: ['./submit.page.scss'],
  standalone: true,
  imports: [
    IonContent, IonItem, IonSelect, IonSelectOption,
    IonButton, IonIcon, IonText, IonSpinner, IonNote,
    FormsModule,
  ],
})
export class SubmitPage implements OnInit {
  private camera = inject(CameraPort);
  private geolocation = inject(GeolocationPort);
  private createGraffiti = inject(CreateGraffitiUseCase);
  private router = inject(Router);
  private auth = inject(AuthService);
  private toast = inject(ToastController);
  readonly categoryService = inject(CategoryService);

  readonly limits = UPLOAD_LIMITS;
  readonly steps = STEPS;

  /** The step on screen, from 1. */
  readonly step = signal(1);

  readonly categoryId = signal('');
  readonly photos = signal<CapturedPhoto[]>([]);
  readonly coordinates = signal<Coordinates | null>(null);

  readonly locating = signal(false);
  readonly submitting = signal(false);

  /** Why the device gave no position, until it does. */
  readonly locationFailure = signal<LocationFailure | null>(null);
  readonly locationMessage = computed(() => {
    const failure = this.locationFailure();
    return failure ? LOCATION_MESSAGES[failure] : null;
  });

  /** A problem with the photos chosen: too many, too big, or refused by the server. */
  readonly photosError = signal<string | null>(null);
  /** Anything else that stopped the upload. */
  readonly error = signal<string | null>(null);

  /**
   * Which position request is the current one. A newer request, or emptying the
   * form, supersedes the ones in flight: their answers are dropped.
   */
  private locationRequest = 0;

  /** What still has to be in before sending, in the order the form shows it. */
  readonly missing = computed(() => {
    const missing: string[] = [];
    if (this.photos().length === 0) missing.push('al menos una foto');
    if (!this.categoryId()) missing.push('la categoría');
    if (!this.coordinates()) missing.push('la ubicación');
    return missing;
  });

  /** Not while locating: the position held then is about to be replaced. */
  readonly canSubmit = computed(
    () => this.missing().length === 0 && !this.locating() && !this.submitting()
  );

  constructor() {
    addIcons({ cameraOutline, locationOutline, closeOutline, arrowBackOutline });
  }

  ngOnInit(): void {
    void this.loadCategories();
    void this.locate();
  }

  /**
   * Ionic keeps the page alive after leaving it, so `ngOnInit` does not run on
   * the way back: a form emptied by a publish asks for the position again here.
   * Coming back with no position for any other reason (the last request failed)
   * retries too, on purpose: the person may have just granted the permission or
   * switched location on. Not while a request is already in flight.
   */
  ionViewWillEnter(): void {
    if (!this.coordinates() && !this.locating()) void this.locate();
  }

  /**
   * The category is chosen, not defaulted: a first-in-the-list default would
   * file every piece under whatever category happens to sort first.
   */
  async loadCategories(): Promise<void> {
    await this.categoryService.loadList();
  }

  /** To the previous step; from the first one, out of the form. */
  back(): void {
    if (this.step() > 1) this.goTo(this.step() - 1);
    else this.leave();
  }

  /** Out of the form; what was chosen is still there on the way back. */
  leave(): void {
    this.router.navigate(['/tabs/catalog']);
  }

  goTo(step: number): void {
    this.step.set(Math.min(STEPS.length, Math.max(1, step)));
  }

  async capture(): Promise<void> {
    this.photosError.set(null);
    this.error.set(null);
    let captured: CapturedPhoto[];
    let reductionFailure: string | null = null;
    try {
      captured = await this.camera.capturePhotos();
    } catch (err) {
      if (!(err instanceof PhotoReductionError)) {
        this.error.set(err instanceof Error ? err.message : 'No se pudo capturar la foto.');
        return;
      }
      captured = err.reduced;
      reductionFailure = err.message;
    }
    this.addPhotos(captured);
    if (reductionFailure) {
      this.photosError.update((other) => [reductionFailure, other].filter(Boolean).join(' '));
    }
    // Refresh GPS on every photo so location always matches the shot.
    await this.locate();
  }

  /**
   * Stops at the upload limits before anything is sent: a file over the size
   * cap is dropped and named, and photos past the count cap are not added. The
   * ones that fit stay selected either way.
   */
  private addPhotos(captured: CapturedPhoto[]): void {
    const { maxFiles, maxBytesPerFile } = UPLOAD_LIMITS;
    const problems: string[] = [];

    const sized = captured.filter((p) => p.blob.size <= maxBytesPerFile);
    const tooBig = captured.length - sized.length;
    if (tooBig > 0) {
      problems.push(
        `${tooBig === 1 ? 'Una foto supera' : `${tooBig} fotos superan`} el máximo de ${formatMb(maxBytesPerFile)} por foto y no se añadió${tooBig === 1 ? '. Elegí otra.' : 'eron. Elegí otras.'}`
      );
    }

    const room = Math.max(0, maxFiles - this.photos().length);
    const kept = sized.slice(0, room);
    if (sized.length > room) {
      problems.push(
        `Caben ${maxFiles} fotos como máximo: ya hay ${this.photos().length} elegida${this.photos().length === 1 ? '' : 's'} y se añadieron ${kept.length} de ${sized.length}.`
      );
    }

    sized.slice(room).concat(captured.filter((p) => p.blob.size > maxBytesPerFile))
      .forEach((p) => URL.revokeObjectURL(p.previewUrl));
    if (kept.length > 0) this.photos.update((current) => [...current, ...kept]);
    if (problems.length > 0) this.photosError.set(problems.join(' '));
  }

  removePhoto(index: number): void {
    this.photosError.set(null);
    this.photos.update((current) => {
      const removed = current[index];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return current.filter((_, i) => i !== index);
    });
  }

  /** Ask the device again. Photos and category stay exactly as chosen. */
  async locate(): Promise<void> {
    const request = ++this.locationRequest;
    this.locating.set(true);
    this.locationFailure.set(null);
    try {
      const position = await this.geolocation.getCurrentPosition();
      if (request === this.locationRequest) this.coordinates.set(position);
    } catch (err) {
      if (request !== this.locationRequest) return;
      this.coordinates.set(null);
      this.locationFailure.set(err instanceof LocationError ? err.reason : 'unavailable');
    } finally {
      if (request === this.locationRequest) this.locating.set(false);
    }
  }

  async submit(): Promise<void> {
    const coordinates = this.coordinates();
    if (!this.canSubmit() || !coordinates) return;

    this.submitting.set(true);
    this.error.set(null);
    this.photosError.set(null);
    try {
      await this.createGraffiti.execute({
        category: this.categoryId(),
        coordinates,
        photos: this.photos(),
      });
      // Published: this same instance is what the next new graffiti opens on.
      this.reset();
      await this.showToast('¡Graffiti subido!');
      this.router.navigate(['/tabs/catalog']);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        // Dead session: tear down auth and send the user to login to re-auth.
        await this.showToast('Tu sesión expiró. Iniciá sesión de nuevo.');
        await this.auth.forceLogout();
        return;
      }
      // The selection stays: the server said what is wrong with it, and the
      // person corrects that, not the whole form.
      if (err instanceof ValidationError || err instanceof PayloadTooLargeError) {
        this.photosError.set(err.message);
        return;
      }
      this.error.set(err instanceof Error ? err.message : 'No se pudo crear el graffiti.');
    } finally {
      this.submitting.set(false);
    }
  }

  /** Back to the empty form, releasing the previews. */
  private reset(): void {
    this.photos().forEach((p) => URL.revokeObjectURL(p.previewUrl));
    this.photos.set([]);
    this.categoryId.set('');
    this.step.set(1);
    this.locationRequest++;
    this.locating.set(false);
    this.coordinates.set(null);
    this.locationFailure.set(null);
    this.photosError.set(null);
    this.error.set(null);
  }

  private async showToast(message: string): Promise<void> {
    const toast = await this.toast.create({ message, color: 'success', duration: 2500 });
    await toast.present();
  }
}

function formatMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}
