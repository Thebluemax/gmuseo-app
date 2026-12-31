import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideIonicAngular, ModalController } from '@ionic/angular/standalone';

import { GraffitiFiltersSheetComponent } from './graffiti-filters-sheet';
import { CategoryService } from '../../../catalog/application/category.service';
import { ArtistService } from '../../../artists/application/artist.service';
import { defaultFeedFilters, FeedFilters } from '../../domain/models/feed-filters.model';

const CATEGORY = { id: 'a20c46cf-596c-4481-a214-ec3f025b83a8', name: 'Figurativo', description: '' };
const OTHER_CATEGORY = { id: 'a20c46cf-57f4-4c1d-b358-df1c0c34e986', name: 'Abstracto', description: '' };
const ARTIST = { id: 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e', name: 'Artur', bio: null, instagram: null, website: null, graffitiCount: 3 };

describe('GraffitiFiltersSheetComponent', () => {
  let fixture: ComponentFixture<GraffitiFiltersSheetComponent>;
  let el: HTMLElement;
  let dismiss: jasmine.Spy;
  let loadAll: jasmine.Spy;
  let loadCategories: jasmine.Spy;

  async function open(initial: FeedFilters, hasPosition: boolean, categories = [CATEGORY, OTHER_CATEGORY]) {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    loadAll = jasmine.createSpy('loadAll').and.resolveTo();
    loadCategories = jasmine.createSpy('loadList').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [GraffitiFiltersSheetComponent],
      providers: [
        provideIonicAngular(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: CategoryService,
          useValue: { categories: signal(categories), error: signal<string | null>(null), loadList: loadCategories },
        },
        {
          provide: ArtistService,
          useValue: { artists: signal([ARTIST]), loading: signal(false), error: signal<string | null>(null), loadAll },
        },
      ],
    });
    fixture = TestBed.createComponent(GraffitiFiltersSheetComponent);
    fixture.componentInstance.initial = initial;
    fixture.componentInstance.hasPosition = hasPosition;
    el = fixture.nativeElement;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const sectionTitles = () => Array.from(el.querySelectorAll('ion-list-header')).map((h) => h.textContent?.trim());
  const button = (label: string) => Array.from(el.querySelectorAll<HTMLIonButtonElement>('ion-button'))
    .find((b) => b.textContent?.trim() === label)!;
  const checkbox = (label: string) => Array.from(el.querySelectorAll('ion-checkbox'))
    .find((c) => c.textContent?.trim() === label)!;
  const radioGroup = (label: string) => el.querySelector<HTMLIonRadioGroupElement>(`ion-radio-group[aria-label="${label}"]`)!;
  /** Ionic keeps `value` as a property, not an attribute, so options are found by their text. */
  const radioOption = (text: string) => Array.from(el.querySelectorAll<HTMLIonRadioElement>('ion-radio'))
    .find((r) => r.textContent?.trim() === text)!;

  describe('with a position', () => {
    beforeEach(async () => {
      await open(defaultFeedFilters(), true);
    });

    it('offers the four sections: distance, category, artist and order', () => {
      expect(sectionTitles()).toEqual(['Distancia', 'Categoría', 'Artista', 'Orden']);
      expect(radioGroup('Distancia')).not.toBeNull();
      expect(radioGroup('Orden')).not.toBeNull();
    });

    it('offers 250 m, 500 m, 1 km and Todo for the distance, with 1 km chosen', () => {
      const labels = Array.from(radioGroup('Distancia').querySelectorAll('ion-radio')).map((r) => r.textContent?.trim());
      expect(labels).toEqual(['250 m', '500 m', '1 km', 'Todo']);
      expect(radioGroup('Distancia').value).toBe('1000');
    });

    it('offers cercanía, más recientes and más antiguas, with cercanía chosen', () => {
      const labels = Array.from(radioGroup('Orden').querySelectorAll('ion-radio')).map((r) => r.textContent?.trim());
      expect(labels).toEqual(['Por cercanía', 'Más recientes', 'Más antiguas']);
      expect(radioGroup('Orden').value).toBe('nearest');
    });

    it('enables cercanía and does not show the note about the position', () => {
      const near = Array.from(el.querySelectorAll<HTMLIonRadioElement>('ion-radio'))
        .find((r) => r.textContent?.trim() === 'Por cercanía')!;
      expect(near.disabled).toBeFalse();
      expect(el.querySelector('.filters-sheet__note')).toBeNull();
    });

    it('offers the categories and "Sin identificar" with every artist', () => {
      expect(checkbox('Figurativo')).toBeDefined();
      expect(checkbox('Abstracto')).toBeDefined();
      expect(checkbox('Sin identificar')).toBeDefined();
      expect(checkbox('Artur')).toBeDefined();
    });

    it('loads every artist when it opens, and the categories only if they are not loaded yet', () => {
      expect(loadAll).toHaveBeenCalledTimes(1);
      expect(loadCategories).not.toHaveBeenCalled();
    });

    it('dismisses with the copy of the choices on "Aplicar", and the list gets them', () => {
      const comp = fixture.componentInstance;
      comp.setRadius('250');
      comp.toggleCategory(CATEGORY.id, true);
      comp.setSort('oldest');

      button('Aplicar').click();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { category: [CATEGORY.id], artist: [], radius: 250, sort: 'oldest' },
        'apply',
      );
    });

    it('dismisses without choices on "Cerrar", so the list keeps its filters', () => {
      button('Cerrar').click();

      expect(dismiss).toHaveBeenCalledOnceWith(null, 'cancel');
    });

    it('does not touch the filters it was given until "Aplicar"', () => {
      const initial = fixture.componentInstance.initial;
      fixture.componentInstance.toggleArtist(ARTIST.id, true);

      expect(initial.artist).toEqual([]);
      expect(fixture.componentInstance.draft().artist).toEqual([ARTIST.id]);
    });

    it('checks and unchecks a category and an artist from the list', () => {
      checkbox('Figurativo').dispatchEvent(new CustomEvent('ionChange', { detail: { checked: true } }));
      checkbox('Sin identificar').dispatchEvent(new CustomEvent('ionChange', { detail: { checked: true } }));
      expect(fixture.componentInstance.draft().category).toEqual([CATEGORY.id]);
      expect(fixture.componentInstance.draft().artist).toEqual(['unidentified']);

      checkbox('Figurativo').dispatchEvent(new CustomEvent('ionChange', { detail: { checked: false } }));
      expect(fixture.componentInstance.draft().category).toEqual([]);
    });

    it('"Limpiar" puts all four sections back to their defaults, and dismisses nothing', () => {
      const comp = fixture.componentInstance;
      comp.draft.set({ category: [CATEGORY.id], artist: [ARTIST.id], radius: null, sort: 'latest' });

      button('Limpiar').click();

      expect(comp.draft()).toEqual(defaultFeedFilters());
      expect(dismiss).not.toHaveBeenCalled();
    });
  });

  describe('without a position', () => {
    beforeEach(async () => {
      await open({ category: [], artist: [], radius: 250, sort: 'oldest' }, false);
    });

    it('offers category, artist and order, and no distance', () => {
      expect(sectionTitles()).toEqual(['Categoría', 'Artista', 'Orden']);
      expect(radioGroup('Distancia')).toBeNull();
    });

    it('offers más recientes and más antiguas, and shows "Por cercanía" disabled', () => {
      const labels = Array.from(radioGroup('Orden').querySelectorAll('ion-radio')).map((r) => r.textContent?.trim());
      expect(labels).toEqual(['Por cercanía', 'Más recientes', 'Más antiguas']);
      expect(radioOption('Por cercanía').disabled).toBeTrue();
      expect(radioOption('Más recientes').disabled).toBeFalse();
      expect(radioOption('Más antiguas').disabled).toBeFalse();
    });

    it('says how to get nearest order', () => {
      expect(el.querySelector('.filters-sheet__note')?.textContent?.trim())
        .toBe('Activa la ubicación para ordenar por cercanía');
    });

    it('shows the order chosen, such as más antiguas', () => {
      expect(radioGroup('Orden').value).toBe('oldest');
    });

    it('keeps the distance and the order chosen, and clears only category and artist', () => {
      const comp = fixture.componentInstance;
      comp.draft.set({ category: [CATEGORY.id], artist: [ARTIST.id], radius: 250, sort: 'oldest' });

      button('Limpiar').click();

      expect(comp.draft()).toEqual({ category: [], artist: [], radius: 250, sort: 'latest' });
    });

    it('applies the distance and order kept, with the category and artist chosen', () => {
      checkbox('Figurativo').dispatchEvent(new CustomEvent('ionChange', { detail: { checked: true } }));

      button('Aplicar').click();

      expect(dismiss).toHaveBeenCalledOnceWith(
        { category: [CATEGORY.id], artist: [], radius: 250, sort: 'oldest' },
        'apply',
      );
    });

    it('lets the person choose más recientes and más antiguas', () => {
      const comp = fixture.componentInstance;
      comp.setSort('latest');
      expect(comp.draft().sort).toBe('latest');
      comp.setSort('oldest');
      expect(comp.draft().sort).toBe('oldest');
    });
  });

  describe('without a position and with cercanía chosen', () => {
    beforeEach(async () => {
      await open(defaultFeedFilters(), false);
    });

    it('shows más recientes, since cercanía cannot be applied, and keeps cercanía disabled', () => {
      const near = Array.from(el.querySelectorAll<HTMLIonRadioElement>('ion-radio'))
        .find((r) => r.textContent?.trim() === 'Por cercanía')!;
      expect(radioGroup('Orden').value).toBe('latest');
      expect(near.disabled).toBeTrue();
    });

    it('applies the defaults, which the button does not count', () => {
      button('Aplicar').click();

      expect(dismiss).toHaveBeenCalledOnceWith(defaultFeedFilters(), 'apply');
    });
  });

  describe('when no category is loaded yet', () => {
    it('asks for the categories when it opens', async () => {
      await open(defaultFeedFilters(), true, []);

      expect(loadCategories).toHaveBeenCalledTimes(1);
    });
  });
});
