import {
  Component, computed, effect, inject, OnInit, untracked, viewChild,
} from '@angular/core';
import {
  IonButton, IonContent, IonIcon, IonInfiniteScroll, IonInfiniteScrollContent, IonRefresher,
  IonRefresherContent, IonSpinner, InfiniteScrollCustomEvent, ModalController, RefresherCustomEvent,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { CategoryService } from '../../../catalog/application/category.service';
import { GraffitiFeedCardComponent } from '../components/graffiti-feed-card/graffiti-feed-card';
import { GraffitiFiltersSheetComponent } from '../graffiti-filters-sheet/graffiti-filters-sheet';
import {
  activeFilterCount, FeedFilters, resetOffered, withoutDistance,
} from '../../domain/models/feed-filters.model';
import { formatDistance } from '../format/feed-format';
import { environment } from 'src/environments/environment';
import { LocationFailure } from '../../../shared/domain/geolocation.model';

/** What the person reads when the list has no position, by the reason it has none. */
const LOCATION_MESSAGES: Record<LocationFailure, string> = {
  permission_denied: 'No tenemos permiso de ubicación. Mostramos las obras más recientes, sin distancias.',
  unavailable: 'No podemos saber dónde estás. Mostramos las obras más recientes, sin distancias.',
  timeout: 'No llegó tu posición a tiempo. Mostramos las obras más recientes, sin distancias.',
};
import { preloadImage } from '../components/graffiti-feed-card/preload-image';

/**
 * Explorar: the feed as a list of artwork cards, one above the other. The
 * vertical gesture moves between artworks; each card's horizontal gesture
 * moves between its photos. Pages accumulate as the person scrolls, and a
 * refresh (pulling down at the top, or the refresh button) starts the list
 * over from the first artwork.
 */
@Component({
  selector: 'gm-graffiti',
  templateUrl: './graffiti.page.html',
  styleUrls: ['./graffiti.page.scss'],
  imports: [
    IonButton, IonContent, IonIcon, IonInfiniteScroll, IonInfiniteScrollContent, IonRefresher,
    IonRefresherContent, IonSpinner,
    GraffitiFeedCardComponent,
  ],
})
export class GraffitiPage implements OnInit {
  readonly feed = inject(GraffitiFeedService);
  /** The one visible name, from the environment (decision 9 of diseno-app-v1). */
  readonly appName = environment.appName;
  private categoryService = inject(CategoryService);
  private modals = inject(ModalController);

  private content = viewChild(IonContent);

  /** The number on the "Filtros" button: the sections offered that differ from their defaults. */
  readonly filtersCount = computed(
    () => activeFilterCount(this.feed.filters(), this.feed.position() !== null),
  );

  /**
   * An empty list can widen its distance only when no other choice differs from
   * its default (then "Limpiar filtros" is offered instead) and a distance is
   * applied. Without a position the applied distance is "Todo", so nothing is offered.
   */
  readonly canWiden = computed(
    () => this.filtersCount() === 0 && this.feed.applied().radius !== null,
  );

  /** What the empty list says: the failure if there is one, else why nothing is shown. */
  readonly emptyMessage = computed(() => {
    const failure = this.feed.refreshError() ?? this.feed.error();
    if (failure) return failure;
    if (this.filtersCount() > 0) return 'Ninguna obra cumple los filtros elegidos.';
    const radius = this.feed.applied().radius;
    if (this.canWiden() && radius !== null) return `No hay obras a menos de ${formatDistance(radius)}.`;
    return 'No hay graffitis disponibles.';
  });

  /** Category id → name, from the catalogue. A card whose category is not here shows none. */
  private categoryNames = computed(
    () => new Map(this.categoryService.categories().map((c) => [c.id, c.name])),
  );

  constructor() {
    addIcons({ refreshOutline });

    // A replaced list (a refresh) starts at its first artwork, not where the person was.
    effect(() => {
      if (this.feed.revision() === 0) return;
      untracked(() => void this.content()?.scrollToTop());
    });
  }

  ngOnInit(): void {
    void this.feed.loadFirst();
    void this.categoryService.loadList();
  }

  categoryName(id: string): string | null {
    return this.categoryNames().get(id) ?? null;
  }

  /** The card at `index` is on screen: the first photo of the next artwork is fetched now. */
  onCardVisible(index: number): void {
    const next = this.feed.items()[index + 1]?.photos[0];
    if (next) preloadImage(next.files.md);
  }

  /** Pulled down with the list at the top: the first page again, with the same filters and order. */
  async onPull(event: RefresherCustomEvent): Promise<void> {
    await this.feed.refresh();
    event.target.complete();
  }

  /** Reached the end of what is loaded: the next page, with no action from the person. */
  async onInfinite(event: InfiniteScrollCustomEvent): Promise<void> {
    await this.feed.loadNext();
    event.target.complete();
  }

  onRefresh(): void {
    void this.feed.refresh();
  }

  onRetry(): void {
    void this.feed.retry();
  }

  /** The offered sections back to their defaults, and the list starts over with them. */
  onClearFilters(): void {
    void this.feed.applyFilters(resetOffered(this.feed.filters(), this.feed.position() !== null));
  }

  /** The same choices without the distance limit: the list starts over. */
  onWiden(): void {
    void this.feed.applyFilters(withoutDistance(this.feed.filters()));
  }

  /** Reads the position again and starts the list over with it, keeping the choices made. */
  onRetryLocation(): void {
    void this.feed.loadFirst();
  }

  locationMessage(reason: LocationFailure): string {
    return LOCATION_MESSAGES[reason];
  }

  /**
   * Opens the filters sheet with what the list applies. Only "Aplicar" changes
   * the list; any other way out leaves it as it was.
   */
  async onFilters(): Promise<void> {
    const modal = await this.modals.create({
      component: GraffitiFiltersSheetComponent,
      componentProps: { initial: this.feed.filters(), hasPosition: this.feed.position() !== null },
    });
    await modal.present();
    const { data, role } = await modal.onDidDismiss<FeedFilters>();
    if (role === 'apply' && data) await this.feed.applyFilters(data);
  }
}
