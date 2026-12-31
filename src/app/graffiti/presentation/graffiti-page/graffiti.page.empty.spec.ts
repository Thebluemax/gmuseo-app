import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { GraffitiPage } from './graffiti.page';
import { LoadGraffitiListUseCase } from '../../application/usecases/load-graffiti-list.usecase';
import { AuthService } from '../../../auth/application/auth.service';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Graffiti } from '../../domain/models/graffiti.model';

describe('GraffitiPage empty feed', () => {
  const artwork: Graffiti = {
    id: 'g1', category: 'c', artist: null, latitude: 0, longitude: 0, createdAt: null,
    author: null, distance: null,
    vote: 0, active: true, cover: '', photos: [], photosCount: 0,
  };
  const listing = (data: Graffiti[]) => ({ data, meta: { last_page: 1 } });
  let execute: jasmine.Spy;
  let fixture: ComponentFixture<GraffitiPage>;
  let el: HTMLElement;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function button(label: string): HTMLElement | undefined {
    return Array.from(el.querySelectorAll<HTMLElement>('ion-button'))
      .find((b) => b.textContent?.trim() === label);
  }

  beforeEach(async () => {
    execute = jasmine.createSpy('execute').and.resolveTo(listing([]));
    TestBed.configureTestingModule({
      imports: [GraffitiPage],
      providers: [
        provideRouter([]),
        provideIonicAngular(),
        { provide: LoadGraffitiListUseCase, useValue: { execute } },
        { provide: AuthService, useValue: { isAuthenticated: signal(false) } },
        // The list reads the position before it asks for the first page.
        { provide: GeolocationPort, useValue: { getCurrentPosition: () => Promise.resolve({ latitude: 40.4168, longitude: -3.7038 }) } },
      ],
    });
    fixture = TestBed.createComponent(GraffitiPage);
    el = fixture.nativeElement;
    await settle();
    execute.calls.reset();
  });

  it('asks for the first page on "Actualizar" and shows what arrives', async () => {
    execute.and.resolveTo(listing([artwork]));

    button('Actualizar')!.click();
    await settle();

    expect(execute).toHaveBeenCalledOnceWith(jasmine.objectContaining({ page: 1 }));
    expect(el.querySelector('gm-graffiti-reels')).not.toBeNull();
    expect(el.querySelector('.reels-placeholder')).toBeNull();
  });

  it('shows progress and takes no second request while refreshing', async () => {
    execute.and.returnValue(new Promise(() => {}));

    button('Actualizar')!.click();
    await fixture.whenStable();

    expect(el.querySelector('.reels-placeholder ion-spinner')).not.toBeNull();
    expect((button('Actualizar') as HTMLIonButtonElement).disabled).toBeTrue();
  });

  it('explains a failed refresh and offers a retry', async () => {
    execute.and.rejectWith(new Error('network'));

    button('Actualizar')!.click();
    await settle();

    expect(el.querySelector('.reels-placeholder')!.textContent).toContain('No se pudo actualizar el feed.');
    execute.and.resolveTo(listing([artwork]));
    button('Reintentar')!.click();
    await settle();

    expect(execute).toHaveBeenCalledTimes(2);
    expect(el.querySelector('gm-graffiti-reels')).not.toBeNull();
  });
});
