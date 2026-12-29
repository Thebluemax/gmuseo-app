import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, provideZonelessChangeDetection } from '@angular/core';
import { By } from '@angular/platform-browser';
import { provideRouter, Router, RouteReuseStrategy } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular, ToastController } from '@ionic/angular/standalone';

import { SubmitPage } from './submit.page';
import { AppComponent } from '../../../app.component';
import { TabsPage } from '../../../shell/tabs.page';
import { CameraPort } from '../../domain/ports/camera.port';
import { GeolocationPort } from '../../domain/ports/geolocation.port';
import { SubmissionRepository } from '../../domain/submission.repository';
import { Coordinates } from '../../domain/models/submission.model';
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
describe('SubmitPage, opened again after publishing', () => {
  let fixture: ComponentFixture<AppComponent>;
  let router: Router;
  let position: Coordinates;

  beforeEach(async () => {
    position = FIRST;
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
        { provide: GeolocationPort, useValue: { getCurrentPosition: () => Promise.resolve(position) } },
        { provide: SubmissionRepository, useValue: { create: () => Promise.resolve('new-id') } },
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

  it('starts with no photos, no category and the position of now', async () => {
    await open('/tabs/submit');
    const first = form();
    await first.capture();
    first.categoryId.set(CATEGORY.id);
    await settle();

    await first.submit();
    await settle();
    expect(router.url).toBe('/tabs/catalog');

    position = SECOND;
    await open('/tabs/submit');

    const el: HTMLElement = fixture.debugElement.query(By.directive(SubmitPage)).nativeElement;
    expect(form()).withContext('Ionic reuses the cached page').toBe(first);
    expect(el.querySelectorAll('.thumb__img').length).toBe(0);
    expect(form().categoryId()).toBe('');
    expect((el.querySelector('ion-select') as HTMLIonSelectElement).value).toBe('');
    expect(form().coordinates()).toEqual(SECOND);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/photo-1');
  });
});
