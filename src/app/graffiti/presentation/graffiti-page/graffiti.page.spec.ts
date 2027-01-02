import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Location } from '@angular/common';
import { ModalController, provideIonicAngular, ToastController } from '@ionic/angular/standalone';

import { GraffitiPage } from './graffiti.page';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { LoadGraffitiListUseCase } from '../../application/usecases/load-graffiti-list.usecase';
import { CategoryService } from '../../../catalog/application/category.service';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Graffiti } from '../../domain/models/graffiti.model';
import { Coordinates, LocationError } from '../../../shared/domain/geolocation.model';
import { defaultFeedFilters, FeedFilters } from '../../domain/models/feed-filters.model';
import { GraffitiFiltersSheetComponent } from '../graffiti-filters-sheet/graffiti-filters-sheet';
import { PendingPublicationService } from '../../../submission/application/pending-publication.service';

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

/** The navigation state of this history entry, as the form left it (`createdId` when published). */
let routeState: Record<string, unknown> | null;
let toastCreate: jasmine.Spy;

/** What the filters sheet answers when it is dismissed: `apply` with the choices, or nothing. */
let sheetAnswer: { data: FeedFilters | null; role: string };
let modalCreate: jasmine.Spy;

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

  /** The "Filtros" button's text, with its count when there is one. */
  const filtersText = () => el.querySelector('.feed-header__filters')?.textContent?.replace(/\s+/g, ' ').trim();

  /** The first page answers with `data`; later pages can be set by the test. */
  async function render(data: Graffiti[] = [], last = 1, device: FakeDevice = fakeDevice()) {
    lastDevice = device;
    sheetAnswer = { data: null, role: 'cancel' };
    modalCreate = jasmine.createSpy('create').and.callFake(async () => ({
      present: () => Promise.resolve(),
      onDidDismiss: () => Promise.resolve(sheetAnswer),
    }));
    execute = jasmine.createSpy('execute').and.resolveTo(listing(data, last));
    routeState = null;
    toastCreate = jasmine.createSpy('create').and.resolveTo({ present: () => Promise.resolve() });
    TestBed.configureTestingModule({
      imports: [GraffitiPage],
      providers: [
        provideIonicAngular(),
        { provide: LoadGraffitiListUseCase, useValue: { execute } },
        { provide: GeolocationPort, useValue: device },
        { provide: CategoryService, useValue: { categories: signal([]), loadList: () => Promise.resolve() } },
        {
          provide: ModalController,
          useValue: { create: modalCreate },
        },
        { provide: ToastController, useValue: { create: toastCreate } },
        {
          provide: Location,
          useValue: {
            getState: () => routeState,
            path: () => '/tabs/catalog',
            replaceState: (_path: string, _query: string, state: Record<string, unknown>) => {
              routeState = state;
            },
          },
        },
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

  describe('empty list and the choices made', () => {
    it('offers "Ampliar búsqueda" when the 1 km distance is the only choice, and says so', async () => {
      await render();

      expect(button('Ampliar búsqueda')).toBeDefined();
      expect(button('Limpiar filtros')).toBeUndefined();
      expect(button('Actualizar')).toBeDefined();
      expect(el.querySelector('.feed-empty')!.textContent).toContain('No hay obras a menos de 1 km.');
    });

    it('widens the distance on "Ampliar búsqueda", keeping the other choices, and lists again', async () => {
      await render();
      execute.calls.reset();
      execute.and.resolveTo(listing([artwork('w1')]));

      button('Ampliar búsqueda')!.click();
      await settle();

      const call = execute.calls.mostRecent().args[0];
      expect(call.radius).toBeUndefined();
      expect(call.sort).toBe('nearest');
      expect(call.page).toBe(1);
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(1);
      expect(filtersText()).toBe('Filtros (1)');
    });

    it('offers "Limpiar filtros" when a choice differs, and clears the offered sections on it', async () => {
      await render();
      await TestBed.inject(GraffitiFeedService).applyFilters({ ...defaultFeedFilters(), category: ['cat-a'] });
      await settle();

      expect(button('Limpiar filtros')).toBeDefined();
      expect(button('Ampliar búsqueda')).toBeUndefined();
      expect(button('Actualizar')).toBeDefined();
      expect(el.querySelector('.feed-empty')!.textContent).toContain('Ninguna obra cumple los filtros elegidos.');

      execute.calls.reset();
      button('Limpiar filtros')!.click();
      await settle();

      const call = execute.calls.mostRecent().args[0];
      expect(call.category).toBeUndefined();
      expect(call.radius).toBe(1000);
      expect(call.sort).toBe('nearest');
      expect(filtersText()).toBe('Filtros');
    });

    it('without a position offers only "Actualizar", even when a distance was chosen before', async () => {
      await render([], 1, fakeDevice(() => Promise.reject(new LocationError('permission_denied'))));
      await TestBed.inject(GraffitiFeedService).applyFilters({ ...defaultFeedFilters(), radius: 250 });
      await settle();

      expect(button('Ampliar búsqueda')).toBeUndefined();
      expect(button('Limpiar filtros')).toBeUndefined();
      expect(button('Actualizar')).toBeDefined();
      expect(el.querySelector('.feed-empty')!.textContent).toContain('No hay graffitis disponibles.');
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

    it('opens the filters sheet with what the list applies and the position it has', async () => {
      await render([artwork('g1')]);

      (el.querySelector('.feed-header__filters') as HTMLElement).click();
      await settle();

      expect(modalCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        component: GraffitiFiltersSheetComponent,
        componentProps: { initial: defaultFeedFilters(), hasPosition: true },
      }));
    });

    it('leaves the list as it was when the sheet is closed without "Aplicar"', async () => {
      await render([artwork('g1')]);
      execute.calls.reset();
      sheetAnswer = { data: { ...defaultFeedFilters(), radius: 250 }, role: 'cancel' };

      (el.querySelector('.feed-header__filters') as HTMLElement).click();
      await settle();

      expect(execute).not.toHaveBeenCalled();
      expect(filtersText()).toBe('Filtros');
    });

    it('shows progress over the list while the filters are applied, and keeps the artworks', async () => {
      await render([artwork('g1'), artwork('g2')], 2);
      execute.and.returnValue(new Promise(() => {}));
      sheetAnswer = { data: { ...defaultFeedFilters(), radius: 250 }, role: 'apply' };

      (el.querySelector('.feed-header__filters') as HTMLElement).click();
      await settle();

      expect(el.querySelector('.feed-refreshing')).not.toBeNull();
      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);
    });

    it('when the first page of the filters fails, shows only the error and "Reintentar", with no artwork from before', async () => {
      await render([artwork('g1'), artwork('g2')], 2);
      execute.and.rejectWith(new Error('network'));
      sheetAnswer = { data: { ...defaultFeedFilters(), radius: 250 }, role: 'apply' };

      (el.querySelector('.feed-header__filters') as HTMLElement).click();
      await settle();

      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(0);
      expect(el.querySelector('.feed-empty')!.textContent).toContain('No se pudieron cargar las obras.');
      expect(el.querySelector('.feed-refreshing')).toBeNull();

      execute.and.resolveTo(listing([artwork('n1')]));
      button('Reintentar')!.click();
      await settle();

      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(1);
    });

    it('when the position is retried and the first page fails, keeps the artworks and offers "Reintentar"', async () => {
      await render([artwork('g1'), artwork('g2')], 2, fakeDevice(() => Promise.reject(new LocationError('timeout'))));
      execute.and.rejectWith(new Error('network'));
      lastDevice.answer = () => Promise.resolve({ latitude: 40.4168, longitude: -3.7038 });

      (el.querySelector('.feed-location__retry') as HTMLElement).click();
      await settle();

      expect(el.querySelectorAll('gm-graffiti-feed-card').length).toBe(2);
      expect(el.querySelector('.feed-notice')!.textContent).toContain('No se pudieron cargar las obras.');
      expect(el.querySelector('.feed-location')).toBeNull();
    });

    it('a failed refresh does not stay as the message when "Aplicar" then fails on the first page', async () => {
      await render([artwork('g1')], 1);
      execute.and.rejectWith(new Error('network'));
      (el.querySelector('.feed-header__refresh') as HTMLElement).click();
      await settle();
      expect(el.querySelector('.feed-notices')!.textContent).toContain('No se pudo actualizar el feed.');

      sheetAnswer = { data: { ...defaultFeedFilters(), radius: 250 }, role: 'apply' };
      (el.querySelector('.feed-header__filters') as HTMLElement).click();
      await settle();

      expect(el.querySelector('.feed-empty')!.textContent).toContain('No se pudieron cargar las obras.');
      expect(el.querySelector('.feed-empty')!.textContent).not.toContain('No se pudo actualizar el feed.');
      expect(button('Reintentar')).toBeDefined();
      expect(button('Actualizar')).toBeUndefined();
    });

    it('reloads the list from the first page with the choices of "Aplicar"', async () => {
      await render([artwork('g1')]);
      execute.calls.reset();
      execute.and.resolveTo(listing([artwork('n1')]));
      sheetAnswer = { data: { ...defaultFeedFilters(), radius: 250, category: ['cat-a'] }, role: 'apply' };

      (el.querySelector('.feed-header__filters') as HTMLElement).click();
      await settle();

      expect(execute).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        page: 1, latitude: 40.4168, longitude: -3.7038, radius: 250, category: ['cat-a'], sort: 'nearest',
      }));
      expect(filtersText()).toBe('Filtros (2)');
    });

    it('counts the sections that differ from their defaults on the button', async () => {
      await render([artwork('g1')]);
      expect(filtersText()).toBe('Filtros');

      const feed = TestBed.inject(GraffitiFeedService);
      execute.and.resolveTo(listing([artwork('g1')]));
      await feed.applyFilters({ ...defaultFeedFilters(), radius: null, artist: ['unidentified'] });
      await settle();

      expect(filtersText()).toBe('Filtros (2)');
    });

    it('counts the order chosen, but not the distance, while there is no position', async () => {
      await render([artwork('g1')], 1, fakeDevice(() => Promise.reject(new LocationError('permission_denied'))));
      const feed = TestBed.inject(GraffitiFeedService);
      execute.and.resolveTo(listing([artwork('g1')]));

      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250, sort: 'oldest' });
      await settle();

      expect(filtersText()).toBe('Filtros (1)');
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

    it('says why there is no position, and that the list shows its artworks without distance', async () => {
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

  describe('coming back from the form with a published graffiti', () => {
    const shownNotice = () => toastCreate.calls.count() > 0;

    it('loads the first page again and shows the new graffiti first', async () => {
      await render([artwork('old')]);
      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      routeState = { createdId: 'new' };

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(execute).toHaveBeenCalledTimes(2);
      expect(fixture.componentInstance.feed.items().map((g) => g.id)).toEqual(['new', 'old']);
    });

    it('shows the notice only once the new graffiti is in the list, for 4 seconds', async () => {
      await render([artwork('old')]);
      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      let inListWhenShown: string[] = [];
      toastCreate.and.callFake(async () => {
        inListWhenShown = fixture.componentInstance.feed.items().map((g) => g.id);
        return { present: () => Promise.resolve() };
      });
      routeState = { createdId: 'new' };

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        message: '¡Graffiti subido!',
        duration: 4000,
      }));
      expect(inListWhenShown).toContain('new');
    });

    it('does nothing on an ordinary return: no request and no notice', async () => {
      await render([artwork('old')]);
      routeState = null;

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(execute).toHaveBeenCalledTimes(1);
      expect(shownNotice()).toBeFalse();
    });

    it('shows the notice on the next visit when the publication ended while the person was elsewhere', async () => {
      await render([artwork('old')]);
      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      TestBed.inject(PendingPublicationService).mark();

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(execute).toHaveBeenCalledTimes(2);
      expect(fixture.componentInstance.feed.items().map((g) => g.id)).toEqual(['new', 'old']);
      expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: '¡Graffiti subido!', duration: 4000 }));
      expect(TestBed.inject(PendingPublicationService).pending()).toBeFalse();
    });

    it('takes a publication that ends while the feed is on screen, at once', async () => {
      await render([artwork('old')]);
      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      fixture.componentInstance.ionViewWillEnter();
      await settle();

      TestBed.inject(PendingPublicationService).mark();
      fixture.detectChanges();
      await settle();

      expect(lastSort()).toBe('latest');
      expect(fixture.componentInstance.feed.items().map((g) => g.id)).toEqual(['new', 'old']);
      expect(toastCreate).toHaveBeenCalledTimes(1);
    });

    it('waits for the next visit when the publication ends while the person is elsewhere', async () => {
      await render([artwork('old')]);
      fixture.componentInstance.ionViewWillEnter();
      await settle();
      fixture.componentInstance.ionViewWillLeave();
      const requests = execute.calls.count();

      TestBed.inject(PendingPublicationService).mark();
      fixture.detectChanges();
      await settle();

      expect(execute.calls.count()).toBe(requests);
      expect(toastCreate).not.toHaveBeenCalled();
      expect(TestBed.inject(PendingPublicationService).pending()).toBeTrue();

      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(lastSort()).toBe('latest');
      expect(toastCreate).toHaveBeenCalledTimes(1);
    });

    /** The order the last request to the API asked for: the query as it leaves the feed. */
    const lastSort = () => execute.calls.mostRecent().args[0].sort;

    it('asks the API for the most recent order after a publish, on the first page and the next ones', async () => {
      await render([artwork('old')], 2);
      expect(lastSort()).toBe('nearest');
      routeState = { createdId: 'new' };

      fixture.componentInstance.ionViewWillEnter();
      await settle();
      expect(lastSort()).toBe('latest');

      await fixture.componentInstance.feed.loadNext();
      expect(execute.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ sort: 'latest', page: 2 }));
    });

    it('keeps the chosen order in the filters, and asks for it again on the next refresh', async () => {
      await render([artwork('old')], 2);
      routeState = { createdId: 'new' };
      fixture.componentInstance.ionViewWillEnter();
      await settle();

      fixture.componentInstance.onRefresh();
      await settle();

      expect(lastSort()).toBe('nearest');
      expect(fixture.componentInstance.feed.filters().sort).toBe('nearest');
    });

    it('asks for the chosen order when the filters are applied after a publish', async () => {
      await render([artwork('old')], 2);
      routeState = { createdId: 'new' };
      fixture.componentInstance.ionViewWillEnter();
      await settle();
      const feed = fixture.componentInstance.feed;

      await feed.applyFilters({ ...feed.filters(), category: ['c'] });

      expect(lastSort()).toBe('nearest');
      expect(feed.filters().category).toEqual(['c']);
    });

    it('asks for the most recent order when it was published while the person was elsewhere', async () => {
      await render([artwork('old')], 2);
      TestBed.inject(PendingPublicationService).mark();

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(lastSort()).toBe('latest');
    });

    it('says the graffiti was published but the feed did not load, when the reload fails', async () => {
      await render([artwork('old')]);
      execute.and.rejectWith(new Error('network'));
      routeState = { createdId: 'new' };

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(fixture.componentInstance.feed.error()).not.toBeNull();
      expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({
        message: 'Graffiti publicado, pero no pudimos cargar el feed. Actualizá para verlo.',
        color: 'warning',
      }));
    });

    it('says the graffiti was uploaded when the feed loads', async () => {
      await render([artwork('old')]);
      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      routeState = { createdId: 'new' };

      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(toastCreate).toHaveBeenCalledOnceWith(jasmine.objectContaining({ message: '¡Graffiti subido!', color: 'success' }));
    });

    it('takes the id out of the state, so coming back to this entry does not repeat it', async () => {
      await render([artwork('old')]);
      execute.and.resolveTo(listing([artwork('new'), artwork('old')]));
      routeState = { createdId: 'new', navigationId: 7 };

      fixture.componentInstance.ionViewWillEnter();
      await settle();
      fixture.componentInstance.ionViewWillEnter();
      await settle();

      expect(routeState).toEqual({ navigationId: 7 });
      expect(execute).toHaveBeenCalledTimes(2);
      expect(toastCreate).toHaveBeenCalledTimes(1);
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
