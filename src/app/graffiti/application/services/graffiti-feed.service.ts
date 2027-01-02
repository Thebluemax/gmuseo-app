import { computed, inject, Injectable, signal } from '@angular/core';
import { Graffiti } from '../../domain/models/graffiti.model';
import { GraffitiFilters, GraffitiSort } from '../../domain/models/graffiti-filters.model';
import { defaultFeedFilters, effectiveSort, FeedFilters } from '../../domain/models/feed-filters.model';
import { LoadGraffitiListUseCase } from '../usecases/load-graffiti-list.usecase';
import { GeolocationPort } from '../../../shared/domain/ports/geolocation.port';
import { Coordinates, LocationError, LocationFailure } from '../../../shared/domain/geolocation.model';

/**
 * The feed's pages, accumulated. The listing is paginated and the feed is a
 * single vertical run, so pages are appended, never swapped: reaching the last
 * loaded artwork asks for the next page, and a failed page keeps every artwork
 * already on screen and offers a retry from the same place. A manual refresh is the one
 * exception to appending: its first page replaces the list, once it arrives.
 * The one other exception is "Aplicar": if its first page fails, the list is
 * emptied and only the error is shown, since what was on screen belongs to the
 * previous filters.
 *
 * The position is read when a list starts (opening it, applying filters,
 * refreshing) and then reused by every page of that list, so the pages never
 * come from two different points. Without a position the list is still shown,
 * unrestricted by distance, in the order chosen (nearest falls back to newest
 * first); the choices the person made stay in `filters` and apply again once a
 * position comes back.
 */
@Injectable({ providedIn: 'root' })
export class GraffitiFeedService {
  static readonly PAGE_SIZE = 10;
  static readonly REFRESH_TIMEOUT_MS = 10_000;

  private loadList = inject(LoadGraffitiListUseCase);
  private geolocation = inject(GeolocationPort);

