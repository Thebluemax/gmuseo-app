import { TestBed } from '@angular/core/testing';

import { GraffitiFeedService } from './graffiti-feed.service';
import { LoadGraffitiListUseCase } from '../usecases/load-graffiti-list.usecase';
import { Graffiti } from '../../domain/models/graffiti.model';
import { GraffitiFilters } from '../../domain/models/graffiti-filters.model';
import { PaginatedResponse } from '../../../shared/domain/pagination.model';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Coordinates, LocationError } from '../../../shared/domain/geolocation.model';
import { defaultFeedFilters, FeedFilters, resetOffered } from '../../domain/models/feed-filters.model';

const CATEGORY_A = 'a20c46cf-596c-4481-a214-ec3f025b83a8';
const CATEGORY_B = 'a20c46cf-57f4-4c1d-b358-df1c0c34e986';
const ARTIST = 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e';

/** The position the fake device reads: more decimals than the app sends. */
const DEVICE: Coordinates = { latitude: 40.4167754, longitude: -3.7037902 };
/** What the app sends for DEVICE: four decimals. */
const SENT = { latitude: 40.4168, longitude: -3.7038 };
/** The v1 default query: nearest first within 1 km. */
const NEAR = { ...SENT, sort: 'nearest' as const, radius: 1000 };
/** The query without a position: newest first, no distance. */
const NO_POSITION = { sort: 'latest' as const };

function graffiti(id: string): Graffiti {
  return {
    id,
    category: 'a20c46cf-596c-4481-a214-ec3f025b83a8',
    artist: null,
    latitude: 0,
    longitude: 0,
    createdAt: null,
    author: null,
    distance: null,
    vote: 0,
    active: true,
    cover: '',
    photos: [],
    photosCount: 0,
  };
}

function page(data: Graffiti[], current: number, last: number): PaginatedResponse<Graffiti> {
  return {
    data,
    links: { first: null, last: null, prev: null, next: null },
    meta: {
      current_page: current, from: 1, last_page: last,
      per_page: GraffitiFeedService.PAGE_SIZE, to: data.length, total: data.length * last,
    },
  };
}

/** The device's position: a fix, or the reason there is none. Counts the reads. */
class FakeGeolocation extends GeolocationPort {
  calls = 0;
  answer: Coordinates | Error = DEVICE;

  getCurrentPosition(): Promise<Coordinates> {
    this.calls++;
    return this.answer instanceof Error
      ? Promise.reject(this.answer)
      : Promise.resolve(this.answer);
  }
}

/**
 * Waits until the spy has been called. The timeout of a refresh starts in the
 * same step as its request, so once the request is out the timer exists.
 */
async function untilCalled(spy: jasmine.Spy): Promise<void> {
  for (let i = 0; i < 1000 && spy.calls.count() === 0; i++) await Promise.resolve();
  if (spy.calls.count() === 0) throw new Error('the request was never made');
}

/** Lets pending microtasks and the calls they start run. */
const flush = () => new Promise((r) => setTimeout(r));

/** Answers one page per call, in order; a `null` entry fails that call. */
class FakeLoadList {
  calls: GraffitiFilters[] = [];
  answers: (PaginatedResponse<Graffiti> | null)[] = [];

  async execute(filters?: GraffitiFilters): Promise<PaginatedResponse<Graffiti>> {
    this.calls.push(filters ?? {});
    const answer = this.answers.shift();
    if (!answer) throw new Error('HTTP 500');
    return answer;
  }
}

