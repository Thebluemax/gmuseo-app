import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonContent, IonItem, IonSelect, IonSelectOption,
  IonButton, IonIcon, IonText, IonSpinner, IonNote, IonProgressBar, IonCheckbox,
  Platform, ToastController,
} from '@ionic/angular/standalone';
import { Subscription } from 'rxjs';
import { addIcons } from 'ionicons';
import { cameraOutline, imagesOutline, locationOutline, closeOutline, arrowBackOutline } from 'ionicons/icons';
import { CameraPort } from '../../domain/ports/camera.port';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Coordinates, LocationError, LocationFailure } from '../../../shared/domain/geolocation.model';
import {
  AddressResult, ArtistChoice, CapturedPhoto, ConfirmedLocation, GRAFFITI_STATES, GraffitiState, LocationSource,
  PayloadTooLargeError,
  PhotoReductionError,  UnauthorizedError,
  UPLOAD_LIMITS, ValidationError,
} from '../../domain/models/submission.model';
import { AltaV1Store } from '../../domain/alta-v1.store';
import { SubmissionRepository, UploadProgress } from '../../domain/submission.repository';
import { CreateGraffitiUseCase } from '../../application/create-graffiti.usecase';
import { PendingPublicationService } from '../../application/pending-publication.service';
import { LocationMapComponent, MapChange, MapView } from '../location-map/location-map.component';
import { AddressSearchComponent } from '../address-search/address-search.component';
import { ArtistPickerComponent } from '../artist-picker/artist-picker.component';
import { CategoryService } from '../../../catalog/application/category.service';
import { AuthService } from '../../../auth/application/auth.service';

/** The steps of the form, in order. */
const STEPS = ['Fotos', 'Ubicación', 'Publicación'] as const;

/** What the publish dialog says while it is under way. */
export type PublishPhase = 'uploading' | 'processing';

/**
 * What each location failure means for the person, and what fixes it. Picking
 * the place on the map works in all three.
 */
const LOCATION_MESSAGES: Record<LocationFailure, string> = {
  permission_denied:
    'El permiso de ubicación está denegado. Podés fijar el lugar a mano, moviendo el mapa.',
  unavailable:
    'La ubicación del dispositivo está desactivada. Activala y tocá «Usar mi posición actual», o fijá el lugar a mano.',
  timeout:
    'No se pudo obtener la posición a tiempo. Tocá «Usar mi posición actual» para reintentar, o fijá el lugar a mano.',
};

/** Before there is any position: the whole world, which is not a choice. */
const DEFAULT_VIEW: MapView = { latitude: 20, longitude: 0, zoom: 2 };
/** Close enough to tell one wall from the next. */
const STREET_ZOOM = 17;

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
    IonButton, IonIcon, IonText, IonSpinner, IonNote, IonProgressBar, IonCheckbox,
    FormsModule, RouterLink, LocationMapComponent, ArtistPickerComponent, AddressSearchComponent,
  ],
})
export class SubmitPage implements OnInit {
  private camera = inject(CameraPort);
  private geolocation = inject(GeolocationPort);
  private createGraffiti = inject(CreateGraffitiUseCase);
  private submissions = inject(SubmissionRepository);
  private altaV1Store = inject(AltaV1Store);
  private router = inject(Router);
  private auth = inject(AuthService);
  private toast = inject(ToastController);
  private pendingPublication = inject(PendingPublicationService);
  private platform = inject(Platform);
  /** The hardware back button, taken while this page is the one on screen. */
  private backButton?: Subscription;
  readonly categoryService = inject(CategoryService);

  readonly limits = UPLOAD_LIMITS;
  readonly steps = STEPS;
  readonly states = GRAFFITI_STATES;

  /** The step on screen, from 1. */
  readonly step = signal(1);

  /**
   * Whether the server takes what only `alta-v1` does: the observed state and
   * the artist, neither offered nor sent until it says so, and the address
   * search, not offered.
   */
  readonly altaV1 = signal(false);
  /** The server is being asked: publishing waits, what to send is not known. */
  readonly checkingApi = signal(false);
  /** This session's copy of the last valid answer, should the device fail to keep it. */
  private lastAnswer: boolean | null = null;
  /**
   * The server had announced `alta-v1` and can no longer be asked. Publishing
   * waits: the state and the artist on offer must not be dropped unsaid.
   */
  readonly apiUnchecked = signal(false);

