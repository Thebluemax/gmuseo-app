import { Component, computed, inject, Input, OnInit, signal } from '@angular/core';
import {
  IonButton, IonButtons, IonCheckbox, IonContent, IonFooter, IonHeader, IonItem, IonLabel,
  IonList, IonListHeader, IonNote, IonRadio, IonRadioGroup, IonSpinner, IonTitle, IonToolbar,
  ModalController,
} from '@ionic/angular/standalone';
import { CategoryService } from '../../../catalog/application/category.service';
import { ArtistService } from '../../../artists/application/artist.service';
import { GraffitiSort, UNIDENTIFIED_ARTIST } from '../../domain/models/graffiti-filters.model';
import {
  defaultFeedFilters, effectiveSort, FeedFilters, resetOffered,
} from '../../domain/models/feed-filters.model';

/** The distance choices; `metres` is what the list sends, `null` is "Todo". */
const DISTANCE_OPTIONS: { value: string; label: string; metres: number | null }[] = [
  { value: '250', label: '250 m', metres: 250 },
  { value: '500', label: '500 m', metres: 500 },
  { value: '1000', label: '1 km', metres: 1000 },
  { value: 'todo', label: 'Todo', metres: null },
];

const SORT_OPTIONS: { value: GraffitiSort; label: string }[] = [
  { value: 'nearest', label: 'Por cercanía' },
  { value: 'latest', label: 'Más recientes' },
  { value: 'oldest', label: 'Más antiguas' },
];

/**
 * "Filtros" of the list, as a sheet. It works on a copy: "Aplicar" dismisses
 * with the copy and the list takes it; any other way out leaves the list as it
 * was. With a position it offers the four sections; without one distance is
 * left out, "Por cercanía" is shown disabled, and the distance and order chosen
 * stay as they are.
 */
@Component({
  selector: 'gm-graffiti-filters-sheet',
  templateUrl: './graffiti-filters-sheet.html',
  styleUrls: ['./graffiti-filters-sheet.scss'],
  imports: [
    IonButton, IonButtons, IonCheckbox, IonContent, IonFooter, IonHeader, IonItem, IonLabel,
    IonList, IonListHeader, IonNote, IonRadio, IonRadioGroup, IonSpinner, IonTitle, IonToolbar,
  ],
})
export class GraffitiFiltersSheetComponent implements OnInit {
  // Plain inputs: the modal sets them through componentProps before it renders.
  /** What the list applies now. */
  @Input() initial: FeedFilters = defaultFeedFilters();
  /** Whether the list has a position: decides which sections the sheet offers. */
  @Input() hasPosition = false;

  readonly distanceOptions = DISTANCE_OPTIONS;
  readonly sortOptions = SORT_OPTIONS;
  readonly unidentified = UNIDENTIFIED_ARTIST;

  readonly draft = signal<FeedFilters>(defaultFeedFilters());
  readonly radiusValue = computed(() => {
    const radius = this.draft().radius;
    return radius === null ? 'todo' : String(radius);
  });
  /** The order shown: without a position nearest cannot be chosen, so the order the list applies is shown. */
  readonly sortValue = computed(() => effectiveSort(this.draft().sort, this.hasPosition));

  private modal = inject(ModalController);
  private categoryService = inject(CategoryService);
  private artistService = inject(ArtistService);

  readonly categories = this.categoryService.categories;
  readonly categoriesError = this.categoryService.error;
  readonly artists = this.artistService.artists;
  readonly artistsLoading = this.artistService.loading;
  readonly artistsError = this.artistService.error;

  ngOnInit(): void {
    const { category, artist, radius, sort } = this.initial;
    this.draft.set({ category: [...category], artist: [...artist], radius, sort });
    if (this.categories().length === 0) void this.categoryService.loadList();
    void this.artistService.loadAll();
  }

  setRadius(value: string): void {
    const option = DISTANCE_OPTIONS.find((o) => o.value === value);
    if (option) this.draft.update((d) => ({ ...d, radius: option.metres }));
  }

  setSort(value: GraffitiSort): void {
    this.draft.update((d) => ({ ...d, sort: value }));
  }

  toggleCategory(id: string, checked: boolean): void {
    this.draft.update((d) => ({ ...d, category: toggled(d.category, id, checked) }));
  }

  toggleArtist(id: string, checked: boolean): void {
    this.draft.update((d) => ({ ...d, artist: toggled(d.artist, id, checked) }));
  }

  isChecked(list: string[], id: string): boolean {
    return list.includes(id);
  }

  /** The offered sections back to their defaults. Nothing reaches the list until "Aplicar". */
  clear(): void {
    this.draft.set(resetOffered(this.draft(), this.hasPosition));
  }

  apply(): void {
    void this.modal.dismiss(this.draft(), 'apply');
  }

  close(): void {
    void this.modal.dismiss(null, 'cancel');
  }
}

/** The list with `id` added or removed, without repeats. */
function toggled(list: string[], id: string, checked: boolean): string[] {
  const rest = list.filter((value) => value !== id);
  return checked ? [...rest, id] : rest;
}
