import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouteReuseStrategy } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular, ToastController } from '@ionic/angular/standalone';

import { SubmitPage } from './submit.page';
import { MAP_TILES } from '../location-map/map-tiles';
import { PrivacyPage } from '../../../privacy/presentation/privacy.page';
import { AppComponent } from '../../../app.component';
import { TabsPage } from '../../../shell/tabs.page';
import { CameraPort } from '../../domain/ports/camera.port';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { SubmissionRepository } from '../../domain/submission.repository';
import { AltaV1Store } from '../../domain/alta-v1.store';
import { Coordinates, LocationError } from '../../../shared/domain/geolocation.model';
import { CategoryRepository } from '../../../catalog/domain/category.repository';
import { AuthService } from '../../../auth/application/auth.service';

const CATEGORY = { id: 'a20c46cf-596c-4481-a214-ec3f025b83a8', name: 'Muralismo', description: '' };
const FIRST: Coordinates = { latitude: 41.38745, longitude: 2.16862 };
const SECOND: Coordinates = { latitude: 40.41678, longitude: -3.70379 };

@Component({ selector: 'gm-catalog-stub', template: '' })
class CatalogStubPage {}

/**
 * Goes through the real outlet: Ionic keeps a tab's page alive after leaving it,
 * so coming back to the form is not the same as creating it again.
 */