  readonly categoryId = signal('');
  /** Optional, and `null` for unknown authorship. */
  readonly artist = signal<ArtistChoice | null>(null);
  /** Optional: nothing is chosen on the person's behalf. */
  readonly graffitiState = signal<GraffitiState | null>(null);
  readonly photos = signal<CapturedPhoto[]>([]);
  /** What the device last read, whether or not it is what was chosen. */
  readonly deviceLocation = signal<Coordinates | null>(null);
  readonly mapView = signal<MapView>(DEFAULT_VIEW);
  /** Where the point under the pin came from; `null` while nobody has put it there. */
  readonly pointSource = signal<LocationSource | null>(null);
  /** The location that will be sent: only the confirm button sets it. */
  readonly confirmed = signal<ConfirmedLocation | null>(null);

  /** Selections being reduced: their photos are not in `photos` yet. */
  readonly reducing = signal(0);
  /** Which new graffiti the form is on: photos asked for on an earlier one are dropped. */
  private formNumber = 0;

  readonly locating = signal(false);
  readonly submitting = signal(false);
  /** Bytes sent of the upload under way; `null` when there is none to report. */
  readonly progress = signal<UploadProgress | null>(null);
  /** The bar: bytes sent over the total, never by time. */
  readonly progressRatio = computed(() => {
    const progress = this.progress();
    return progress && progress.total > 0 ? Math.min(1, progress.sent / progress.total) : 0;
  });
  readonly percent = computed(() => Math.floor(this.progressRatio() * 100));
  /**
   * Under way: `uploading` until the whole body has left the device, then
   * `processing`, the wait for the server. `null` when nothing is being published.
   */
  readonly phase = computed<PublishPhase | null>(() => {
    if (!this.submitting()) return null;
    const progress = this.progress();
    const bodySent = !!progress && progress.total > 0 && progress.sent >= progress.total;
    return bodySent ? 'processing' : 'uploading';
  });
  readonly phaseLabel = computed(() =>
    this.phase() === 'processing'
      ? 'Procesando en el servidor…'
      : `Subiendo fotos… ${this.percent()} %`
  );

  /**
   * Whether the person declared the photos are theirs and show nobody. Only
   * their tick on the checkbox sets it, and publishing needs it.
   */
  readonly declaredRights = signal(false);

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
   * Which position request is the current one. A newer request or emptying the
   * form supersedes the ones in flight: their answers are dropped.
   */
  private locationRequest = 0;
  /**
   * Counts the person's choices on the map. A reading asked for before the last
   * one is still shown as the device's position, but no longer moves the map.
   */
  private choices = 0;

  /** What still has to be in before sending, in the order the form shows it. */
  readonly missing = computed(() => {
    const missing: string[] = [];
    if (this.photos().length === 0) missing.push('al menos una foto');
    if (!this.categoryId()) missing.push('la categoría');
    if (!this.confirmed()) missing.push('la ubicación');
    if (!this.declaredRights()) missing.push('la declaración de derechos');
    return missing;
  });

  readonly canSubmit = computed(
    () =>
      this.missing().length === 0 &&
      this.reducing() === 0 &&
      !this.checkingApi() &&
      !this.apiUnchecked() &&
      !this.submitting()
  );

  constructor() {
    addIcons({ cameraOutline, imagesOutline, locationOutline, closeOutline, arrowBackOutline });
  }

  ngOnInit(): void {
    void this.loadCategories();
    void this.checkApi();
  }

  /**
   * Ionic keeps the page alive after leaving it: coming back to the location
   * step with no position (the person may have just switched location on) reads
   * it again.
   */
  ionViewWillEnter(): void {
    // The server may have changed since: updated, rolled back, or another one.
    void this.checkApi();
    if (this.step() === 2) this.locateIfUnknown();
    this.backButton ??= this.platform.backButton.subscribeWithPriority(10, (processNextHandler) => {
      if (!this.submitting()) return processNextHandler();
      // A tab root has no history to pop: the hardware back button never reaches
      // the router, so the exit guard would not see it. Leaving goes through the router.
      void this.leave();
    });
  }

