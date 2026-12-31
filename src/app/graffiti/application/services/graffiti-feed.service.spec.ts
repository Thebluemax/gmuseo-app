import { TestBed } from '@angular/core/testing';

import { GraffitiFeedService } from './graffiti-feed.service';
import { LoadGraffitiListUseCase } from '../usecases/load-graffiti-list.usecase';
import { Graffiti } from '../../domain/models/graffiti.model';
import { GraffitiFilters } from '../../domain/models/graffiti-filters.model';
import { PaginatedResponse } from '../../../shared/domain/pagination.model';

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

  const first = [graffiti('g1'), graffiti('g2')];
  const second = [graffiti('g3'), graffiti('g4')];

  beforeEach(() => {
    loadList = new FakeLoadList();
    TestBed.configureTestingModule({
      providers: [{ provide: LoadGraffitiListUseCase, useValue: loadList }],
    });
    feed = TestBed.inject(GraffitiFeedService);
  });

  it('loads the first page newest first', async () => {
    loadList.answers = [page(first, 1, 3)];

    await feed.loadFirst();

    expect(loadList.calls).toEqual([{ sort: 'latest', page: 1, perPage: GraffitiFeedService.PAGE_SIZE }]);
    expect(feed.items().map((g) => g.id)).toEqual(['g1', 'g2']);
    expect(feed.error()).toBeNull();
  });

  /** Reaching the end asks for page + 1 and appends; nothing already shown moves. */
  it('appends the next page after the current one', async () => {
    loadList.answers = [page(first, 1, 3), page(second, 2, 3)];
    await feed.loadFirst();

    await feed.loadNext();

    expect(loadList.calls[1]).toEqual({ sort: 'latest', page: 2, perPage: GraffitiFeedService.PAGE_SIZE });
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

      expect(loadList.calls).toEqual([{ sort: 'latest', page: 1, perPage: GraffitiFeedService.PAGE_SIZE }]);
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

    describe('with no answer', () => {
      // Not inside the test: without the timeout it hangs and never reaches its own cleanup.
      afterEach(() => jasmine.clock().uninstall());

      it('gives up after 10 seconds and ignores a response that arrives later', async () => {
        jasmine.clock().install();
        const resolve = hold();
        const pending = feed.refresh();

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
});