describe('GraffitiFeedService', () => {
  let feed: GraffitiFeedService;
  let loadList: FakeLoadList;
  let geolocation: FakeGeolocation;

  const first = [graffiti('g1'), graffiti('g2')];
  const second = [graffiti('g3'), graffiti('g4')];

  beforeEach(() => {
    loadList = new FakeLoadList();
    geolocation = new FakeGeolocation();
    TestBed.configureTestingModule({
      providers: [
        { provide: LoadGraffitiListUseCase, useValue: loadList },
        { provide: GeolocationPort, useValue: geolocation },
      ],
    });
    feed = TestBed.inject(GraffitiFeedService);
  });

  it('loads the first page nearest first, within 1 km of the position', async () => {
    loadList.answers = [page(first, 1, 3)];

    await feed.loadFirst();

    expect(loadList.calls).toEqual([{ ...NEAR, page: 1, perPage: GraffitiFeedService.PAGE_SIZE }]);
    expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);
    expect(feed.error()).toBeNull();
  });

  /** Reaching the end asks for page + 1 and appends; nothing already shown moves. */
  it('appends the next page after the current one', async () => {
    loadList.answers = [page(first, 1, 3), page(second, 2, 3)];
    await feed.loadFirst();

    await feed.loadNext();

    expect(loadList.calls[1]).toEqual({ ...NEAR, page: 2, perPage: GraffitiFeedService.PAGE_SIZE });
    expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2', 'g3', 'g4']);
  });

  it('never asks for the same page twice while it is in flight', async () => {
    loadList.answers = [page(first, 1, 3), page(second, 2, 3)];
    await feed.loadFirst();

    await Promise.all([feed.loadNext(), feed.loadNext(), feed.loadNext()]);

    expect(loadList.calls.length).toBe(2);
    expect(loadList.calls.map((c) => c.page)).toEqual([1, 2]);
  });

  it('stops asking once the last page is loaded', async () => {
    loadList.answers = [page(first, 1, 1)];
    await feed.loadFirst();

    await feed.loadNext();
    await feed.loadNext();

    expect(loadList.calls.length).toBe(1);
  });

  /**
   * A failed second page is a notice, not a reset: the first page stays on
   * screen and a retry asks for the page that failed, from where the person is.
   */
  it('keeps the loaded artworks when the next page fails, and retries that page', async () => {
    loadList.answers = [page(first, 1, 3), null, page(second, 2, 3)];
    await feed.loadFirst();

    await feed.loadNext();

    expect(feed.error()).toBe('No se pudieron cargar las obras.');
    expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);

    await feed.retry();

    expect(loadList.calls.map((c) => c.page)).toEqual([1, 2, 2]);
    expect(feed.error()).toBeNull();
    expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2', 'g3', 'g4']);
  });

  it('retries the first page when nothing could be loaded at all', async () => {
    loadList.answers = [null, page(first, 1, 1)];
    await feed.loadFirst();
    expect(feed.items()).toEqual([]);
    expect(feed.error()).not.toBeNull();

    await feed.retry();

    expect(loadList.calls.map((c) => c.page)).toEqual([1, 1]);
    expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);
  });

  it('reports loading only while a request is in flight', async () => {
    loadList.answers = [page(first, 1, 1)];

    const pending = feed.loadFirst();
    expect(feed.loading()).toBeTrue();
    await pending;

    expect(feed.loading()).toBeFalse();
  });

  describe('refresh', () => {
    const fresh = [graffiti('n1'), graffiti('g1')];
    const ids = () => feed.items().map((g) => g.id);

    /** A request the test settles by hand. */
    function hold() {
      let resolve!: (res: PaginatedResponse<Graffiti>) => void;
      const promise = new Promise<PaginatedResponse<Graffiti>>((r) => (resolve = r));
      spyOn(loadList, 'execute').and.returnValue(promise);
      return resolve;
    }

    beforeEach(async () => {
      loadList.answers = [page(first, 1, 3), page(second, 2, 3)];
      await feed.loadFirst();
      await feed.loadNext();
      loadList.calls = [];
    });

    it('asks for the first page and replaces everything loaded with it', async () => {
      loadList.answers = [page(fresh, 1, 2), page(second, 2, 2)];
      const before = feed.revision();

      await feed.refresh();

      expect(loadList.calls).toEqual([{ ...NEAR, page: 1, perPage: GraffitiFeedService.PAGE_SIZE }]);
      expect(ids()).toEqual(['n1', 'g1']);
      expect(feed.revision()).toBe(before + 1);

      await feed.loadNext();
      expect(loadList.calls[1].page).toBe(2);
    });

    it('keeps the artworks until the response arrives, and launches no other request', async () => {
      const resolve = hold();

      const pending = feed.refresh();
      void feed.refresh();
      void feed.loadNext();
      await flush();

      expect(feed.refreshing()).toBeTrue();
      expect(ids()).toEqual(['g1', 'g2', 'g3', 'g4']);
      expect(loadList.execute).toHaveBeenCalledTimes(1);

      resolve(page(fresh, 1, 1));
      await pending;

      expect(feed.refreshing()).toBeFalse();
      expect(ids()).toEqual(['n1', 'g1']);
    });

    it('keeps the artworks when it fails, says so, and can be retried', async () => {
      loadList.answers = [null, page(fresh, 1, 1)];
      const before = feed.revision();

      await feed.refresh();

      expect(feed.refreshError()).toBe('No se pudo actualizar el feed.');
      expect(feed.refreshing()).toBeFalse();
      expect(ids()).toEqual(['g1', 'g2', 'g3', 'g4']);
      expect(feed.revision()).toBe(before);

      await feed.refresh();

      expect(feed.refreshError()).toBeNull();
      expect(ids()).toEqual(['n1', 'g1']);
    });

    describe('with a slow position', () => {
      afterEach(() => jasmine.clock().uninstall());

      it('does not count the wait for the position against the 10 seconds', async () => {
        jasmine.clock().install();
        let locate!: (c: Coordinates) => void;
        spyOn(geolocation, 'getCurrentPosition').and.returnValue(
          new Promise<Coordinates>((r) => (locate = r)),
        );
        loadList.answers = [page(fresh, 1, 1)];

        const pending = feed.refresh();
        jasmine.clock().tick(15_000);
        locate(DEVICE);
        await pending;

        expect(feed.refreshError()).toBeNull();
        expect(ids()).toEqual(['n1', 'g1']);
        expect(loadList.calls[0].latitude).toBe(SENT.latitude);
      });

      it('still gives up after 10 seconds once the position is in and the request hangs', async () => {
        jasmine.clock().install();
        const resolve = hold();
        const pending = feed.refresh();
        await untilCalled(loadList.execute as jasmine.Spy);

        jasmine.clock().tick(10_000);
        await pending;

        expect(feed.refreshError()).not.toBeNull();
        expect(feed.refreshing()).toBeFalse();
        resolve(page(fresh, 1, 1));
      });
    });

    describe('with no answer', () => {
      // Not inside the test: without the timeout it hangs and never reaches its own cleanup.
      afterEach(() => jasmine.clock().uninstall());

      it('gives up after 10 seconds and ignores a response that arrives later', async () => {
        jasmine.clock().install();
        const resolve = hold();
        const pending = feed.refresh();
        await untilCalled(loadList.execute as jasmine.Spy);

        jasmine.clock().tick(9_999);
        expect(feed.refreshing()).toBeTrue();
        jasmine.clock().tick(1);
        await pending;

        expect(feed.refreshError()).not.toBeNull();
        expect(feed.refreshing()).toBeFalse();

        resolve(page(fresh, 1, 1));
        await Promise.resolve();
        expect(ids()).toEqual(['g1', 'g2', 'g3', 'g4']);
      });
    });

    it('discards a next page that was in flight when the refresh replaced the list', async () => {
      let late!: (res: PaginatedResponse<Graffiti>) => void;
      spyOn(loadList, 'execute').and.returnValues(
        new Promise<PaginatedResponse<Graffiti>>((r) => (late = r)),
        Promise.resolve(page(fresh, 1, 3)),
      );
      const next = feed.loadNext();

      await feed.refresh();
      late(page([graffiti('g5')], 3, 3));
      await next;

      expect(ids()).toEqual(['n1', 'g1']);
      expect(feed.loading()).toBeFalse();
    });

    it('asks for the next page skipped during a refresh that then failed', async () => {
      loadList.answers = [null, page([graffiti('g5')], 3, 3)];

      const pending = feed.refresh();
      await feed.loadNext();
      await pending;
      await new Promise((r) => setTimeout(r));

      expect(loadList.calls.map((c) => c.page)).toEqual([1, 3]);
      expect(ids()).toEqual(['g1', 'g2', 'g3', 'g4', 'g5']);
    });

    it('keeps the refresh and the next page failures apart', async () => {
      loadList.answers = [null, null, page([graffiti('g5')], 3, 3)];

      await feed.refresh();
      await feed.loadNext();

      expect(feed.refreshError()).not.toBeNull();
      expect(feed.error()).not.toBeNull();

      await feed.retry();

      expect(loadList.calls.map((c) => c.page)).toEqual([1, 3, 3]);
      expect(ids()).toEqual(['g1', 'g2', 'g3', 'g4', 'g5']);
    });

    it('drops the refresh notice on request, leaving the next page one', async () => {
      loadList.answers = [null, null];
      await feed.refresh();
      await feed.loadNext();

      feed.dismissRefreshError();

      expect(feed.refreshError()).toBeNull();
      expect(feed.error()).not.toBeNull();
    });
  });

  describe('filters', () => {
    const SIZE = GraffitiFeedService.PAGE_SIZE;

    it('sends the chosen categories and artists, several values joined by the API', async () => {
      loadList.answers = [page(first, 1, 1)];
      const chosen: FeedFilters = {
        category: [CATEGORY_A, CATEGORY_B], artist: [ARTIST, 'unidentified'], radius: 250, sort: 'oldest' as const,
      };

      await feed.applyFilters(chosen);

      expect(loadList.calls).toEqual([{
        category: [CATEGORY_A, CATEGORY_B],
        artist: [ARTIST, 'unidentified'],
        sort: 'oldest' as const,
        ...SENT,
        radius: 250,
        page: 1,
        perPage: SIZE,
      }]);
    });

    it('sends no radius for "Todo", and keeps nearest first', async () => {
      loadList.answers = [page(first, 1, 1)];

      await feed.applyFilters({ ...defaultFeedFilters(), radius: null });

      expect(loadList.calls[0]).toEqual({ sort: 'nearest' as const, ...SENT, page: 1, perPage: SIZE });
    });

    it('applying starts the list again from the first page, with the loading state on', async () => {
      loadList.answers = [page(first, 1, 3), page(second, 2, 3), page([graffiti('n1')], 1, 1)];
      await feed.loadFirst();
      await feed.loadNext();

      const pending = feed.applyFilters({ ...defaultFeedFilters(), radius: 250 });
      expect(feed.loading()).toBeTrue();
      expect(feed.replacing()).toBeTrue();
      await pending;
      expect(feed.replacing()).toBeFalse();

      expect(loadList.calls.at(-1)).toEqual({ ...SENT, sort: 'nearest' as const, radius: 250, page: 1, perPage: SIZE });
      expect(feed.items().map((g) => g.id)).toEqual(['n1']);
      expect(feed.loading()).toBeFalse();
    });

    it('keeps the artworks when "Ampliar" fails on the first page', async () => {
      loadList.answers = [page(first, 1, 2)];
      await feed.loadFirst();
      loadList.answers = [null];

      await feed.applyFilters({ ...defaultFeedFilters(), radius: null });

      expect(feed.error()).toBe('No se pudieron cargar las obras.');
      expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);
    });

    it('keeps the artworks when "Limpiar" fails on the first page', async () => {
      loadList.answers = [page(first, 1, 2)];
      await feed.loadFirst();
      loadList.answers = [null];

      await feed.applyFilters(resetOffered(feed.filters(), true));

      expect(feed.error()).toBe('No se pudieron cargar las obras.');
      expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);

      loadList.answers = [page(second, 1, 1)];
      const reads = geolocation.calls;
      await feed.retry();

      // A retry of a failed first page starts over, so it reads the position again.
      expect(geolocation.calls).toBe(reads + 1);
      expect(loadList.calls.at(-1)).toEqual(jasmine.objectContaining({ page: 1 }));
      expect(feed.error()).toBeNull();
      expect(feed.items().map((g) => g.id)).toEqual(['g3', 'g4']);
    });

    it('a refresh failure does not outlive the list that starts after it: loadFirst', async () => {
      loadList.answers = [null];
      await feed.refresh();
      expect(feed.refreshError()).not.toBeNull();

      loadList.answers = [page(first, 1, 1)];
      await feed.loadFirst();

      expect(feed.refreshError()).toBeNull();
    });

    it('a refresh failure does not outlive the list that starts after it: applied filters', async () => {
      loadList.answers = [null];
      await feed.refresh();
      expect(feed.refreshError()).not.toBeNull();

      loadList.answers = [page(first, 1, 1)];
      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250 });

      expect(feed.refreshError()).toBeNull();
    });

    it('keeps the artworks when the position is retried and the first page fails', async () => {
      geolocation.answer = new LocationError('permission_denied');
      loadList.answers = [page(first, 1, 2)];
      await feed.loadFirst();

      geolocation.answer = DEVICE;
      loadList.answers = [null];
      await feed.loadFirst();

      expect(feed.error()).toBe('No se pudieron cargar las obras.');
      expect(feed.position()).toEqual(SENT);
      expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);

      loadList.answers = [page(second, 1, 1)];
      await feed.retry();

      expect(feed.error()).toBeNull();
      expect(feed.items().map((g) => g.id)).toEqual(['g3', 'g4']);
    });

    it('a next page asked after the first page failed reads the position again, and asks for the first page', async () => {
      geolocation.answer = new LocationError('permission_denied');
      loadList.answers = [page(first, 1, 2)];
      await feed.loadFirst();

      geolocation.answer = DEVICE;
      loadList.answers = [null];
      await feed.loadFirst();
      const reads = geolocation.calls;

      loadList.answers = [page(second, 1, 1)];
      await feed.loadNext();

      expect(geolocation.calls).toBe(reads + 1);
      expect(loadList.calls.at(-1)).toEqual({ ...NEAR, page: 1, perPage: SIZE });
      expect(feed.position()).toEqual(SENT);
      expect(feed.error()).toBeNull();
      expect(feed.items().map((g) => g.id)).toEqual(['g3', 'g4']);
    });

    it('shows the first artwork once the filters are applied, and not before', async () => {
      loadList.answers = [page(first, 1, 1)];
      await feed.loadFirst();
      const before = feed.revision();
      loadList.answers = [page(second, 1, 1)];

      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250 });

      expect(feed.revision()).toBe(before + 1);
    });

    it('clears the previous results when "Aplicar" fails on the first page, and retries from the start', async () => {
      loadList.answers = [page(first, 1, 2), page(second, 2, 2)];
      await feed.loadFirst();
      await feed.loadNext();
      const before = feed.revision();
      loadList.answers = [null, page([graffiti('n1')], 1, 1)];

      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250 }, { emptyOnFailure: true });

      expect(feed.error()).toBe('No se pudieron cargar las obras.');
      expect(feed.items()).toEqual([]);
      expect(feed.revision()).toBe(before);

      await feed.retry();

      expect(loadList.calls.at(-1)).toEqual(jasmine.objectContaining({ page: 1, radius: 250 }));
      expect(feed.error()).toBeNull();
      expect(feed.items().map((g) => g.id)).toEqual(['n1']);
    });

    it('drops a refresh answered after the filters were applied, and clears its own wait', async () => {
      loadList.answers = [page(first, 1, 1)];
      await feed.loadFirst();
      let release!: (value: PaginatedResponse<Graffiti>) => void;
      spyOn(loadList, 'execute').and.returnValues(
        new Promise<PaginatedResponse<Graffiti>>((resolve) => (release = resolve)),
        Promise.resolve(page([graffiti('n1')], 1, 1)),
      );

      const refreshing = feed.refresh();
      await untilCalled(loadList.execute as jasmine.Spy);
      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250 });
      release(page([graffiti('stale')], 1, 1));
      await refreshing;

      expect(feed.items().map((g) => g.id)).toEqual(['n1']);
      expect(feed.refreshing()).toBeFalse();
      expect(feed.refreshError()).toBeNull();
    });

    it('keeps the position read when the list opens for its later pages', async () => {
      loadList.answers = [page(first, 1, 3), page(second, 2, 3)];

      await feed.loadFirst();
      await feed.loadNext();

      expect(geolocation.calls).toBe(1);
      expect(loadList.calls.map((c) => [c.latitude, c.longitude])).toEqual([[SENT.latitude, SENT.longitude], [SENT.latitude, SENT.longitude]]);
    });

    it('reads the position again when the filters change', async () => {
      loadList.answers = [page(first, 1, 1)];
      await feed.loadFirst();

      loadList.answers = [page(first, 1, 1)];
      await feed.applyFilters(defaultFeedFilters());

      expect(geolocation.calls).toBe(2);
    });

    it('reads the position again on refresh', async () => {
      loadList.answers = [page(first, 1, 1), page(second, 1, 1)];
      await feed.loadFirst();

      await feed.refresh();

      expect(geolocation.calls).toBe(2);
    });

    it('exposes what the list applies: the chosen filters while there is a position', async () => {
      loadList.answers = [page(first, 1, 1)];
      const chosen = { ...defaultFeedFilters(), radius: 500, sort: 'oldest' as const };

      await feed.applyFilters(chosen);

      expect(feed.filters()).toEqual(chosen);
      expect(feed.applied()).toEqual(chosen);
    });
  });

  describe('without a position', () => {
    const SIZE = GraffitiFeedService.PAGE_SIZE;

    it('asks for the permission when the list opens', async () => {
      loadList.answers = [page(first, 1, 1)];

      await feed.loadFirst();

      expect(geolocation.calls).toBe(1);
    });

    it('lists the chosen category and artist in the order chosen, with no distance', async () => {
      geolocation.answer = new LocationError('permission_denied');
      loadList.answers = [page(first, 1, 1)];

      await feed.applyFilters({
        category: [CATEGORY_A], artist: [ARTIST], radius: 250, sort: 'oldest' as const,
      });

      expect(loadList.calls).toEqual([{
        category: [CATEGORY_A], artist: [ARTIST], sort: 'oldest' as const, page: 1, perPage: SIZE,
      }]);
      expect(feed.position()).toBeNull();
      expect(feed.applied().radius).toBeNull();
      expect(feed.applied().sort).toBe('oldest');
    });

    it('lists newest first when the order chosen is nearest, which needs a position', async () => {
      geolocation.answer = new LocationError('permission_denied');
      loadList.answers = [page(first, 1, 1)];

      await feed.applyFilters(defaultFeedFilters());

      expect(loadList.calls[0]).toEqual({ ...NO_POSITION, page: 1, perPage: SIZE });
      expect(feed.applied().sort).toBe('latest');
      expect(feed.filters().sort).toBe('nearest');
    });

    it('keeps the order chosen without a position and sends it again with the position', async () => {
      geolocation.answer = new LocationError('permission_denied');
      loadList.answers = [page(first, 1, 2)];
      await feed.applyFilters({ ...defaultFeedFilters(), sort: 'oldest' as const });
      expect(loadList.calls[0]).toEqual({ sort: 'oldest' as const, page: 1, perPage: SIZE });

      geolocation.answer = DEVICE;
      loadList.answers = [page(second, 1, 1)];
      await feed.refresh();

      expect(loadList.calls.at(-1)).toEqual({ ...SENT, sort: 'oldest' as const, radius: 1000, page: 1, perPage: SIZE });
      expect(feed.applied().sort).toBe('oldest');
    });

    it('keeps the chosen distance and order while it is not applied', async () => {
      geolocation.answer = new LocationError('unavailable');
      loadList.answers = [page(first, 1, 1)];

      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250, sort: 'oldest' as const });

      expect(feed.filters()).toEqual({ ...defaultFeedFilters(), radius: 250, sort: 'oldest' as const });
    });

    it('reports why there is no position: refused, switched off, or no answer', async () => {
      const reasons = ['permission_denied', 'unavailable', 'timeout'] as const;

      for (const reason of reasons) {
        geolocation.answer = new LocationError(reason);
        loadList.answers = [page(first, 1, 1)];

        await feed.loadFirst();

        expect(feed.locationFailure()).toBe(reason);
      }
    });

    it('treats a failure of any other kind as unavailable', async () => {
      geolocation.answer = new Error('plugin exploded');
      loadList.answers = [page(first, 1, 1)];

      await feed.loadFirst();

      expect(feed.locationFailure()).toBe('unavailable');
      expect(feed.error()).toBeNull();
    });

    it('still pages the list, without a position', async () => {
      geolocation.answer = new LocationError('timeout');
      loadList.answers = [page(first, 1, 3), page(second, 2, 3)];
      await feed.loadFirst();

      await feed.loadNext();

      expect(loadList.calls[1]).toEqual({ ...NO_POSITION, page: 2, perPage: SIZE });
      expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2', 'g3', 'g4']);
    });

    it('retries the position: the list starts again with it and the choices come back', async () => {
      geolocation.answer = new LocationError('permission_denied');
      loadList.answers = [page(first, 1, 3)];
      await feed.applyFilters({ ...defaultFeedFilters(), radius: 250, sort: 'oldest' as const });

      geolocation.answer = DEVICE;
      loadList.answers = [page(second, 1, 1)];
      await feed.loadFirst();

      expect(loadList.calls.at(-1)).toEqual({ ...SENT, sort: 'oldest' as const, radius: 250, page: 1, perPage: SIZE });
      expect(feed.locationFailure()).toBeNull();
      expect(feed.position()).toEqual(SENT);
      expect(feed.applied()).toEqual({ ...defaultFeedFilters(), radius: 250, sort: 'oldest' as const });
    });

    it('a retry that fails again keeps the list on screen without a position', async () => {
      geolocation.answer = new LocationError('timeout');
      loadList.answers = [page(first, 1, 1), page(second, 1, 1)];
      await feed.loadFirst();

      await feed.loadFirst();

      expect(feed.locationFailure()).toBe('timeout');
      expect(feed.items().map((g) => g.id)).toEqual(['g3', 'g4']);
    });
  });

  describe('position precision', () => {
    it('sends the position with four decimals, not as the device gave it', async () => {
      loadList.answers = [page([graffiti('g1')], 1, 1)];

      await feed.loadFirst();

      expect(loadList.calls[0].latitude).toBe(40.4168);
      expect(loadList.calls[0].longitude).toBe(-3.7038);
    });

    it('breaks a tie at the fifth decimal upwards, negative or not', async () => {
      // 1/32 is exact in binary, so these are true ties, not float noise.
      geolocation.answer = { latitude: -0.03125, longitude: 0.03125 };
      loadList.answers = [page([graffiti('g1')], 1, 1)];

      await feed.loadFirst();

      expect(loadList.calls[0].latitude).toBe(-0.0312);
      expect(loadList.calls[0].longitude).toBe(0.0313);
    });

    it('rounds negative values to the nearest ten-thousandth', async () => {
      geolocation.answer = { latitude: -33.867856, longitude: 151.207329 };
      loadList.answers = [page([graffiti('g1')], 1, 1)];

      await feed.loadFirst();

      expect(loadList.calls[0].latitude).toBe(-33.8679);
      expect(loadList.calls[0].longitude).toBe(151.2073);
    });
  });
});