  ionViewWillLeave(): void {
    this.backButton?.unsubscribe();
    this.backButton = undefined;
  }

  /**
   * A failed check is judged by the last valid answer of this server, also from
   * before a restart. Never known to have `alta-v1`, it is the previous API.
   */
  async checkApi(): Promise<void> {
    if (this.checkingApi()) return;
    this.checkingApi.set(true);
    try {
      const answer = await this.submissions.supportsAltaV1();
      this.lastAnswer = answer;
      this.altaV1.set(answer);
      this.apiUnchecked.set(false);
      // Not kept: this session still has it.
      await this.altaV1Store.set(answer).catch(() => undefined);
    } catch {
      const announced =
        (this.lastAnswer ?? await this.altaV1Store.get().catch(() => null)) === true;
      this.altaV1.set(announced);
      this.apiUnchecked.set(announced);
    } finally {
      this.checkingApi.set(false);
    }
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
    if (this.step() === 2) this.locateIfUnknown();
  }

  capture(): Promise<void> {
    return this.addFrom((onReducing) => this.camera.capturePhotos(onReducing));
  }

  pickFromGallery(): Promise<void> {
    return this.addFrom((onReducing) => this.camera.pickFromGallery(onReducing));
  }

  /** Camera and gallery feed the same selection, under the same limits. */
  private async addFrom(
    source: (onReducing: () => void) => Promise<CapturedPhoto[]>
  ): Promise<void> {
    this.photosError.set(null);
    this.error.set(null);
    const form = this.formNumber;
    let reducing = false;
    const onReducing = () => {
      if (reducing || form !== this.formNumber) return;
      reducing = true;
      this.reducing.update((n) => n + 1);
    };

    let captured: CapturedPhoto[] = [];
    let reductionFailure: string | null = null;
    let failure: string | null = null;
    try {
      captured = await source(onReducing);
    } catch (err) {
      if (err instanceof PhotoReductionError) {
        captured = err.reduced;
        reductionFailure = err.message;
      } else {
        failure = err instanceof Error ? err.message : 'No se pudo añadir la foto.';
      }
    }

    // Emptied meanwhile: none of this belongs to the graffiti now on screen.
    if (form !== this.formNumber) {
      captured.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return;
    }
    if (reducing) this.reducing.update((n) => n - 1);
    if (failure) {
      this.error.set(failure);
      return;
    }
    this.addPhotos(captured);
    if (reductionFailure) {
      this.photosError.update((other) => [reductionFailure, other].filter(Boolean).join(' '));
    }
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

  /**
   * Reads the device. Unasked (`requested` false) it only places the map while
   * the person has not chosen; asked for, it moves the map there, and that
   * point has to be confirmed again.
   */
  async locate(requested = false): Promise<void> {
    const request = ++this.locationRequest;
    const choices = this.choices;
    this.locating.set(true);
    this.locationFailure.set(null);
    try {
      const position = await this.geolocation.getCurrentPosition();
      if (request !== this.locationRequest) return;
      this.deviceLocation.set(position);
      const chosen = requested
        ? choices !== this.choices
        : this.pointSource() === 'manual' || !!this.confirmed();
      if (!chosen) {
        this.mapView.set({ ...position, zoom: STREET_ZOOM });
        this.pointSource.set('device');
        this.confirmed.set(null);
      }
    } catch (err) {
      if (request !== this.locationRequest) return;
      this.locationFailure.set(err instanceof LocationError ? err.reason : 'unavailable');
    } finally {
      if (request === this.locationRequest) this.locating.set(false);
    }
  }

  /**
   * The first read, and the retry when the step is opened again. Not after a
   * denial: asking again on our own would be insisting.
   */
  private locateIfUnknown(): void {
    if (this.deviceLocation() || this.locating()) return;
    if (this.locationFailure() === 'permission_denied') return;
    void this.locate();
  }

  onMapChange({ view, moved }: MapChange): void {
    this.mapView.set(view);
    if (!moved) return;
    this.choices++;
    this.pointSource.set('manual');
    this.confirmed.set(null);
  }

  /** A searched address is the person's choice: the map goes there, to be confirmed. */
  pickAddress({ latitude, longitude }: AddressResult): void {
    this.choices++;
    this.mapView.set({ latitude, longitude, zoom: STREET_ZOOM });
    this.pointSource.set('manual');
    this.confirmed.set(null);
  }

  confirmLocation(): void {
    const source = this.pointSource();
    if (!source) return;
    const { latitude, longitude } = this.mapView();
    this.choices++;
    this.confirmed.set({ coordinates: { latitude, longitude }, source });
  }

  /** For emptying the form: nothing asked for before matters any more. */
  private dropPendingLocation(): void {
    this.locationRequest++;
    this.locating.set(false);
  }

  async submit(): Promise<void> {
    const location = this.confirmed();
    if (!this.canSubmit() || !location) return;

    this.submitting.set(true);
    this.error.set(null);
    this.photosError.set(null);
    let createdId: string;
    try {
      createdId = await this.createGraffiti.execute(
        {
          category: this.categoryId(),
          location,
          photos: this.photos(),
          declaredRights: this.declaredRights(),
          state: (this.altaV1() && this.graffitiState()) || undefined,
          artist: (this.altaV1() && this.artist()) || undefined,
        },
        (progress) => this.progress.set(progress)
      );
    } catch (err) {
      this.endUpload();
      await this.fail(err);
      return;
    }
    // Published. The upload is over before leaving, so the exit guard does not
    // ask. This same instance is what the next new graffiti opens on.
    this.endUpload();
    this.reset();
    if (this.onForm) {
      // Still on the form: the feed opens with the new graffiti first and says so.
      void this.router.navigate(['/tabs/catalog'], { state: { createdId } });
      return;
    }
    // Elsewhere, the person is not taken away: the feed takes the publication
    // (now if it is on screen, else on the next visit) and gives the notice there.
    this.pendingPublication.mark();
  }

  /** The upload is over, whatever its answer. */
  private endUpload(): void {
    this.submitting.set(false);
    this.progress.set(null);
  }

  /** What the person is told when the upload is refused or lost. The selection stays. */
  private async fail(err: unknown): Promise<void> {
    if (err instanceof UnauthorizedError) {
      // Dead session: tear down auth and send the user to login to re-auth.
      await this.showToast('Tu sesión expiró. Iniciá sesión de nuevo.');
      await this.auth.forceLogout();
      return;
    }
    // The server said what is wrong with it, and the person corrects that, not the whole form.
    // Said on the form, or as a notice when the person has gone: the form keeps it either way.
    if (err instanceof ValidationError || err instanceof PayloadTooLargeError) {
      this.photosError.set(err.message);
      await this.noticeIfAway(err.message);
      return;
    }
    const message = err instanceof Error ? err.message : 'No se pudo crear el graffiti.';
    this.error.set(message);
    await this.noticeIfAway(message);
  }

  /** Whether the person is still on the form (its tab and its steps), not elsewhere in the app. */
  private get onForm(): boolean {
    return this.router.url.startsWith('/tabs/submit');
  }

  /** A failure the person cannot see on the form, because they have gone: a notice says it. */
  private async noticeIfAway(message: string): Promise<void> {
    if (!this.onForm) await this.showToast(message);
  }

  /** Back to the empty form, releasing the previews. */
  private reset(): void {
    this.formNumber++;
    this.reducing.set(0);
    this.photos().forEach((p) => URL.revokeObjectURL(p.previewUrl));
    this.photos.set([]);
    this.categoryId.set('');
    this.graffitiState.set(null);
    this.artist.set(null);
    this.declaredRights.set(false);
    this.step.set(1);
    this.dropPendingLocation();
    this.deviceLocation.set(null);
    this.mapView.set(DEFAULT_VIEW);
    this.pointSource.set(null);
    this.confirmed.set(null);
    this.locationFailure.set(null);
    this.photosError.set(null);
    this.error.set(null);
  }

  /** A notice of failure: the form only shows notices for what went wrong. */
  private async showToast(message: string): Promise<void> {
    const toast = await this.toast.create({ message, color: 'danger', duration: 2500 });
    await toast.present();
  }
}

function formatMb(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}
