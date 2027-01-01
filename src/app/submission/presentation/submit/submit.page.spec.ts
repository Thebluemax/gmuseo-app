import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { Platform, ToastController } from '@ionic/angular/standalone';

import { SubmitPage } from './submit.page';
import { SEARCH_DELAY_MS } from '../artist-picker/artist-picker.component';
import { MAP_TILES } from '../location-map/map-tiles';
import { provideHttpClient } from '@angular/common/http';
import { HttpSubmissionRepository } from '../../infrastructure/http-submission.repository';
import { UPLOAD_REQUEST } from '../../infrastructure/upload-request';
import { API_BASE_URL } from '../../../shared/infrastructure/api.config';
import { SecureTokenStorage } from '../../../auth/domain/token-storage';
import { LocationMapComponent } from '../location-map/location-map.component';
import { By } from '@angular/platform-browser';
import { CameraPort } from '../../domain/ports/camera.port';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Coordinates, LocationError, LocationFailure } from '../../../shared/domain/geolocation.model';
import { AltaV1Store } from '../../domain/alta-v1.store';
import { SubmissionRepository, UploadProgressListener } from '../../domain/submission.repository';
import {
  Artist, CapturedPhoto, NewGraffiti,
  AddressResult, AddressSearchError, NetworkError, PayloadTooLargeError,  PhotoReductionError, UnauthorizedError, UPLOAD_LIMITS, ValidationError,
} from '../../domain/models/submission.model';
import { CategoryRepository } from '../../../catalog/domain/category.repository';
import { Category } from '../../../catalog/domain/category.model';
import { AuthService } from '../../../auth/application/auth.service';
import { PendingPublicationService } from '../../application/pending-publication.service';

const CATEGORIES: Category[] = [
  { id: 'a20c46cf-596c-4481-a214-ec3f025b83a8', name: 'Muralismo', description: '' },
  { id: 'a20c46cf-6b0e-4c2a-9a1d-1f2e3d4c5b6a', name: 'Stencil', description: '' },
];

const HERE: Coordinates = { latitude: 41.38745, longitude: 2.16862 };
const THERE: Coordinates = { latitude: 40.41678, longitude: -3.70379 };

function photo(n: number, bytes = 1024): CapturedPhoto {
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }),
    previewUrl: `blob:test/photo-${n}`,
    fileName: `photo-${n}.jpg`,
  };
}

/** Hands over whatever the test queued, one call at a time. */
class FakeCamera extends CameraPort {
  queue: CapturedPhoto[][] = [];

  /** When set, the next capture fails with it. */
  failure: Error | null = null;

  gallery: CapturedPhoto[][] = [];

  pickFromGallery(): Promise<CapturedPhoto[]> {
    return Promise.resolve(this.gallery.shift() ?? []);
  }

  /** When set, a capture stays reducing until the test hands over its photos. */
  held = false;
  /** The person has not chosen yet: the dialog is open and nothing is reducing. */
  choosing = false;
  pending: ((photos: CapturedPhoto[]) => void)[] = [];

  capturePhotos(onReducing?: () => void): Promise<CapturedPhoto[]> {
    if (this.held) {
      if (!this.choosing) onReducing?.();
      return new Promise((resolve) => this.pending.push(resolve));
    }
    if (this.failure) return Promise.reject(this.failure);
    return Promise.resolve(this.queue.shift() ?? []);
  }
}

/** Answers with a position or with the failure the test set, per call. */
class FakeGeolocation extends GeolocationPort {
  failure: LocationFailure | null = null;
  calls = 0;

  /** When set, requests stay unanswered until the test resolves them, in any order. */
  held = false;
  pending: ((position: Coordinates) => void)[] = [];
  /** Fails the held request at the same index as in `pending`. */
  failing: ((error: LocationError) => void)[] = [];

  getCurrentPosition(): Promise<Coordinates> {
    this.calls++;
    if (this.held) {
      return new Promise((resolve, reject) => {
        this.pending.push(resolve);
        this.failing.push(reject);
      });
    }
    if (this.failure) return Promise.reject(new LocationError(this.failure));
    return Promise.resolve(HERE);
  }
}

class FakeSubmissionRepository extends SubmissionRepository {
  failure: Error | null = null;
  sent: { graffiti: NewGraffiti; files: Blob[] }[] = [];

  onProgress?: UploadProgressListener;

  create(
    graffiti: NewGraffiti, files: Blob[], onProgress?: UploadProgressListener
  ): Promise<string> {
    this.onProgress = onProgress;
    this.sent.push({ graffiti, files });
    if (this.failure) return Promise.reject(this.failure);
    return Promise.resolve('a20c46cf-836b-42d8-9a96-67189aa8490f');
  }

  altaV1 = true;
  versionFailure: Error | null = null;
  versionChecks = 0;

  /** When set, the check stays unanswered until the test answers it. */
  versionHeld = false;
  answerVersion: (altaV1: boolean) => void = () => {};

  supportsAltaV1(): Promise<boolean> {
    this.versionChecks++;
    if (this.versionHeld) return new Promise((resolve) => (this.answerVersion = resolve));
    if (this.versionFailure) return Promise.reject(this.versionFailure);
    return Promise.resolve(this.altaV1);
  }

  places: AddressResult[] = [];
  addressFailure: Error | null = null;

  searchAddress(): Promise<AddressResult[]> {
    if (this.addressFailure) return Promise.reject(this.addressFailure);
    return Promise.resolve(this.places);
  }

  catalogue: Artist[] = [];

  searchArtists(): Promise<Artist[]> {
    return Promise.resolve(this.catalogue);
  }
}

/** What the device keeps between restarts. */
class FakeAltaV1Store extends AltaV1Store {
  saved: boolean | null = null;

  get(): Promise<boolean | null> {
    return Promise.resolve(this.saved);
  }

  set(announced: boolean): Promise<void> {
    this.saved = announced;
    return Promise.resolve();
  }
}

class FakeCategoryRepository extends CategoryRepository {
  failure: Error | null = null;
  calls = 0;

  getList(): Promise<Category[]> {
    this.calls++;
    if (this.failure) return Promise.reject(this.failure);
    return Promise.resolve(CATEGORIES);
  }

  getById(id: string): Promise<Category> {
    return Promise.resolve(CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0]);
  }

  getCoverImage(): Promise<string | null> {
    return Promise.resolve(null);
  }
}

