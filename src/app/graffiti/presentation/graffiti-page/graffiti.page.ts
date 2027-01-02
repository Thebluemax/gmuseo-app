import { Location } from '@angular/common';
import {
  Component, computed, effect, inject, OnInit, untracked, viewChild,
} from '@angular/core';
import {
  IonButton, IonContent, IonIcon, IonInfiniteScroll, IonInfiniteScrollContent, IonRefresher,
  IonRefresherContent, IonSpinner, InfiniteScrollCustomEvent, ModalController, RefresherCustomEvent,
  ToastController,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { refreshOutline } from 'ionicons/icons';
import { CategoryService } from '../../../catalog/application/category.service';
import { LocationFailure } from '../../../shared/domain/geolocation.model';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { PendingPublicationService } from '../../../submission/application/pending-publication.service';
import {
  activeFilterCount, FeedFilters, resetOffered, withoutDistance,
} from '../../domain/models/feed-filters.model';
import { GraffitiFeedCardComponent } from '../components/graffiti-feed-card/graffiti-feed-card';
import { preloadImage } from '../components/graffiti-feed-card/preload-image';
import { formatDistance } from '../format/feed-format';
import { GraffitiFiltersSheetComponent } from '../graffiti-filters-sheet/graffiti-filters-sheet';
import { environment } from 'src/environments/environment';

/** What the person reads when the list has no position, by the reason it has none. */
const LOCATION_MESSAGES: Record<LocationFailure, string> = {
  permission_denied: 'No tenemos permiso de ubicación. Mostramos las obras sin distancias.',
  unavailable: 'No podemos saber dónde estás. Mostramos las obras sin distancias.',
  timeout: 'No llegó tu posición a tiempo. Mostramos las obras sin distancias.',
};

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
  private toast = inject(ToastController);
  private location = inject(Location);
  private pendingPublication = inject(PendingPublicationService);
  /** Whether this page is the one on screen: between its enter and its leave. */
  private onScreen = false;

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
    if (radius !== null) return `No hay obras a menos de ${formatDistance(radius)}.`;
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

    // A publication that ends while the feed is on screen is taken at once; one
    // that ends while the person is elsewhere waits for the next visit.
    effect(() => {
      if (!this.pendingPublication.pending()) return;
      untracked(() => {
        if (!this.onScreen) return;
        this.pendingPublication.take();
        void this.startOver();
      });
    });
  }

  ngOnInit(): void {
    void this.feed.loadFirst();
    void this.categoryService.loadList();
  }

  /**
   * Ionic keeps this page alive, so `ngOnInit` does not run again on the way
   * back from the form. A graffiti just published comes in the navigation state:
   * the list starts over, the new one is first, and the notice is shown once it is there.
   */
  ionViewWillEnter(): void {
    this.onScreen = true;
    const published = this.takeCreatedId() !== null;
    // Published after the person left the form, while they were elsewhere.
    const elsewhere = this.pendingPublication.take();
    if (published || elsewhere) void this.startOver();
  }

  ionViewWillLeave(): void {
    this.onScreen = false;
  }

  /** Reads the id the form sent, and removes it so returning to this entry does not repeat it. */
  private takeCreatedId(): string | null {
    const state = (this.location.getState() ?? {}) as Record<string, unknown>;
    const createdId = typeof state['createdId'] === 'string' ? state['createdId'] : null;
    if (createdId === null) return null;
    const rest = { ...state };
    delete rest['createdId'];
    this.location.replaceState(this.location.path(), '', rest);
    return createdId;
  }

  /** The list from its first page, at its top, then the notice that a graffiti was published. */
  private async startOver(): Promise<void> {
    // The new graffiti is the most recent: this list is in recent order, once.
    // The chosen order comes back with the next refresh or filter change.
    await this.feed.loadFirst({ sort: 'latest' });
    // The new graffiti is first in the list: the list goes back to its top.
    void this.content()?.scrollToTop();
    // Published either way: when the list did not load, the notice says so.
    const failed = this.feed.error() !== null;
    const toast = await this.toast.create(failed
      ? { message: 'Graffiti publicado, pero no pudimos cargar el feed. Actualizá para verlo.', color: 'warning', duration: 4000 }
      : { message: '¡Graffiti subido!', color: 'success', duration: 4000 });
    await toast.present();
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
    if (role === 'apply' && data) await this.feed.applyFilters(data, { emptyOnFailure: true });
  }
}
