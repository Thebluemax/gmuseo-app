import { inject, Injectable, signal } from '@angular/core';
import { ArtistRepository } from '../domain/artist.repository';
import { Artist } from '../domain/artist.model';

@Injectable({ providedIn: 'root' })
export class ArtistService {
  /** The API's maximum page size, so a full catalogue takes the fewest requests. */
  static readonly ALL_PAGE_SIZE = 100;

  private repo = inject(ArtistRepository);

  readonly artists = signal<Artist[]>([]);
  readonly selected = signal<Artist | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  async loadList(page = 1): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const result = await this.repo.getList({ page });
      this.artists.set(result.data);
    } catch {
      this.error.set('No se pudo cargar los artistas.');
    } finally {
      this.loading.set(false);
    }
  }

  /**
   * The whole catalogue, page after page, for pickers that need every artist.
   * The list is replaced only once every page has arrived: a failure in the
   * middle leaves the previous list in place and sets `error`.
   */
  async loadAll(perPage = ArtistService.ALL_PAGE_SIZE): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const all: Artist[] = [];
      let page = 1;
      let lastPage = 1;
      do {
        const result = await this.repo.getList({ page, perPage });
        all.push(...result.data);
        lastPage = result.meta.last_page;
        page++;
      } while (page <= lastPage);
      this.artists.set(all);
    } catch {
      this.error.set('No se pudo cargar los artistas.');
    } finally {
      this.loading.set(false);
    }
  }

  async loadOne(id: string): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    this.selected.set(null);
    try {
      this.selected.set(await this.repo.getById(id));
    } catch {
      this.error.set('No se pudo cargar el artista.');
    } finally {
      this.loading.set(false);
    }
  }
}
