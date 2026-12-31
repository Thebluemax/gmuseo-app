import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { GraffitiPage } from './graffiti.page';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { LoadGraffitiListUseCase } from '../../application/usecases/load-graffiti-list.usecase';
import { CategoryService } from '../../../catalog/application/category.service';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Graffiti } from '../../domain/models/graffiti.model';
import { Coordinates, LocationError } from '../../../shared/domain/geolocation.model';

const artwork = (id: string): Graffiti => ({
  id, category: 'c', artist: null, latitude: 40.4168, longitude: -3.7038, createdAt: null,
  author: null, distance: null, vote: 0, active: true, cover: '', photos: [], photosCount: 0,
});

const listing = (data: Graffiti[], last = 1) => ({ data, meta: { last_page: last } });

/** A device whose answer the test can change between reads. */
interface FakeDevice {
  answer: () => Promise<Coordinates>;
  getCurrentPosition: () => Promise<Coordinates>;
}

/** Same fix every time, unless the test gives another answer. */
function fakeDevice(answer: () => Promise<Coordinates> = () => Promise.resolve({ latitude: 40.4168, longitude: -3.7038 })): FakeDevice {
  const device: FakeDevice = { answer, getCurrentPosition: () => device.answer() };
  return device;
}

let lastDevice: FakeDevice;