describe('SubmitPage', () => {
  let fixture: ComponentFixture<SubmitPage>;
  let page: SubmitPage;
  let el: HTMLElement;
  let camera: FakeCamera;
  let geolocation: FakeGeolocation;
  let submissions: FakeSubmissionRepository;
  let categories: FakeCategoryRepository;
  let store: FakeAltaV1Store;
  let forceLogout: jasmine.Spy;

  beforeEach(async () => {
    camera = new FakeCamera();
    geolocation = new FakeGeolocation();
    submissions = new FakeSubmissionRepository();
    categories = new FakeCategoryRepository();
    store = new FakeAltaV1Store();
    forceLogout = jasmine.createSpy('forceLogout').and.resolveTo();
    spyOn(URL, 'revokeObjectURL');

    await TestBed.configureTestingModule({
      imports: [SubmitPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: CameraPort, useValue: camera },
        { provide: GeolocationPort, useValue: geolocation },
        { provide: MAP_TILES, useValue: { url: 'data:,', attribution: 'OpenStreetMap' } },
        { provide: SubmissionRepository, useValue: submissions },
        { provide: AltaV1Store, useValue: store },
        { provide: CategoryRepository, useValue: categories },
        { provide: AuthService, useValue: { forceLogout } },
        {
          provide: ToastController,
          useValue: { create: () => Promise.resolve({ present: () => Promise.resolve() }) },
        },
      ],
    }).compileComponents();
  });

  async function render(): Promise<void> {
    fixture = TestBed.createComponent(SubmitPage);
    page = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function takePhotos(...photos: CapturedPhoto[]): Promise<void> {
    camera.queue.push(photos);
    await page.capture();
    await settle();
  }

  function text(selector: string): string | null {
    return el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  }

  async function goTo(step: number): Promise<void> {
    page.goTo(step);
    await settle();
  }

  /** The person goes to the map and confirms the point it shows. */
  async function confirmLocation(): Promise<void> {
    await goTo(2);
    (el.querySelector('.submit__confirm') as HTMLElement).click();
    await settle();
  }

  /** The person ticks, or unticks, the declaration on the last step. */
  async function declare(checked = true): Promise<void> {
    await goTo(3);
    el.querySelector('.submit__declaration')!
      .dispatchEvent(new CustomEvent('ionChange', { detail: { checked } }));
    await settle();
  }

  function confirmButton(): HTMLIonButtonElement {
    return el.querySelector('.submit__confirm') as HTMLIonButtonElement;
  }

  /** What the map reports when the person drags it to `to`. */
  async function moveMap(to: Coordinates): Promise<void> {
    page.onMapChange({ view: { ...to, zoom: 17 }, moved: true });
    await settle();
  }

  function submitButton(): HTMLElement {
    return Array.from(el.querySelectorAll('ion-button')).find(
      (b) => b.textContent?.trim() === 'Publicar'
    ) as HTMLElement;
  }

  describe('the fields', () => {
    /** Title, description, latitude and longitude are not this form's business. */
    it('shows the category and the artist, and no description or coordinates', async () => {
      await render();
      await goTo(3);

      expect(el.querySelector('ion-select[label="Categoría"]')).not.toBeNull();
      expect(el.querySelector('ion-select[label="Artista"]')).toBeNull();
      expect(el.querySelector('ion-textarea')).toBeNull();
      expect(el.querySelector('ion-toggle')).toBeNull();
      expect(Array.from(el.querySelectorAll('ion-input')).map((i) => (i as HTMLIonInputElement).label))
        .toEqual(['Artista (opcional)']);
    });

    it('does not preselect a category on the person\'s behalf', async () => {
      await render();

      expect(page.categoryId()).toBe('');
    });
  });

  describe('what is missing', () => {
    it('is disabled and says a photo is missing when there is none', async () => {
      await render();
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      await goTo(3);

      expect(page.canSubmit()).toBeFalse();
      expect(submitButton().hasAttribute('disabled')).toBeTrue();
      expect(text('.submit__missing')).toBe('Falta: al menos una foto.');
    });

    it('is disabled and says the category is missing when photos are chosen but no category', async () => {
      await render();
      await takePhotos(photo(1));
      await confirmLocation();
      await declare();
      await goTo(3);

      expect(page.canSubmit()).toBeFalse();
      expect(text('.submit__missing')).toBe('Falta: la categoría.');
    });

    it('is disabled and says the location is missing when the device gave none', async () => {
      geolocation.failure = 'timeout';
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await declare();

      expect(page.canSubmit()).toBeFalse();
      expect(text('.submit__missing')).toBe('Falta: la ubicación.');
    });

    it('is enabled once a photo, a category, the position and the declaration are all in', async () => {
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      await goTo(3);

      expect(page.canSubmit()).toBeTrue();
      expect(el.querySelector('.submit__missing')).toBeNull();
    });
  });

  describe('the declaration of rights', () => {
    function checkbox(): HTMLIonCheckboxElement {
      return el.querySelector('.submit__declaration') as HTMLIonCheckboxElement;
    }

    async function allButTheDeclaration(): Promise<void> {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await goTo(3);
    }

    it('shows the approved text, unticked', async () => {
      await allButTheDeclaration();

      expect(checkbox().textContent?.trim())
        .toBe('Confirmo que las fotos son mías y no muestran a personas reconocibles.');
      expect(checkbox().checked).toBeFalse();
      expect(page.declaredRights()).toBeFalse();
    });

    it('blocks publishing and says so while it is not ticked', async () => {
      await allButTheDeclaration();

      expect(text('.submit__missing')).toBe('Falta: la declaración de derechos.');
      expect((submitButton() as HTMLIonButtonElement).disabled).toBeTrue();
      await page.submit();
      expect(submissions.sent.length).toBe(0);
    });

    it('is blocked again when the tick is taken back', async () => {
      await allButTheDeclaration();
      await declare();
      expect(page.canSubmit()).toBeTrue();

      await declare(false);

      expect(page.canSubmit()).toBeFalse();
    });

    it('is sent once the person ticks it', async () => {
      await allButTheDeclaration();
      await declare();

      await page.submit();

      expect(submissions.sent[0].graffiti.declaredRights).toBeTrue();
    });

    it('starts unticked again for the next graffiti', async () => {
      await allButTheDeclaration();
      await declare();

      await page.submit();

      expect(page.declaredRights()).toBeFalse();
    });
  });

  describe('location failures', () => {
    async function failWith(failure: LocationFailure): Promise<void> {
      geolocation.failure = failure;
      await render();
      await goTo(2);
    }

    it('explains a denied permission, without insisting on it', async () => {
      await failWith('permission_denied');

      expect(text('.submit__location-error')).toContain('permiso de ubicación está denegado');
      expect(text('.submit__location-error')).toContain('a mano');

      await goTo(1);
      await goTo(2);
      page.ionViewWillEnter();
      await settle();

      expect(geolocation.calls).toBe(1);
    });

    it('asks to switch location on when the service is off, not for the permission', async () => {
      await failWith('unavailable');

      expect(text('.submit__location-error')).toContain('está desactivada');
      expect(text('.submit__location-error')).toContain('a mano');
      expect(text('.submit__location-error')).not.toContain('permiso');
    });

    it('offers to try again or pick by hand when no fix arrived in time', async () => {
      await failWith('timeout');

      expect(text('.submit__location-error')).toContain('a tiempo');
      expect(text('.submit__use-device')).toBe('Usar mi posición actual');
    });

    it('lets the person pick the place by hand', async () => {
      await failWith('permission_denied');

      await moveMap(THERE);
      await confirmLocation();

      expect(page.confirmed()).toEqual({ coordinates: THERE, source: 'manual' });
    });

    /** The retry is about the position only: nothing already chosen is touched. */
    it('keeps the photos and the category across a retry that then succeeds', async () => {
      await failWith('timeout');
      await takePhotos(photo(1), photo(2));
      page.categoryId.set(CATEGORIES[1].id);
      await settle();

      geolocation.failure = null;
      (el.querySelector('.submit__use-device') as HTMLElement).click();
      await settle();

      expect(page.mapView()).toEqual({ ...HERE, zoom: 17 });
      expect(page.photos().length).toBe(2);
      expect(page.categoryId()).toBe(CATEGORIES[1].id);
      expect(el.querySelector('.submit__location-error')).toBeNull();
    });
  });

  describe('the location step', () => {
    it('cannot confirm the default centre of a map nobody has moved', async () => {
      geolocation.failure = 'unavailable';
      await render();
      await goTo(2);

      expect(confirmButton().disabled).toBeTrue();
      page.confirmLocation();
      expect(page.confirmed()).toBeNull();
    });

    it('fixes nothing until the button is pressed', async () => {
      await render();
      await goTo(2);
      expect(confirmButton().disabled).toBeFalse();
      expect(page.confirmed()).toBeNull();

      await goTo(3);
      expect(text('.submit__missing')).toContain('la ubicación');
    });

    it('confirms the position read from the device as `device`', async () => {
      await render();
      await confirmLocation();

      expect(page.confirmed()).toEqual({ coordinates: HERE, source: 'device' });
      expect(text('.submit__location-ok')).toBe('Ubicación confirmada');
    });

    it('asks to confirm again after a move, and then it is `manual`', async () => {
      await render();
      await confirmLocation();

      await moveMap(THERE);
      expect(page.confirmed()).toBeNull();

      await confirmLocation();
      expect(page.confirmed()).toEqual({ coordinates: THERE, source: 'manual' });
    });

    it('keeps a confirmed point as `device` through a zoom', async () => {
      await render();
      await confirmLocation();

      page.onMapChange({ view: { ...HERE, zoom: 12 }, moved: false });

      expect(page.confirmed()).toEqual({ coordinates: HERE, source: 'device' });
    });

    it('goes back to `device` when the person asks for their position', async () => {
      await render();
      await goTo(2);
      await moveMap(THERE);
      await confirmLocation();

      (el.querySelector('.submit__use-device') as HTMLElement).click();
      await settle();
      expect(page.confirmed()).toBeNull();
      expect(page.mapView()).toEqual({ ...HERE, zoom: 17 });

      await confirmLocation();
      expect(page.confirmed()).toEqual({ coordinates: HERE, source: 'device' });
    });

    it('is not overwritten by a late reading of the device', async () => {
      geolocation.held = true;
      await render();
      await goTo(2);

      await moveMap(THERE);
      geolocation.pending[0](HERE);
      await settle();

      expect(page.mapView()).toEqual({ ...THERE, zoom: 17 });
      expect(page.pointSource()).toBe('manual');
      expect(page.deviceLocation()).toEqual(HERE);
      expect(page.locating()).toBeFalse();
    });

    it('still paints the device when the point was confirmed before the first reading', async () => {
      geolocation.held = true;
      await render();
      await goTo(2);

      await moveMap(THERE);
      page.confirmLocation();
      geolocation.pending[0](HERE);
      await settle();

      expect(page.deviceLocation()).toEqual(HERE);
      expect(el.querySelector('.map__device')).not.toBeNull();
      expect(page.confirmed()).toEqual({ coordinates: THERE, source: 'manual' });
    });

    it('does not move the map to a requested position once the person has moved it', async () => {
      await render();
      await goTo(2);
      geolocation.held = true;
      void page.locate(true);

      await moveMap(THERE);
      geolocation.pending[0](HERE);
      await settle();

      expect(page.mapView()).toEqual({ ...THERE, zoom: 17 });
      expect(page.pointSource()).toBe('manual');
    });

    it('is not touched by adding a photo or changing step', async () => {
      await render();
      await goTo(2);
      await moveMap(THERE);
      await confirmLocation();

      await takePhotos(photo(1));
      await goTo(3);
      await goTo(2);

      expect(page.confirmed()).toEqual({ coordinates: THERE, source: 'manual' });
      expect(geolocation.calls).toBe(1);
    });
  });

  describe('the address search', () => {
    const PLACE = { label: 'Puerta del Sol, Madrid', ...THERE };

    async function search(): Promise<void> {
      el.querySelector('.address__query')!
        .dispatchEvent(new CustomEvent('ionInput', { detail: { value: 'Sol' } }));
      await settle();
      (el.querySelector('.address__search') as HTMLElement).click();
      await settle();
    }

    it('is not offered to the previous API', async () => {
      submissions.altaV1 = false;
      await render();
      await goTo(2);

      expect(el.querySelector('gm-address-search')).toBeNull();
    });

    it('moves the map to the chosen result, to be confirmed as `manual`', async () => {
      submissions.places = [PLACE];
      await render();
      await confirmLocation();
      await search();

      (el.querySelector('.address__result') as HTMLElement).click();
      await settle();
      expect(page.mapView()).toEqual({ ...THERE, zoom: 17 });
      expect(page.confirmed()).toBeNull();

      await confirmLocation();
      expect(page.confirmed()).toEqual({ coordinates: THERE, source: 'manual' });
    });

    it('keeps the location there was when the search fails', async () => {
      submissions.addressFailure = new AddressSearchError('unavailable', 5);
      await render();
      await confirmLocation();

      await search();

      expect(text('.address__error')).toContain('en 5 segundos');
      expect(page.confirmed()).toEqual({ coordinates: HERE, source: 'device' });
    });
  });

  describe('a position still on its way', () => {
    async function onTheMap(): Promise<void> {
      await render();
      await goTo(2);
      geolocation.held = true;
    }

    it('is not taken from an older request answering first', async () => {
      await onTheMap();
      void page.locate(true);
      void page.locate(true);

      geolocation.pending[0](THERE);
      await settle();
      expect(page.locating()).toBeTrue();
      expect(page.deviceLocation()).toEqual(HERE);

      geolocation.pending[1](THERE);
      await settle();
      expect(page.deviceLocation()).toEqual(THERE);
    });

    it('keeps the newer position when an older request fails late', async () => {
      await onTheMap();
      void page.locate(true);
      void page.locate(true);

      geolocation.pending[1](THERE);
      await settle();
      geolocation.failing[0](new LocationError('timeout'));
      await settle();

      expect(page.deviceLocation()).toEqual(THERE);
      expect(page.locationFailure()).toBeNull();
    });

    it('is not written into the form emptied by a publish meanwhile', async () => {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      let finish!: (id: string) => void;
      spyOn(submissions, 'create').and.returnValue(new Promise((resolve) => (finish = resolve)));
      const publishing = page.submit();
      geolocation.held = true;
      void page.locate();

      finish('new-id');
      await publishing;
      geolocation.pending[0](THERE);
      await settle();

      expect(page.deviceLocation()).toBeNull();
      expect(page.confirmed()).toBeNull();
      expect(page.locating()).toBeFalse();
    });
  });

  describe('the three steps', () => {
    function shown(): string | null {
      return text('.submit__step');
    }

    async function click(selector: string): Promise<void> {
      (el.querySelector(selector) as HTMLElement).click();
      await settle();
    }

    it('goes through photos, location and publication, in that order', async () => {
      await render();
      expect(shown()).toBe('Paso 1 de 3: Fotos');
      expect(el.querySelector('.submit__previous')).toBeNull();
      expect(submitButton()).toBeUndefined();

      await click('.submit__next');
      expect(shown()).toBe('Paso 2 de 3: Ubicación');

      await click('.submit__next');
      expect(shown()).toBe('Paso 3 de 3: Publicación');
      expect(el.querySelector('.submit__next')).toBeNull();
      expect(submitButton()).not.toBeUndefined();
    });

    it('keeps what was chosen when going back', async () => {
      await render();
      await takePhotos(photo(1), photo(2));
      await confirmLocation();
      await goTo(3);
      page.categoryId.set(CATEGORIES[1].id);
      await settle();

      await click('.submit__previous');
      await click('.topbar__back');

      expect(shown()).toBe('Paso 1 de 3: Fotos');
      expect(el.querySelectorAll('.thumb__img').length).toBe(2);

      await goTo(3);
      expect((el.querySelector('ion-select[label="Categoría"]') as HTMLIonSelectElement).value).toBe(CATEGORIES[1].id);
      expect(page.mapView()).toEqual({ ...HERE, zoom: 17 });
    });
  });

  describe('against the previous API', () => {
    async function filled(): Promise<void> {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      await goTo(3);
    }

    it('does not offer the state, and publishes without it or an artist', async () => {
      submissions.altaV1 = false;
      await filled();

      expect(el.querySelector('.submit__state')).toBeNull();
      expect(page.canSubmit()).toBeTrue();
      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBeUndefined();
      expect(submissions.sent[0].graffiti.artistId).toBeUndefined();
    });

    it('drops a chosen state when the server stopped announcing alta-v1', async () => {
      await filled();
      page.graffitiState.set('covered');
      submissions.altaV1 = false;

      page.ionViewWillEnter();
      await settle();
      expect(el.querySelector('.submit__state')).toBeNull();
      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBeUndefined();
    });

    it('publishes when the server could never be asked, with no state or artist', async () => {
      submissions.versionFailure = new Error('down');
      await filled();

      expect(el.querySelector('.submit__api-error')).toBeNull();
      expect(el.querySelector('.submit__state')).toBeNull();
      expect(el.querySelector('gm-artist-picker')).toBeNull();
      page.graffitiState.set('covered');
      page.artist.set({ name: 'Nueva' });
      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBeUndefined();
      expect(submissions.sent[0].graffiti.artistName).toBeUndefined();
      expect(store.saved).toBeNull();
    });

    it('keeps the last valid answer, which a failed check does not change', async () => {
      await filled();
      expect(store.saved).toBeTrue();

      submissions.versionFailure = new Error('down');
      page.ionViewWillEnter();
      await settle();

      expect(store.saved).toBeTrue();
    });

    it('after a restart, shows state and artist and blocks until a retry succeeds', async () => {
      store.saved = true;
      submissions.versionFailure = new Error('down');
      await filled();

      expect(el.querySelector('.submit__state')).not.toBeNull();
      expect(el.querySelector('gm-artist-picker')).not.toBeNull();
      expect(el.querySelector('.submit__api-error')).not.toBeNull();
      page.graffitiState.set('covered');
      await page.submit();
      expect(submissions.sent.length).toBe(0);

      submissions.versionFailure = null;
      (el.querySelector('.submit__api-error ion-button') as HTMLElement).click();
      await settle();
      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBe('covered');
    });

    it('does not block when the last valid answer had no alta-v1', async () => {
      store.saved = false;
      submissions.versionFailure = new Error('down');
      await filled();

      expect(el.querySelector('.submit__state')).toBeNull();
      expect(el.querySelector('.submit__api-error')).toBeNull();
      expect(page.canSubmit()).toBeTrue();
    });

    it('lifts the block for good once a rollback answers without alta-v1', async () => {
      store.saved = true;
      submissions.altaV1 = false;
      await filled();
      expect(store.saved).toBeFalse();

      submissions.versionFailure = new Error('down');
      page.ionViewWillEnter();
      await settle();

      expect(page.canSubmit()).toBeTrue();
    });

    it('warns and blocks publishing when it can no longer be asked, until it answers', async () => {
      await filled();
      page.graffitiState.set('covered');
      page.artist.set({ name: 'Nueva' });
      submissions.versionFailure = new Error('down');

      page.ionViewWillEnter();
      await settle();

      expect(text('.submit__api-error ion-note')).toBe(
        'No hemos podido comprobar la versión del servidor. Reintenta.'
      );
      expect(text('.submit__api-error ion-button')).toBe('Reintentar');
      expect((submitButton() as HTMLIonButtonElement).disabled).toBeTrue();
      await page.submit();
      expect(submissions.sent.length).toBe(0);

      submissions.versionFailure = null;
      (el.querySelector('.submit__api-error ion-button') as HTMLElement).click();
      await settle();
      expect(el.querySelector('.submit__api-error')).toBeNull();
      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBe('covered');
      expect(submissions.sent[0].graffiti.artistName).toBe('Nueva');
    });

    /** A check that ran out of time must not leave the next one unasked. */
    it('asks again after a check that failed', async () => {
      submissions.versionFailure = new Error('timeout');
      await filled();
      const before = submissions.versionChecks;
      submissions.versionFailure = null;

      page.ionViewWillEnter();
      await settle();

      expect(submissions.versionChecks).toBe(before + 1);
      expect(el.querySelector('.submit__state')).not.toBeNull();
    });

    it('offers it once the server announces alta-v1', async () => {
      submissions.altaV1 = false;
      await filled();
      submissions.altaV1 = true;

      page.ionViewWillEnter();
      await settle();

      expect(el.querySelector('.submit__state')).not.toBeNull();
    });
  });

  describe('while the server version is being checked', () => {
    it('holds publishing and says so until the answer arrives', async () => {
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      submissions.versionHeld = true;
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      await page.submit();
      await settle();

      expect(submissions.sent.length).toBe(0);
      expect((el.querySelector('.submit__publish') as HTMLIonButtonElement).disabled).toBeTrue();
      expect(text('.submit__api-checking')).toBe('Comprobando la versión del servidor…');

      submissions.answerVersion(true);
      await settle();

      expect(el.querySelector('.submit__api-checking')).toBeNull();
      await page.submit();
      expect(submissions.sent.length).toBe(1);
    });

    it('holds publishing and says so during a retry too', async () => {
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      store.saved = true;
      submissions.versionFailure = new Error('down');
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      submissions.versionFailure = null;
      submissions.versionHeld = true;
      (el.querySelector('.submit__api-error ion-button') as HTMLElement).click();
      await settle();
      await page.submit();

      expect(submissions.sent.length).toBe(0);
      expect((el.querySelector('.submit__publish') as HTMLIonButtonElement).disabled).toBeTrue();
      expect(text('.submit__api-checking')).toBe('Comprobando la versión del servidor…');
      expect(el.querySelector('.submit__api-error')).toBeNull();

      submissions.answerVersion(true);
      await settle();
      await page.submit();

      expect(submissions.sent.length).toBe(1);
    });
  });

  describe('the artist', () => {
    async function filled(): Promise<void> {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
    }

    it('is offered and not required', async () => {
      await filled();

      expect(el.querySelector('gm-artist-picker')).not.toBeNull();
      expect(page.canSubmit()).toBeTrue();
      await page.submit();

      expect(submissions.sent[0].graffiti.artistId).toBeUndefined();
      expect(submissions.sent[0].graffiti.artistName).toBeUndefined();
    });

    it('is sent as `artist_id` alone when picked from the catalogue', async () => {
      await filled();
      page.artist.set({ id: 'a1', name: 'Tinte Fino' });

      await page.submit();

      expect(submissions.sent[0].graffiti.artistId).toBe('a1');
      expect(submissions.sent[0].graffiti.artistName).toBeUndefined();
    });

    it('is sent by name, in the same request, when it is new', async () => {
      await filled();
      page.artist.set({ name: 'Nueva' });

      await page.submit();

      expect(submissions.sent.length).toBe(1);
      expect(submissions.sent[0].graffiti.artistName).toBe('Nueva');
      expect(submissions.sent[0].graffiti.artistId).toBeUndefined();
    });

    it('stays chosen across steps and after a publish that fails', async () => {
      await filled();
      page.artist.set({ name: 'Nueva' });
      submissions.failure = new Error('boom');

      await goTo(1);
      await goTo(3);
      await page.submit();
      await settle();

      expect(text('.artist__chosen')).toContain('Nueva');
      expect(page.canSubmit()).toBeTrue();
    });

    describe('chosen in the picker', () => {
      /** Typing and the pause after it, on the real input inside the page. */
      async function type(value: string): Promise<void> {
        el.querySelector('.artist__search')!
          .dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
        await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS + 30));
        await settle();
      }

      async function pickAndPublish(selector: string, typed: string): Promise<void> {
        submissions.catalogue = [{ id: 'a1', name: 'Tinte Fino' }];
        await filled();
        await type(typed);
        (el.querySelector(selector) as HTMLElement).click();
        await settle();
        await page.submit();
      }

      it('reaches the request as the `artist_id` of the suggestion', async () => {
        await pickAndPublish('.artist__suggestion', 'tinte');

        expect(submissions.sent[0].graffiti.artistId).toBe('a1');
        expect(submissions.sent[0].graffiti.artistName).toBeUndefined();
      });

      it('reaches the request as the `artist_name` of a new one', async () => {
        await pickAndPublish('.artist__create', 'Nueva');

        expect(submissions.sent[0].graffiti.artistName).toBe('Nueva');
        expect(submissions.sent[0].graffiti.artistId).toBeUndefined();
      });
    });

    it('is neither offered nor sent to the previous API', async () => {
      submissions.altaV1 = false;
      await filled();
      page.artist.set({ name: 'Nueva' });

      expect(el.querySelector('gm-artist-picker')).toBeNull();
      await page.submit();

      expect(submissions.sent[0].graffiti.artistName).toBeUndefined();
    });
  });

  describe('the observed state', () => {
    function stateSelect(): HTMLIonSelectElement {
      return el.querySelector('.submit__state') as HTMLIonSelectElement;
    }

    async function filled(): Promise<void> {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      await goTo(3);
    }

    /** What the select emits when the person picks an option. */
    async function choose(value: string): Promise<void> {
      stateSelect().value = value;
      stateSelect().dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
      await settle();
    }

    it('offers the five states, none preselected, and is not required', async () => {
      await filled();

      expect(
        Array.from(stateSelect().querySelectorAll('ion-select-option'))
          .map((o) => [(o as HTMLIonSelectOptionElement).value, o.textContent?.trim()])
      ).toEqual([
        ['original', 'Original'],
        ['retouched', 'Retocado'],
        ['partially_covered', 'Parcialmente tapado'],
        ['covered', 'Tapado'],
        ['restored', 'Restaurado'],
      ]);
      expect(page.graffitiState()).toBeNull();
      expect(el.querySelector('.submit__clear-state')).toBeNull();
      expect(page.canSubmit()).toBeTrue();
    });

    it('sends the chosen state', async () => {
      await filled();
      await choose('covered');

      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBe('covered');
    });

    it('can be taken back, and then none is sent', async () => {
      await filled();
      await choose('covered');

      (el.querySelector('.submit__clear-state') as HTMLElement).click();
      await settle();
      await page.submit();

      expect(submissions.sent[0].graffiti.state).toBeUndefined();
    });
  });

  describe('photos still being reduced', () => {
    async function readyToPublish(): Promise<void> {
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
    }

    it('holds publishing and says so until they arrive, then sends them too', async () => {
      await readyToPublish();
      camera.held = true;
      const adding = page.capture();
      await settle();

      await page.submit();
      await settle();

      expect(submissions.sent.length).toBe(0);
      expect(page.canSubmit()).toBeFalse();
      expect(text('.submit__reducing')).toBe('Reduciendo fotos');
      expect((el.querySelector('.submit__publish') as HTMLIonButtonElement).disabled).toBeTrue();

      camera.pending[0]([photo(2)]);
      await adding;
      await settle();

      expect(el.querySelector('.submit__reducing')).toBeNull();
      await page.submit();
      expect(submissions.sent[0].files.length).toBe(2);
    });

    it('does not put into the next graffiti what arrives after publishing', async () => {
      await readyToPublish();
      camera.held = true;
      camera.choosing = true;
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const adding = page.capture();
      await page.submit();
      expect(submissions.sent.length).toBe(1);

      camera.pending[0]([photo(2)]);
      await adding;
      await settle();

      expect(page.photos()).toEqual([]);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/photo-2');
      expect(page.reducing()).toBe(0);
    });
  });

  describe('upload limits', () => {
    it('fixes six files of 4 MB each', () => {
      expect(UPLOAD_LIMITS).toEqual({ maxFiles: 6, maxBytesPerFile: 4 * 1024 * 1024 });
    });

    it('refuses a seventh photo, says how many fit, and keeps the six', async () => {
      await render();
      await takePhotos(photo(1), photo(2), photo(3), photo(4), photo(5), photo(6));
      expect(page.photos().length).toBe(6);

      await takePhotos(photo(7));

      expect(page.photos().length).toBe(6);
      expect(page.photos().map((p) => p.previewUrl)).not.toContain('blob:test/photo-7');
      expect(text('.submit__photos-error')).toContain('Caben 6 fotos como máximo');
      expect(text('.submit__photos-error')).toContain('ya hay 6 elegidas');
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/photo-7');
    });

    it('drops a photo over the size cap, names the cap, and keeps the rest', async () => {
      await render();

      await takePhotos(photo(1), photo(2, UPLOAD_LIMITS.maxBytesPerFile + 1), photo(3));

      expect(page.photos().map((p) => p.previewUrl)).toEqual(['blob:test/photo-1', 'blob:test/photo-3']);
      expect(text('.submit__photos-error')).toBe(
        'Una foto supera el máximo de 4 MB por foto y no se añadió. Elegí otra.'
      );
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/photo-2');
    });

    it('takes a photo of exactly the cap', async () => {
      await render();

      await takePhotos(photo(1, UPLOAD_LIMITS.maxBytesPerFile));

      expect(page.photos().length).toBe(1);
      expect(el.querySelector('.submit__photos-error')).toBeNull();
    });
  });

  describe('a reduction that fails', () => {
    it('adds nothing, says so, asks for another and keeps the ones chosen', async () => {
      await render();
      await takePhotos(photo(1));
      camera.failure = new PhotoReductionError();

      await page.capture();
      await settle();

      expect(page.photos().map((p) => p.previewUrl)).toEqual(['blob:test/photo-1']);
      expect(text('.submit__photos-error')).toBe('No se pudo reducir una foto y no se añadió. Elegí otra.');
      expect(page.error()).toBeNull();
    });

    it('keeps the photos of the same selection that did reduce', async () => {
      await render();
      camera.failure = new PhotoReductionError(2, [photo(3)]);

      await page.capture();
      await settle();

      expect(page.photos().map((p) => p.previewUrl)).toEqual(['blob:test/photo-3']);
      expect(text('.submit__photos-error')).toContain('No se pudieron reducir 2 fotos');
    });
  });

  describe('while publishing', () => {
    it('disables the top arrow, so the step cannot change under the upload', async () => {
      // There are no routes here: leaving after a publish is not under test.
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      await goTo(3);
      let finish!: (id: string) => void;
      spyOn(submissions, 'create').and.returnValue(new Promise((resolve) => (finish = resolve)));
      const arrow = el.querySelector('.topbar__back') as HTMLButtonElement;

      const publishing = page.submit();
      await settle();
      expect(arrow.disabled).toBeTrue();
      arrow.click();
      await settle();
      expect(page.step()).toBe(3);
      expect(navigate).not.toHaveBeenCalled();

      finish('new-id');
      await publishing;
      await settle();
      expect(arrow.disabled).toBeFalse();
    });
  });

  describe('the location source that is sent', () => {
    it('is `device` once the person asks for their position again and confirms', async () => {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await goTo(2);
      await moveMap(THERE);
      await confirmLocation();

      (el.querySelector('.submit__use-device') as HTMLElement).click();
      await settle();
      await confirmLocation();
      await declare();
      await page.submit();

      expect(submissions.sent[0].graffiti.locationSource).toBe('device');
      expect(submissions.sent[0].graffiti.latitude).toBe(41.38745);
      expect(submissions.sent[0].graffiti.longitude).toBe(2.16862);
    });

    it('is `manual` when the person moved the map', async () => {
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await goTo(2);
      await moveMap(THERE);
      await confirmLocation();
      await declare();

      await page.submit();

      expect(submissions.sent[0].graffiti.locationSource).toBe('manual');
    });
  });

  async function publishing(): Promise<{ done: Promise<void>; fail: (e: Error) => void }> {
    await render();
    await takePhotos(photo(1));
    page.categoryId.set(CATEGORIES[0].id);
    await confirmLocation();
    await declare();
    await goTo(3);
    let fail!: (e: Error) => void;
    let report!: UploadProgressListener;
    spyOn(submissions, 'create').and.callFake((_g, _f, onProgress) => {
      report = onProgress!;
      return new Promise<string>((_, reject) => (fail = reject));
    });
    const done = page.submit();
    submissions.onProgress = report;
    await settle();
    return { done, fail };
  }

  describe('the progress of the upload', () => {

    function bar(): HTMLIonProgressBarElement | null {
      return el.querySelector('ion-progress-bar');
    }

    function dialog(): HTMLElement | null {
      return el.querySelector('.submit__publishing');
    }

    /** The publish button, whatever it shows: its label becomes a spinner while publishing. */
    function publishButtonDisabled(): boolean {
      return (el.querySelector('.submit__publish') as HTMLIonButtonElement).disabled;
    }

    it('opens a "Publicando…" dialog with the bar, in the uploading phase, as soon as publishing starts', async () => {
      await publishing();

      expect(dialog()).not.toBeNull();
      expect(text('#submit-publishing-title')).toBe('Publicando…');
      expect(page.phase()).toBe('uploading');
      expect(bar()!.value).toBe(0);
      expect(text('.submit__progress')).toBe('Subiendo fotos… 0 %');
    });

    it('fills the bar with the bytes sent over the total, and shows that percentage', async () => {
      await publishing();

      submissions.onProgress!({ sent: 250, total: 1000 });
      await settle();
      expect(bar()!.value).toBe(0.25);
      expect(text('.submit__progress')).toBe('Subiendo fotos… 25 %');

      // The ratio, not the absolute bytes, decides the bar.
      submissions.onProgress!({ sent: 1000, total: 4000 });
      await settle();
      expect(bar()!.value).toBe(0.25);
      expect(text('.submit__progress')).toBe('Subiendo fotos… 25 %');
    });

    it('moves to the server wait once the whole body has left, with the bar full', async () => {
      await publishing();

      submissions.onProgress!({ sent: 1000, total: 1000 });
      await settle();

      expect(page.phase()).toBe('processing');
      expect(bar()!.value).toBe(1);
      expect(text('.submit__progress')).toBe('Procesando en el servidor…');
    });

    it('keeps publishing disabled in both phases, and for the whole wait', async () => {
      await publishing();
      expect(publishButtonDisabled()).toBeTrue();

      submissions.onProgress!({ sent: 250, total: 1000 });
      await settle();
      expect(publishButtonDisabled()).toBeTrue();

      submissions.onProgress!({ sent: 1000, total: 1000 });
      await settle();
      expect(publishButtonDisabled()).toBeTrue();
    });

    it('takes the dialog and its bar away when it fails, says so and keeps what was chosen', async () => {
      const { done, fail } = await publishing();
      submissions.onProgress!({ sent: 250, total: 1000 });

      fail(new NetworkError());
      await done;
      await settle();

      expect(dialog()).toBeNull();
      expect(bar()).toBeNull();
      expect(text('.submit__error')).toContain('Revisá la conexión');
      expect(page.photos().length).toBe(1);
      expect(page.canSubmit()).toBeTrue();
    });

    it('takes the dialog away on a rejection too, with the reason and the selection', async () => {
      const { done, fail } = await publishing();
      submissions.onProgress!({ sent: 1000, total: 1000 });

      fail(new ValidationError('La foto es demasiado grande.', {}));
      await done;
      await settle();

      expect(dialog()).toBeNull();
      expect(text('.submit__photos-error')).toBe('La foto es demasiado grande.');
      expect(page.photos().length).toBe(1);
    });
  });

  describe('the hand-off to the feed after publishing', () => {
    it('leaves for the feed with the new id in the navigation state, not publishing any more', async () => {
      // The exit guard reads `submitting()` when the route is left: it must be off by then.
      let publishingWhenLeaving: boolean | undefined;
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.callFake(async () => {
        publishingWhenLeaving = page.submitting();
        return true;
      });
      spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/submit');
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      await page.submit();

      expect(navigate).toHaveBeenCalledOnceWith(
        ['/tabs/catalog'],
        { state: { createdId: 'a20c46cf-836b-42d8-9a96-67189aa8490f' } }
      );
      expect(publishingWhenLeaving).toBeFalse();
      expect(page.submitting()).toBeFalse();
    });

    it('does not take the person away when they went to another tab, and marks the feed for the notice', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const pending = TestBed.inject(PendingPublicationService);
      spyOn(pending, 'mark').and.callThrough();
      const toastCreate = spyOn(TestBed.inject(ToastController), 'create');
      spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/categories');
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      await page.submit();

      expect(navigate).not.toHaveBeenCalled();
      expect(pending.mark).toHaveBeenCalled();
      expect(toastCreate).not.toHaveBeenCalled();
      expect(page.submitting()).toBeFalse();
    });

    it('a publication that ends while the server is processing, after the person left, is marked the same way', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const pending = TestBed.inject(PendingPublicationService);
      spyOn(pending, 'mark').and.callThrough();
      spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/categories');
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      await goTo(3);
      let report!: UploadProgressListener;
      let finish!: (id: string) => void;
      spyOn(submissions, 'create').and.callFake((_g, _f, onProgress) => {
        report = onProgress!;
        return new Promise<string>((resolve) => (finish = resolve));
      });
      const publishingNow = page.submit();
      report({ sent: 1000, total: 1000 });
      await settle();
      expect(page.phase()).toBe('processing');

      finish('new-id');
      await publishingNow;

      expect(pending.mark).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
      expect(page.submitting()).toBeFalse();
    });

    describe('a failure after the person has gone', () => {
      let toastCreate: jasmine.Spy;

      beforeEach(() => {
        toastCreate = spyOn(TestBed.inject(ToastController), 'create')
          .and.resolveTo({ present: () => Promise.resolve() } as unknown as HTMLIonToastElement);
      });

      it('says the network failure in a notice, and keeps the selection and the error', async () => {
        spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/categories');
        const { done, fail } = await publishing();

        fail(new NetworkError());
        await done;
        await settle();

        expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({
          message: jasmine.stringMatching('Revisá la conexión'),
          color: 'danger',
        }));
        expect(text('.submit__error')).toContain('Revisá la conexión');
        expect(page.photos().length).toBe(1);
        expect(page.categoryId()).toBe(CATEGORIES[0].id);
      });

      it('says the server reason in a notice, and keeps the selection', async () => {
        spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/categories');
        const { done, fail } = await publishing();

        fail(new ValidationError('La foto es demasiado grande.', {}));
        await done;
        await settle();

        expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: 'La foto es demasiado grande.', color: 'danger' }));
        expect(text('.submit__photos-error')).toBe('La foto es demasiado grande.');
        expect(page.photos().length).toBe(1);
      });

      it('says the expired session in a notice, and leaves for the login', async () => {
        spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/categories');
        const { done, fail } = await publishing();

        fail(new UnauthorizedError());
        await done;
        await settle();

        expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({
          message: 'Tu sesión expiró. Iniciá sesión de nuevo.',
          color: 'danger',
        }));
        expect(forceLogout).toHaveBeenCalled();
      });

      it('shows no notice when the failure happens on the form, where it is seen', async () => {
        spyOnProperty(TestBed.inject(Router), 'url', 'get').and.returnValue('/tabs/submit');
        const { done, fail } = await publishing();

        fail(new NetworkError());
        await done;
        await settle();

        expect(toastCreate).not.toHaveBeenCalled();
        expect(text('.submit__error')).toContain('Revisá la conexión');
      });
    });

    it('stays on the form when the server refuses, and does not leave', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();
      submissions.failure = new ValidationError('Rechazado.', {});

      await page.submit();

      expect(navigate).not.toHaveBeenCalled();
      expect(page.photos().length).toBe(1);
    });

  });

  describe('the hardware back button', () => {
    let nextHandler: jasmine.Spy;

    beforeEach(() => {
      nextHandler = jasmine.createSpy('processNextHandler');
    });

    /** The press as Ionic hands it to its handlers: the one with the highest priority first. */
    function pressBack(): void {
      TestBed.inject(Platform).backButton.next({
        register: (_priority: number, handler: (next: () => void) => void) => handler(nextHandler),
      });
    }

    it('leaves through the router while the upload is under way, so the exit guard asks', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const { done, fail } = await publishing();
      page.ionViewWillEnter();
      submissions.onProgress!({ sent: 250, total: 1000 });

      pressBack();
      await settle();

      expect(navigate).toHaveBeenCalledOnceWith(['/tabs/catalog']);
      expect(nextHandler).not.toHaveBeenCalled();
      fail(new NetworkError());
      await done;
    });

    it('leaves through the router while the server is processing, too', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const { done, fail } = await publishing();
      page.ionViewWillEnter();
      submissions.onProgress!({ sent: 1000, total: 1000 });

      pressBack();
      await settle();

      expect(page.phase()).toBe('processing');
      expect(navigate).toHaveBeenCalledOnceWith(['/tabs/catalog']);
      expect(nextHandler).not.toHaveBeenCalled();
      fail(new NetworkError());
      await done;
    });

    it('lets Ionic have the press when nothing is being published', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      page.ionViewWillEnter();

      pressBack();

      expect(nextHandler).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('is not taken any more once the page is left', async () => {
      const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      const { done, fail } = await publishing();
      page.ionViewWillEnter();
      page.ionViewWillLeave();

      pressBack();

      // Nothing of this page takes the press any more: it goes on to whatever is on screen.
      expect(navigate).not.toHaveBeenCalled();
      expect(nextHandler).not.toHaveBeenCalled();
      fail(new NetworkError());
      await done;
    });
  });

  describe('a 422 from the new API', () => {
    async function rejected(field: string): Promise<void> {
      // There are no routes here: leaving after a publish is not under test.
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1), photo(2));
      page.categoryId.set(CATEGORIES[1].id);
      await goTo(2);
      await moveMap(THERE);
      await confirmLocation();
      await declare();
      page.graffitiState.set('covered');
      page.artist.set({ name: 'Nueva' });
      submissions.failure = new ValidationError(`The ${field} is invalid.`, { [field]: ['x'] });
      await page.submit();
      await goTo(3);
    }

    it('shows the reason and keeps everything chosen, without resending', async () => {
      await rejected('category');

      expect(text('.submit__photos-error')).toBe('The category is invalid.');
      expect(submissions.sent.length).toBe(1);
      expect(page.photos().length).toBe(2);
      expect(page.categoryId()).toBe(CATEGORIES[1].id);
      expect(page.confirmed()).toEqual({ coordinates: THERE, source: 'manual' });
      expect(page.graffitiState()).toBe('covered');
      expect(page.artist()).toEqual({ name: 'Nueva' });
      expect(page.declaredRights()).toBeTrue();
    });

    it('lets the person take the state off and publish again, when it is about the state', async () => {
      await rejected('state');
      submissions.failure = null;

      (el.querySelector('.submit__clear-state') as HTMLElement).click();
      await settle();
      await page.submit();

      expect(submissions.sent.length).toBe(2);
      expect(submissions.sent[1].graffiti.state).toBeUndefined();
      expect(submissions.sent[1].graffiti.artistName).toBe('Nueva');
      expect(submissions.sent[1].files.length).toBe(2);
    });
  });

  describe('the gallery', () => {
    async function pick(...photos: CapturedPhoto[]): Promise<void> {
      camera.gallery.push(photos);
      (el.querySelector('.submit__gallery') as HTMLElement).click();
      await settle();
    }

    function urls(): string[] {
      return page.photos().map((p) => p.previewUrl);
    }

    it('adds the images to the ones taken, without passing six', async () => {
      await render();
      await takePhotos(photo(1), photo(2));

      await pick(photo(3), photo(4), photo(5), photo(6), photo(7));

      expect(urls().length).toBe(6);
      expect(urls()[0]).toBe('blob:test/photo-1');
      expect(text('.submit__photos-error')).toContain('Caben 6 fotos como máximo');
      expect((el.querySelector('.submit__gallery') as HTMLIonButtonElement).disabled).toBeTrue();
    });

    it('keeps the selection, with no error, when nothing is chosen', async () => {
      await render();
      await takePhotos(photo(1));

      await pick();

      expect(urls()).toEqual(['blob:test/photo-1']);
      expect(el.querySelector('.submit__photos-error')).toBeNull();
      expect(page.error()).toBeNull();
    });

    it('marks the first image as the cover, and the next one when it is removed', async () => {
      await render();
      await pick(photo(1), photo(2));
      const covers = () => Array.from(el.querySelectorAll('.thumb'))
        .map((t) => !!t.querySelector('.thumb__cover'));
      expect(covers()).toEqual([true, false]);

      (el.querySelector('.thumb__remove') as HTMLElement).click();
      await settle();

      expect(urls()).toEqual(['blob:test/photo-2']);
      expect(covers()).toEqual([true]);
    });
  });

  describe('the order of the photos', () => {
    it('sends them as chosen, so the one left first is the cover', async () => {
      spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      await render();
      await takePhotos(photo(1, 10), photo(2, 20));
      await takePhotos(photo(3, 30));
      page.removePhoto(0);
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      await page.submit();

      expect(submissions.sent[0].files.map((f) => f.size)).toEqual([20, 30]);
    });
  });

  describe('a map whose tiles do not load', () => {
    it('says so on the location step and keeps what was chosen', async () => {
      await render();
      await takePhotos(photo(1));
      await confirmLocation();
      const map = fixture.debugElement.query(By.directive(LocationMapComponent))
        .componentInstance as LocationMapComponent;

      map.tilesFailed.set(true);
      await settle();

      expect(text('.map__error')).toContain('No se pudo cargar el mapa');
      expect(el.querySelector('.map__error ion-button')).not.toBeNull();
      expect(page.confirmed()?.coordinates).toEqual(HERE);
      expect(page.photos().length).toBe(1);
    });
  });

  describe('an upload that is aborted', () => {
    /** Through the real repository, so the XHR's `abort` is what ends it. */
    it('stops being under way, says so and can be retried', async () => {
      const xhr = {
        upload: {},
        onabort: null as (() => void) | null,
        open: () => {},
        setRequestHeader: () => {},
        send: () => {},
      };
      TestBed.configureTestingModule({
        providers: [
          HttpSubmissionRepository,
          provideHttpClient(),
          { provide: API_BASE_URL, useValue: '/api' },
          { provide: SecureTokenStorage, useValue: { getAccessToken: () => Promise.resolve(null) } },
          { provide: UPLOAD_REQUEST, useValue: () => xhr },
        ],
      });
      await render();
      const real = TestBed.inject(HttpSubmissionRepository);
      spyOn(submissions, 'create').and.callFake((g, f, p) => real.create(g, f, p));
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      const publishing = page.submit();
      await settle();
      expect(page.submitting()).toBeTrue();

      xhr.onabort!();
      await publishing;
      await settle();

      expect(page.submitting()).toBeFalse();
      expect(text('.submit__error')).toContain('No se pudo enviar');
      expect(page.canSubmit()).toBeTrue();
    });
  });

  describe('an upload that gets no answer', () => {
    /** As the browser: `ontimeout` only fires on a request that set a `timeout`. */
    it('ends at the timeout, stops being under way and can be retried', async () => {
      const xhr = {
        upload: {},
        timeout: 0,
        ontimeout: null as (() => void) | null,
        open: () => {},
        setRequestHeader: () => {},
        send: () => {},
      };
      TestBed.configureTestingModule({
        providers: [
          HttpSubmissionRepository,
          provideHttpClient(),
          { provide: API_BASE_URL, useValue: '/api' },
          { provide: SecureTokenStorage, useValue: { getAccessToken: () => Promise.resolve(null) } },
          { provide: UPLOAD_REQUEST, useValue: () => xhr },
        ],
      });
      await render();
      const real = TestBed.inject(HttpSubmissionRepository);
      spyOn(submissions, 'create').and.callFake((g, f, p) => real.create(g, f, p));
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      const publishing = page.submit();
      await settle();
      expect(page.submitting()).toBeTrue();

      expect(xhr.timeout).toBe(300_000);
      if (xhr.timeout > 0) xhr.ontimeout!();
      await settle();

      expect(page.submitting()).toBeFalse();
      await publishing;
      expect(text('.submit__error')).toContain('No se pudo enviar');
      expect(page.canSubmit()).toBeTrue();
    });
  });

  describe('server rejection', () => {
    /** The server said what is wrong with the selection; the person fixes that, not the form. */
    it('shows the server\'s reason on a 422 and keeps the selection', async () => {
      submissions.failure = new ValidationError(
        'The files.0 must not be greater than 10240 kilobytes.',
        { 'files.0': ['The files.0 must not be greater than 10240 kilobytes.'] }
      );
      await render();
      await takePhotos(photo(1), photo(2));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      await page.submit();
      await goTo(3);

      expect(text('.submit__photos-error')).toBe('The files.0 must not be greater than 10240 kilobytes.');
      expect(page.photos().length).toBe(2);
      expect(page.categoryId()).toBe(CATEGORIES[0].id);
      expect(page.canSubmit()).toBeTrue();
      expect(forceLogout).not.toHaveBeenCalled();
    });

    it('shows the size message on a 413 next to the photos and keeps them', async () => {
      submissions.failure = new PayloadTooLargeError();
      await render();
      await takePhotos(photo(1), photo(2));
      page.categoryId.set(CATEGORIES[0].id);
      await confirmLocation();
      await declare();

      await page.submit();
      await goTo(3);

      expect(text('.submit__photos-error')).toContain('pesan demasiado');
      expect(page.error()).toBeNull();
      expect(page.photos().length).toBe(2);
      expect(page.canSubmit()).toBeTrue();
    });

    it('sends exactly the two fields and the position, nothing optional', async () => {
      await render();
      await takePhotos(photo(1));
      page.categoryId.set(CATEGORIES[1].id);
      await confirmLocation();
      await declare();

      await page.submit();

      expect(submissions.sent.length).toBe(1);
      expect(submissions.sent[0].graffiti).toEqual({
        category: CATEGORIES[1].id,
        artistId: undefined,
        artistName: undefined,
        latitude: 41.38745,
        longitude: 2.16862,
        locationSource: 'device',
        declaredRights: true,
        state: undefined,
        description: undefined,
      });
      expect(submissions.sent[0].files.length).toBe(1);
    });
  });

  describe('catalogue failure', () => {
    it('says the catalogue did not load and offers a retry instead of an empty selector', async () => {
      categories.failure = new Error('backend down');
      await render();
      await goTo(3);

      expect(el.querySelector('ion-select[label="Categoría"]')).toBeNull();
      expect(text('.submit__catalogue-error ion-note')).toBe('No se pudo cargar las categorías.');
      expect(el.querySelector('.submit__catalogue-error ion-button')?.textContent?.trim()).toBe('Reintentar');
    });

    it('brings the selector back once a retry succeeds', async () => {
      categories.failure = new Error('backend down');
      await render();

      categories.failure = null;
      await goTo(3);
      await page.loadCategories();
      await settle();

      expect(categories.calls).toBe(2);
      expect(el.querySelector('.submit__catalogue-error')).toBeNull();
      expect(el.querySelectorAll('ion-select[label="Categoría"] ion-select-option').length).toBe(CATEGORIES.length);
    });
  });
});