  readonly items = signal<Graffiti[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  /** The first page of a list that starts over is on its way: the list on screen stays, under a progress mark. */
  readonly replacing = signal(false);

  readonly refreshing = signal(false);
  readonly refreshError = signal<string | null>(null);
  /** Goes up each time a refresh replaces the list: whoever holds a position in it starts over. */
  readonly revision = signal(0);

  /** The choices made in the filters sheet, as chosen. */
  readonly filters = signal<FeedFilters>(defaultFeedFilters());
  /** The reference position the current list is read from; `null` while there is none. */
  readonly position = signal<Coordinates | null>(null);
  /** Why there is no position, when there is none. `null` while it is known. */
  readonly locationFailure = signal<LocationFailure | null>(null);

  /**
   * What the list actually applies. Without a position: no distance, and nearest
   * becomes newest first; a chosen "Más antiguas" still applies.
   */
  readonly applied = computed<FeedFilters>(() => {
    const chosen = this.filters();
    if (this.position() !== null) return chosen;
    return { ...chosen, radius: null, sort: effectiveSort(chosen.sort, false) };
  });

  private page = 0;
  private lastPage: number | null = null;
  /**
   * The order of the list on screen when it is not the chosen one: set by
   * `loadFirst({ sort })` and kept by the pages of that list. `null` is the
   * chosen order. Cleared by a refresh and by applying filters.
   */
  private sortOverride: GraffitiSort | null = null;
  /** Changes when a list starts over, so a page requested before it is dropped. */
  private generation = 0;
  /** A next page was skipped or dropped by a refresh; owed if that refresh fails. */
  private nextPending = false;

  /**
   * First page, from scratch. Reads the position first, so this is also the
   * retry after a position was refused or missing.
   */
  async loadFirst(options: FirstPageOptions = {}): Promise<void> {
    this.generation++;
    this.page = 0;
    this.lastPage = null;
    this.nextPending = false;
    if (options.sort !== undefined) this.sortOverride = options.sort;
    // A list that starts over is not the refresh that failed before it.
    this.refreshError.set(null);
    await this.loadPage(1, true, options.emptyOnFailure ?? false);
  }

  /**
   * Applies the chosen filters: the list starts again from the first page, and
   * shows the first artwork once it arrives. Only "Aplicar" in the sheet passes
   * `emptyOnFailure`: then a first page that fails empties the list, since what is
   * on screen belongs to the previous filters.
   */
  async applyFilters(filters: FeedFilters, options: FirstPageOptions = {}): Promise<void> {
    this.filters.set(filters);
    // A new list of the chosen filters is in the chosen order.
    await this.loadFirst({ ...options, sort: null });
    if (this.error() === null) this.revision.update((n) => n + 1);
  }

  /**
   * The page after the last one loaded. A no-op while a request is in flight
   * or once the listing is exhausted, so reaching the end twice — or an end
   * that is also the beginning — never asks for the same page twice.
   */
  async loadNext(): Promise<void> {
    if (this.refreshing()) {
      this.nextPending = true;
      return;
    }
    if (this.loading()) return;
    // No first page loaded yet (it failed): what is owed is that first page, read from the start.
    if (this.page === 0) {
      await this.loadFirst();
      return;
    }
    if (this.lastPage !== null && this.page >= this.lastPage) return;
    await this.loadPage(this.page + 1, false, false);
  }

  /** After a failure: whatever page was being asked for, from the same spot. */
  async retry(): Promise<void> {
    if (this.page === 0) await this.loadFirst();
    else await this.loadNext();
  }

  /**
   * The listing from the start, with the position read again. What is loaded
   * stays until the response arrives, and stays for good if it fails or takes
   * too long.
   */
  async refresh(): Promise<void> {
    if (this.refreshing()) return;
    this.generation++;
    const generation = this.generation;
    // A next page skipped by this refresh is owed. If the request interrupted was a
    // first page (page 0), that owed page is page 1: loadNext asks for it.
    this.nextPending = this.loading();
    this.loading.set(false);
    this.replacing.set(false);
    this.refreshing.set(true);
    this.refreshError.set(null);
    try {
      // The position has its own wait (the device's); the 10 seconds cover the request only.
      await this.locate();
      // A refresh is in the chosen order: the one-off order of a publish ends here.
      const res = await withTimeout(this.requestPage(1, null), GraffitiFeedService.REFRESH_TIMEOUT_MS);
      // Filters applied meanwhile start a list of their own: this answer is stale.
      if (generation !== this.generation) {
        this.refreshing.set(false);
        return;
      }
      this.sortOverride = null;
      this.items.set(res.data);
      this.page = 1;
      this.lastPage = res.meta.last_page;
      this.error.set(null);
      this.nextPending = false;
      this.revision.update((n) => n + 1);
      this.refreshing.set(false);
    } catch {
      this.refreshing.set(false);
      if (generation !== this.generation) return;
      this.refreshError.set('No se pudo actualizar el feed.');
      if (this.nextPending) void this.loadNext();
    }
  }

  /** The person carried on without retrying: the failed refresh is no longer news. */
  dismissRefreshError(): void {
    this.refreshError.set(null);
  }

  /**
   * Reads the position and keeps it for the pages of this list. It asks for the
   * permission when the app does not have it yet. It never throws: a refusal or
   * a missing fix becomes `locationFailure`, and the list goes on without it.
   */
  private async locate(): Promise<void> {
    try {
      const { latitude, longitude } = await this.geolocation.getCurrentPosition();
      this.position.set({ latitude: roundCoordinate(latitude), longitude: roundCoordinate(longitude) });
      this.locationFailure.set(null);
    } catch (err) {
      this.position.set(null);
      this.locationFailure.set(err instanceof LocationError ? err.reason : 'unavailable');
    }
  }

  /** A page of the list on screen, in its order: the one-off order unless `sort` says otherwise. */
  private requestPage(page: number, sort: GraffitiSort | null = this.sortOverride) {
    return this.loadList.execute({ ...this.query(sort), page, perPage: GraffitiFeedService.PAGE_SIZE });
  }

  /** The filters the API gets, from what the list applies and the position it was read from. */
  private query(sort: GraffitiSort | null): GraffitiFilters {
    const applied = this.applied();
    const position = this.position();
    const query: GraffitiFilters = { sort: sort ?? applied.sort };
    if (applied.category.length) query.category = applied.category;
    if (applied.artist.length) query.artist = applied.artist;
    if (position) {
      query.latitude = position.latitude;
      query.longitude = position.longitude;
    }
    if (applied.radius != null) query.radius = applied.radius;
    return query;
  }

  private async loadPage(page: number, locate: boolean, emptyOnFailure: boolean): Promise<void> {
    const generation = this.generation;
    this.loading.set(true);
    this.replacing.set(page === 1);
    this.error.set(null);
    try {
      if (locate) await this.locate();
      const res = await this.requestPage(page);
      if (generation !== this.generation) return;
      this.items.update((prev) => (page === 1 ? res.data : [...prev, ...res.data]));
      this.page = page;
      this.lastPage = res.meta.last_page;
    } catch {
      if (generation === this.generation) {
        this.error.set('No se pudieron cargar las obras.');
        // Only when the filters are new: a first page that fails then leaves nothing of the list before.
        if (page === 1 && emptyOnFailure) this.items.set([]);
        if (page === 1) {
          this.page = 0;
          this.lastPage = null;
        }
      }
    } finally {
      if (generation === this.generation) {
        this.loading.set(false);
        this.replacing.set(false);
      }
    }
  }
}

/** How a list's first page is loaded. `emptyOnFailure`: a failure empties the list (only "Aplicar" does). */
export interface FirstPageOptions {
  emptyOnFailure?: boolean;
  /**
   * The order of this list when it is not the chosen one (`latest` after a
   * publish). `null` chooses the chosen order again; absent keeps the one the
   * list has.
   */
  sort?: GraffitiSort | null;
}

/**
 * Four decimals is about 11 metres: enough for "what is near me", and it keeps
 * the exact spot out of the query string.
 *
 * Ties (a fifth decimal of exactly 5, with nothing after it) follow
 * `Math.round`: up, towards +infinity. So -0.03125 becomes -0.0312 and
 * 0.03125 becomes 0.0313. The spec does not fix the tie; the test pins this.
 */
function roundCoordinate(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** Rejects if `request` has not settled in `ms`; whatever it answers later is ignored. */
function withTimeout<T>(request: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    request.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