/** The page on the real feed service, with the network replaced by `execute`. */
describe('GraffitiPage', () => {
  let execute: jasmine.Spy;
  let fixture: ComponentFixture<GraffitiPage>;
  let el: HTMLElement;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function button(label: string): HTMLIonButtonElement | undefined {
    return Array.from(el.querySelectorAll<HTMLIonButtonElement>('ion-button'))
      .find((b) => b.textContent?.trim() === label);
  }

  /** The first page answers with `data`; later pages can be set by the test. */
  async function render(data: Graffiti[] = [], last = 1, device: FakeDevice = fakeDevice()) {
    lastDevice = device;
    execute = jasmine.createSpy('execute').and.resolveTo(listing(data, last));
    TestBed.configureTestingModule({
      imports: [GraffitiPage],
      providers: [
        provideIonicAngular(),
        { provide: LoadGraffitiListUseCase, useValue: { execute } },
        { provide: GeolocationPort, useValue: device },
        { provide: CategoryService, useValue: { categories: signal([]), loadList: () => Promise.resolve() } },
      ],
    });
    fixture = TestBed.createComponent(GraffitiPage);
    el = fixture.nativeElement;
    await settle();
  }

  describe('empty feed', () => {
    beforeEach(async () => {
      await render();
      execute.calls.reset();
    });

    it('asks for the first page on "Actualizar" and shows what arrives', async () => {
      execute.and.resolveTo(listing([artwork('g1')]));

      button('Actualizar')!.click();
      await settle();

      expect(execute).toHaveBeenCalledOnceWith(jasmine.objectContaining({ page: 1 }));
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(1);
      expect(el.querySelector('.feed-empty')).toBeNull();
    });

    it('shows progress and takes no second request while refreshing', async () => {
      execute.and.returnValue(new Promise(() => {}));

      button('Actualizar')!.click();
      await fixture.whenStable();

      expect(el.querySelector('.feed-empty ion-spinner')).not.toBeNull();
      expect((button('Actualizar') as HTMLIonButtonElement).disabled).toBeTrue();
    });

    it('explains a failed refresh and offers a retry', async () => {
      execute.and.rejectWith(new Error('network'));

      button('Actualizar')!.click();
      await settle();

      expect(el.querySelector('.feed-empty')!.textContent).toContain('No se pudo actualizar el feed.');
      execute.and.resolveTo(listing([artwork('g1')]));
      button('Reintentar')!.click();
      await settle();

      expect(execute).toHaveBeenCalledTimes(2);
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(1);
    });
  });

  describe('with artworks', () => {
    beforeEach(async () => {
      await render([artwork('g1'), artwork('g2')], 3);
      execute.calls.reset();
    });

    it('shows one card per artwork', () => {
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);
    });

    it('asks for the next page when the end of the list is reached, and completes the event', async () => {
      execute.and.resolveTo(listing([artwork('g3')], 3));
      const complete = jasmine.createSpy('complete');

      await fixture.componentInstance.onInfinite({ target: { complete } } as never);

      expect(execute).toHaveBeenCalledOnceWith(jasmine.objectContaining({ page: 2 }));
      expect(complete).toHaveBeenCalled();
      await settle();
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(3);
    });

    it('starts at the first artwork when the list is replaced', async () => {
      const content = el.querySelector('ion-content') as HTMLIonContentElement;
      const scroll = spyOn(content, 'scrollToTop').and.resolveTo();
      execute.and.resolveTo(listing([artwork('n1')]));

      fixture.componentInstance.onRefresh();
      await settle();

      expect(scroll).toHaveBeenCalled();
    });

    it('refreshes when pulled down at the top, and completes the gesture when done', async () => {
      execute.and.resolveTo(listing([artwork('n1')]));
      const complete = jasmine.createSpy('complete');

      await fixture.componentInstance.onPull({ target: { complete } } as never);

      expect(execute).toHaveBeenCalledOnceWith(jasmine.objectContaining({ page: 1 }));
      expect(complete).toHaveBeenCalled();
    });

    it('shows progress over the list while refreshing, without removing the artworks', async () => {
      execute.and.returnValue(new Promise(() => {}));

      fixture.componentInstance.onRefresh();
      await fixture.whenStable();

      expect(el.querySelector('.feed-refreshing')).not.toBeNull();
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);
    });

    it('explains a failed refresh, keeps the artworks, and offers a retry', async () => {
      execute.and.rejectWith(new Error('network'));

      fixture.componentInstance.onRefresh();
      await settle();

      const notice = el.querySelector('.feed-notice') as HTMLElement;
      expect(notice.textContent).toContain('No se pudo actualizar el feed.');
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);

      execute.and.resolveTo(listing([artwork('n1')]));
      (notice.querySelector('ion-button') as HTMLElement).click();
      await settle();

      expect(el.querySelector('.feed-notice')).toBeNull();
    });

    it('shows a failed next page with its own retry, apart from a failed refresh', async () => {
      execute.and.rejectWith(new Error('network'));
      await fixture.componentInstance.onInfinite({ target: { complete: () => {} } } as never);
      await settle();

      const notice = el.querySelector('.feed-notice') as HTMLElement;
      expect(notice.textContent).toContain('No se pudieron cargar las obras.');
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);
    });
  });

  describe('header', () => {
    const header = () => el.querySelector('.feed-header') as HTMLElement;
    const refreshButton = () => el.querySelector('.feed-header__refresh') as HTMLIonButtonElement;

    it('shows the brand as plain text, with Filtros and the refresh button, over the list', async () => {
      await render([artwork('g1'), artwork('g2')], 2);

      expect(header().querySelector('.feed-header__brand')?.textContent).toBe('GMuseo');
      expect(header().querySelector('.feed-header__brand')?.tagName).toBe('SPAN');
      expect(header().textContent).toContain('Filtros');
      expect(refreshButton()).not.toBeNull();
      // Ionic moves the label onto the native button inside the component.
      const inner = refreshButton().shadowRoot?.querySelector('button');
      expect(inner?.getAttribute('aria-label')).toBe('Actualizar');
    });

    it('is there while loading, when empty and when the list fails', async () => {
      await render([]);
      expect(header()).not.toBeNull();
      expect(refreshButton()).not.toBeNull();

      execute.and.rejectWith(new Error('network'));
      fixture.componentInstance.onRefresh();
      await settle();
      expect(el.querySelector('.feed-empty')).not.toBeNull();
      expect(header()).not.toBeNull();

      execute.and.returnValue(new Promise(() => {}));
      fixture.componentInstance.onRefresh();
      await fixture.whenStable();
      expect(header()).not.toBeNull();
    });

    it('refreshes from any artwork, not only the first, and takes no second request', async () => {
      await render([artwork('g1'), artwork('g2')], 2);
      execute.calls.reset();
      execute.and.returnValue(new Promise(() => {}));

      refreshButton().click();
      refreshButton().click();
      await fixture.whenStable();

      expect(execute).toHaveBeenCalledOnceWith(jasmine.objectContaining({ page: 1 }));
      expect(refreshButton().disabled).toBeTrue();
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);
    });

    it('does nothing on Filtros until the sheet exists', async () => {
      await render([artwork('g1')]);
      execute.calls.reset();

      Array.from(header().querySelectorAll('ion-button'))
        .find((b) => b.textContent?.trim() === 'Filtros')!.click();
      await settle();

      expect(execute).not.toHaveBeenCalled();
    });
  });

  describe('cards on the list', () => {
    it('shows each card with the state of its first photo, its category name and its @alias', async () => {
      const withState = {
        ...artwork('g1'),
        author: 'artur_alias',
        distance: 400,
        category: 'cat-tag',
        photos: [{
          id: 'p1',
          files: { lg: 'l', md: 'm', sm: 's', thumb: 't' },
          createdAt: '2026-05-17T07:03:35.000000Z',
          state: 'covered',
        }],
        photosCount: 1,
      } as Graffiti;
      await render([withState]);
      const card = el.querySelector('gm-graffiti-feed-card') as HTMLElement;
      expect(card.querySelector('.feed-card__state')?.textContent).toBe('Tapado');
      expect(card.querySelector('.feed-card__author')?.textContent).toBe('@artur_alias');
      expect(card.textContent).toContain('400 m');
    });
  });

  describe('without a position', () => {
    const notice = () => el.querySelector('.feed-location') as HTMLElement | null;

    it('says why there is no position, and that the list shows the newest, without distance', async () => {
      await render([artwork('g1')], 1, fakeDevice(() => Promise.reject(new LocationError('permission_denied'))));

      expect(notice()).not.toBeNull();
      expect(notice()!.textContent).toContain('No tenemos permiso de ubicación.');
      expect(notice()!.textContent).toContain('sin distancias');
      expect(execute.calls.mostRecent().args[0].latitude).toBeUndefined();
    });

    it('shows the same notice with the list empty, so the reason is never hidden', async () => {
      await render([], 1, fakeDevice(() => Promise.reject(new LocationError('timeout'))));

      expect(el.querySelector('.feed-empty')).not.toBeNull();
      expect(notice()!.textContent).toContain('No llegó tu posición a tiempo.');
    });

    it('tells switched-off location apart from a refusal', async () => {
      await render([artwork('g1')], 1, fakeDevice(() => Promise.reject(new LocationError('unavailable'))));

      expect(notice()!.textContent).toContain('No podemos saber dónde estás.');
    });

    it('retries the position from the notice, and the list comes back with distance', async () => {
      await render([artwork('g1')], 1, fakeDevice(() => Promise.reject(new LocationError('permission_denied'))));
      lastDevice.answer = () => Promise.resolve({ latitude: 40.4168, longitude: -3.7038 });
      execute.calls.reset();
      execute.and.resolveTo(listing([artwork('n1')]));

      (notice()!.querySelector('.feed-location__retry') as HTMLElement).click();
      await settle();

      const call = execute.calls.mostRecent().args[0];
      expect(call.latitude).toBe(40.4168);
      expect(call.longitude).toBe(-3.7038);
      expect(call.sort).toBe('nearest');
      expect(notice()).toBeNull();
    });

    it('is not shown while the position is known', async () => {
      await render([artwork('g1')]);

      expect(notice()).toBeNull();
    });
  });

  describe('the screen has no access, profile or add button', () => {
    beforeEach(async () => {
      await render([artwork('g1')]);
    });

    it('has no floating button, profile button or login button', () => {
      expect(el.querySelector('ion-fab')).toBeNull();
      expect(el.querySelector('[aria-label="Perfil"]')).toBeNull();
      expect(el.querySelector('[aria-label="Agregar graffiti"]')).toBeNull();
      expect(el.querySelector('.feed-header ion-button[routerlink]')).toBeNull();
      expect(el.querySelector('.feed-header ion-button[href]')).toBeNull();
    });
  });
});