describe('SubmitPage, opened again', () => {
  let fixture: ComponentFixture<AppComponent>;
  let router: Router;
  let position: Coordinates;
  let locate: jasmine.Spy<() => Promise<Coordinates>>;

  beforeEach(async () => {
    position = FIRST;
    locate = jasmine.createSpy('getCurrentPosition').and.callFake(() => Promise.resolve(position));
    spyOn(URL, 'revokeObjectURL');

    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideIonicAngular({ animated: false }),
        { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
        provideRouter([
          {
            path: 'tabs',
            component: TabsPage,
            children: [
              { path: 'catalog', component: CatalogStubPage },
              { path: 'submit', component: SubmitPage },
              { path: 'submit/privacy', component: PrivacyPage },
            ],
          },
        ]),
        {
          provide: CameraPort,
          useValue: {
            capturePhotos: () => Promise.resolve([{
              blob: new Blob(['x'], { type: 'image/jpeg' }),
              previewUrl: 'blob:test/photo-1',
              fileName: 'photo-1.jpg',
            }]),
          },
        },
        { provide: GeolocationPort, useValue: { getCurrentPosition: locate } },
        { provide: MAP_TILES, useValue: { url: 'data:,', attribution: 'OpenStreetMap' } },
        {
          provide: SubmissionRepository,
          useValue: {
            create: () => Promise.resolve('new-id'),
            supportsAltaV1: () => Promise.resolve(false),
          },
        },
        {
          provide: AltaV1Store,
          useValue: { get: () => Promise.resolve(null), set: () => Promise.resolve() },
        },
        { provide: CategoryRepository, useValue: { getList: () => Promise.resolve([CATEGORY]) } },
        { provide: AuthService, useValue: {} },
        {
          provide: ToastController,
          useValue: { create: () => Promise.resolve({ present: () => Promise.resolve() }) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  /** Page transitions finish on timers and animation frames, outside stability. */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 100));
    await fixture.whenStable();
  }

  async function open(url: string): Promise<void> {
    await router.navigateByUrl(url);
    await settle();
  }

  function form(): SubmitPage {
    return fixture.debugElement.query(By.directive(SubmitPage)).componentInstance;
  }

  function host(): HTMLElement {
    return fixture.debugElement.query(By.directive(SubmitPage)).nativeElement;
  }

  async function confirmLocation(page: SubmitPage): Promise<void> {
    page.goTo(2);
    await settle();
    page.confirmLocation();
    page.declaredRights.set(true);
    await settle();
  }

  async function draft(): Promise<SubmitPage> {
    await open('/tabs/submit');
    const page = form();
    await page.capture();
    page.categoryId.set(CATEGORY.id);
    await confirmLocation(page);
    page.goTo(1);
    await settle();
    return page;
  }

  function cancelButton(): HTMLElement {
    return Array.from(host().querySelectorAll('ion-button')).find(
      (b) => b.textContent?.trim() === 'Cancelar'
    ) as HTMLElement;
  }

  /** Only a publish empties the form: leaving it unpublished keeps the draft. */
  for (const [name, button] of [
    ['Cancelar', cancelButton],
    ['Volver', () => host().querySelector('.topbar__back') as HTMLElement],
  ] as const) {
    it(`keeps the unpublished draft after ${name}`, async () => {
      const page = await draft();

      button().click();
      await settle();
      expect(router.url).toBe('/tabs/catalog');
      await open('/tabs/submit');

      expect(form()).toBe(page);
      expect(host().querySelectorAll('.thumb__img').length).toBe(1);
      expect(page.categoryId()).toBe(CATEGORY.id);
      expect(page.confirmed()?.coordinates).toEqual(FIRST);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    });
  }

  it('opens the privacy notice from the last step and keeps what was chosen on the way back', async () => {
    const page = await draft();
    page.goTo(3);
    await settle();

    (host().querySelector('.submit__privacy') as HTMLElement).click();
    await settle();
    expect(router.url).toBe('/tabs/submit/privacy');
    fixture.debugElement.query(By.css('gm-privacy ion-back-button')).nativeElement.click();
    await settle();

    expect(router.url).toBe('/tabs/submit');
    expect(form()).toBe(page);
    expect(page.step()).toBe(3);
    expect(page.photos().length).toBe(1);
    expect(page.categoryId()).toBe(CATEGORY.id);
    expect(page.confirmed()?.coordinates).toEqual(FIRST);
    expect((host().querySelector('.submit__declaration') as HTMLIonCheckboxElement).checked).toBeTrue();
  });

  /** Nobody can agree to a sentence cut off with an ellipsis. */
  it('shows the whole declaration on a phone', async () => {
    const page = await draft();
    page.goTo(3);
    await settle();

    const checkbox = host().querySelector('.submit__declaration') as HTMLElement;
    checkbox.style.width = '280px';
    await settle();
    const label = checkbox.shadowRoot!.querySelector('[part="label"]') as HTMLElement;

    expect(label.clientWidth).toBeGreaterThan(0);
    expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
  });

  it('asks for the position again when coming back to the map without one', async () => {
    locate.and.callFake(() => Promise.reject(new LocationError('unavailable')));
    await open('/tabs/submit');
    const page = form();
    page.goTo(2);
    await settle();
    expect(page.deviceLocation()).toBeNull();

    await open('/tabs/catalog');
    locate.and.callFake(() => Promise.resolve(SECOND));
    await open('/tabs/submit');

    expect(page.deviceLocation()).toEqual(SECOND);
  });

  it('does not ask twice when coming back while the position is still on its way', async () => {
    locate.and.callFake(() => new Promise<Coordinates>(() => {}));
    await open('/tabs/submit');
    form().goTo(2);
    await settle();
    expect(form().locating()).toBeTrue();

    await open('/tabs/catalog');
    await open('/tabs/submit');

    expect(locate).toHaveBeenCalledTimes(1);
  });

  it('starts with no photos, no category and the position of now after publishing', async () => {
    await open('/tabs/submit');
    const first = form();
    await first.capture();
    first.categoryId.set(CATEGORY.id);
    await confirmLocation(first);

    await first.submit();
    await settle();
    expect(router.url).toBe('/tabs/catalog');

    position = SECOND;
    await open('/tabs/submit');

    const el = host();
    expect(form()).withContext('Ionic reuses the cached page').toBe(first);
    expect(form().step()).toBe(1);
    expect(el.querySelectorAll('.thumb__img').length).toBe(0);
    expect(form().categoryId()).toBe('');
    expect(form().confirmed()).toBeNull();
    form().goTo(2);
    await settle();
    expect(form().deviceLocation()).toEqual(SECOND);
    form().goTo(3);
    await settle();
    expect((el.querySelector('ion-select[label="Categoría"]') as HTMLIonSelectElement).value).toBe('');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/photo-1');
  });
});
