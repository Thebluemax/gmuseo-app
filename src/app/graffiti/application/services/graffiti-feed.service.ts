import { inject, Injectable, signal } from '@angular/core';
import { Graffiti } from '../../domain/models/graffiti.model';
import { LoadGraffitiListUseCase } from '../usecases/load-graffiti-list.usecase';

/**
 * The feed's pages, accumulated. The listing is paginated and the feed is a
 * single vertical run, so pages are appended, never swapped: reaching the last
 * loaded artwork asks for the next page, and a failed page keeps every artwork
 * already on screen and offers a retry from the same place. A manual refresh is the one
 * exception to appending: its first page replaces the list, once it arrives.
 */
@Injectable({ providedIn: 'root' })
export class GraffitiFeedService {
  static readonly PAGE_SIZE = 10;
  static readonly REFRESH_TIMEOUT_MS = 10_000;

  private loadList = inject(LoadGraffitiListUseCase);

  readonly items = signal<Graffiti[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly refreshing = signal(false);
  readonly refreshError = signal<string | null>(null);
  /** Goes up each time a refresh replaces the list: whoever holds a position in it starts over. */
  readonly revision = signal(0);

  private page = 0;
  private lastPage: number | null = null;
  /** Changes when a refresh starts, so a page requested before it is dropped. */
  private generation = 0;
  /** A next page was skipped or dropped by a refresh; owed if that refresh fails. */
  private nextPending = false;

  /** First page, from scratch. */
  async loadFirst(): Promise<void> {
    this.page = 0;
    this.lastPage = null;
    await this.loadPage(1);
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
    if (this.lastPage !== null && this.page >= this.lastPage) return;
    await this.loadPage(this.page + 1);
  }

  /** After a failure: whatever page was being asked for, from the same spot. */
  async retry(): Promise<void> {
    if (this.page === 0) await this.loadFirst();
    else await this.loadNext();
  }

  /**
   * The listing from the start. What is loaded stays until the response
   * arrives, and stays for good if it fails or takes too long.
   */
  async refresh(): Promise<void> {
    if (this.refreshing()) return;
    this.generation++;
    this.nextPending = this.loading();
    this.loading.set(false);
    this.refreshing.set(true);
    this.refreshError.set(null);
    try {
      const res = await withTimeout(this.requestPage(1), GraffitiFeedService.REFRESH_TIMEOUT_MS);
      this.items.set(res.data);
      this.page = 1;
      this.lastPage = res.meta.last_page;
      this.error.set(null);
      this.nextPending = false;
      this.revision.update((n) => n + 1);
      this.refreshing.set(false);
    } catch {
      this.refreshError.set('No se pudo actualizar el feed.');
      this.refreshing.set(false);
      if (this.nextPending) void this.loadNext();
    }
  }

  /** The person carried on without retrying: the failed refresh is no longer news. */
  dismissRefreshError(): void {
    this.refreshError.set(null);
  }

  private requestPage(page: number) {
    return this.loadList.execute({ sort: 'latest', page, perPage: GraffitiFeedService.PAGE_SIZE });
  }

  private async loadPage(page: number): Promise<void> {
    const generation = this.generation;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.requestPage(page);
      if (generation !== this.generation) return;
      this.items.update((prev) => (page === 1 ? res.data : [...prev, ...res.data]));
      this.page = page;
      this.lastPage = res.meta.last_page;
    } catch {
      if (generation === this.generation) this.error.set('No se pudieron cargar las obras.');
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
}

/** Rejects if `request` has not settled in `ms`; whatever it answers later is ignored. */
function withTimeout<T>(request: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    request.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
