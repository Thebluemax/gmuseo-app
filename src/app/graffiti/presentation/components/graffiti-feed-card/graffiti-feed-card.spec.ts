import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { GraffitiFeedCardComponent } from './graffiti-feed-card';
import { Graffiti, GraffitiPhoto } from '../../../domain/models/graffiti.model';

function photo(n: number): GraffitiPhoto {
  return {
    id: `photo-${n}`,
    files: {
      lg: `http://media.test/p${n}_1900.jpg`,
      md: `http://media.test/p${n}_700.jpg`,
      sm: `http://media.test/p${n}_350.jpg`,
      thumb: `http://media.test/p${n}_150.jpg`,
    },
    createdAt: '2026-05-17T07:03:35.000000Z',
    state: 'original',
  };
}

function graffiti(overrides: Partial<Graffiti> = {}): Graffiti {
  const photos = overrides.photos ?? [photo(1), photo(2), photo(3)];
  return {
    id: 'g1',
    category: 'a20c46cf-596c-4481-a214-ec3f025b83a8',
    artist: { id: 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e', name: 'Artur Artist' },
    latitude: 40.4168,
    longitude: -3.7038,
    createdAt: '2026-05-17T07:03:35.000000Z',
    author: 'artur_alias',
    distance: 400,
    vote: 0,
    active: true,
    cover: '',
    photos,
    photosCount: photos.length,
    ...overrides,
  };
}

describe('GraffitiFeedCardComponent', () => {
  let fixture: ComponentFixture<GraffitiFeedCardComponent>;
  let el: HTMLElement;

  async function render(artwork: Graffiti, beforeFirstRender?: (c: GraffitiFeedCardComponent) => void): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    fixture = TestBed.createComponent(GraffitiFeedCardComponent);
    fixture.componentRef.setInput('graffiti', artwork);
    beforeFirstRender?.(fixture.componentInstance);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  /** Scroll-snap lands the carousel on a slide; the test lands it by hand. */
  function swipeTo(i: number): void {
    const carousel = el.querySelector<HTMLElement>('.feed-card__carousel')!;
    carousel.scrollLeft = carousel.clientWidth * i;
    carousel.dispatchEvent(new Event('scroll'));
  }

  function images(): HTMLImageElement[] {
    return Array.from(el.querySelectorAll<HTMLImageElement>('img.feed-card__img'));
  }

  describe('photos', () => {
    it('shows every photo in the medium variant, never the large one', async () => {
      await render(graffiti());

      const srcs = images().map((img) => img.getAttribute('src'));
      expect(srcs).toEqual([
        'http://media.test/p1_700.jpg', 'http://media.test/p2_700.jpg', 'http://media.test/p3_700.jpg',
      ]);
    });

    it('starts on the first photo', async () => {
      await render(graffiti());

      expect(fixture.componentInstance.index()).toBe(0);
    });

    it('draws one dot per photo, from photosCount, with the photo on screen highlighted', async () => {
      await render(graffiti());

      const dots = el.querySelectorAll('.feed-card__dot');
      expect(dots.length).toBe(3);
      expect(el.querySelector('.feed-card__dot--active')).toBe(dots[0]);

      swipeTo(2);
      fixture.detectChanges();

      expect(el.querySelector('.feed-card__dot--active')).toBe(dots[2]);
    });

    it('takes the dots from photosCount, not from the photos array', async () => {
      await render(graffiti({ photos: [photo(1)], photosCount: 4 }));

      expect(el.querySelectorAll('.feed-card__dot').length).toBe(4);
    });

    it('draws no dots for a single photo', async () => {
      await render(graffiti({ photos: [photo(1)], photosCount: 1 }));

      expect(el.querySelector('.feed-card__dots')).toBeNull();
    });

    it('shows a marker, not a broken image, for an artwork with no photo', async () => {
      await render(graffiti({ photos: [], photosCount: 0 }));

      expect(images().length).toBe(0);
      expect(el.textContent).toContain('Sin foto todavía');
      expect(el.querySelector('.feed-card__dots')).toBeNull();
    });

    it('moves the photo on screen with the swipe and stays within the photos', async () => {
      await render(graffiti());

      swipeTo(1);
      expect(fixture.componentInstance.index()).toBe(1);

      swipeTo(9);
      expect(fixture.componentInstance.index()).toBe(2);
    });
  });

  describe('loading and failures', () => {
    it('shows a loading state in each empty slot until its photo arrives', async () => {
      await render(graffiti());

      expect(el.querySelectorAll('.feed-card__notice--loading').length).toBe(3);

      images()[0].dispatchEvent(new Event('load'));
      fixture.detectChanges();

      expect(el.querySelectorAll('.feed-card__notice--loading').length).toBe(2);
    });

    it('says so when one photo cannot be downloaded, and leaves the others alone', async () => {
      await render(graffiti());

      images()[1].dispatchEvent(new Event('error'));
      images()[0].dispatchEvent(new Event('load'));
      fixture.detectChanges();

      const alerts = el.querySelectorAll('[role="alert"]');
      expect(alerts.length).toBe(1);
      expect(alerts[0].textContent).toContain('No se pudo cargar la foto.');
      expect(alerts[0].closest('.feed-card__slide')).toBe(images()[1].closest('.feed-card__slide'));
      expect(images()[2].hasAttribute('src')).toBeTrue();
    });
  });

  describe('preloading', () => {
    let fetched: string[];

    beforeEach(() => {
      fetched = [];
      // A plain function: the code under test calls it with `new`.
      spyOn(window, 'Image').and.callFake(function () {
        const img = {} as HTMLImageElement;
        Object.defineProperty(img, 'src', { set: (url: string) => fetched.push(url) });
        return img;
      });
    });

    it('fetches the neighbours of the photo on screen', async () => {
      await render(graffiti());

      expect(fetched).toEqual(['http://media.test/p2_700.jpg']);

      swipeTo(1);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(fetched).toContain('http://media.test/p1_700.jpg');
      expect(fetched).toContain('http://media.test/p3_700.jpg');
    });
  });

  describe('data line', () => {
    const text = () => el.querySelector('.feed-card__info')?.textContent ?? '';

    it('shows the state of the photo on screen, and changes with it', async () => {
      await render(graffiti({
        photos: [{ ...photo(1), state: 'covered' }, { ...photo(2), state: 'restored' }],
      }));

      expect(el.querySelector('.feed-card__state')?.textContent).toBe('Tapado');

      swipeTo(1);
      fixture.detectChanges();

      expect(el.querySelector('.feed-card__state')?.textContent).toBe('Restaurado');
    });

    it('omits the state when the photo declares none, or an unknown one', async () => {
      await render(graffiti({ photos: [{ ...photo(1), state: null }] }));
      expect(el.querySelector('.feed-card__state')).toBeNull();

      TestBed.resetTestingModule();
      await render(graffiti({ photos: [{ ...photo(1), state: 'intact' }] }));
      expect(el.querySelector('.feed-card__state')).toBeNull();
    });

    it('shows the category name when the catalogue has it', async () => {
      TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
      fixture = TestBed.createComponent(GraffitiFeedCardComponent);
      fixture.componentRef.setInput('graffiti', graffiti());
      fixture.componentRef.setInput('categoryName', 'Tag');
      el = fixture.nativeElement;
      await fixture.whenStable();

      expect(text()).toContain('Tag');
    });

    it('shows the distance in metres or kilometres, and omits it without one', async () => {
      await render(graffiti({ distance: 1240 }));
      expect(text()).toContain('1,2 km');

      TestBed.resetTestingModule();
      await render(graffiti({ distance: null }));
      expect(text()).not.toMatch(/\d (m|km)\b/);
    });

    it('shows how long ago it entered the collection, and omits it without a date', async () => {
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600_000).toISOString();
      await render(graffiti({ createdAt: twoDaysAgo }));
      expect(text()).toContain('hace 2 días');

      TestBed.resetTestingModule();
      await render(graffiti({ createdAt: null }));
      expect(text()).not.toContain('hace');
    });

    it('shows the author as @alias, and omits it when there is no public alias', async () => {
      await render(graffiti({ author: 'artur_alias' }));
      expect(el.querySelector('.feed-card__author')?.textContent).toBe('@artur_alias');

      TestBed.resetTestingModule();
      await render(graffiti({ author: null }));
      expect(el.querySelector('.feed-card__author')).toBeNull();
    });

    it('never shows the artist or an address', async () => {
      await render(graffiti({ artist: { id: 'x', name: 'Artur Artist' } }));

      expect(text()).not.toContain('Artur Artist');
      expect(text()).not.toContain('calle');
    });

    it('shows nothing in the data line for a card with no data at all', async () => {
      await render(graffiti({
        photos: [{ ...photo(1), state: null }],
        createdAt: null, distance: null, author: null,
      }));

      expect(el.querySelector('.feed-card__info')!.children.length).toBe(0);
    });
  });

  describe('visibility', () => {
    let report: (entries: Partial<IntersectionObserverEntry>[]) => void;

    beforeEach(() => {
      // A plain function: the code under test calls it with `new`.
      spyOn(window, 'IntersectionObserver').and.callFake(function (cb: IntersectionObserverCallback) {
        report = (entries) => cb(entries as IntersectionObserverEntry[], {} as IntersectionObserver);
        return { observe: () => {}, disconnect: () => {} } as unknown as IntersectionObserver;
      });
    });

    it('reports when at least half of the card is on screen', async () => {
      const seen = jasmine.createSpy('visible');
      await render(graffiti(), (c) => c.visible.subscribe(seen));

      report([{ isIntersecting: true, intersectionRatio: 0.6 }]);

      expect(seen).toHaveBeenCalledTimes(1);
    });

    it('stays quiet while less than half is on screen', async () => {
      const seen = jasmine.createSpy('visible');
      await render(graffiti(), (c) => c.visible.subscribe(seen));

      report([{ isIntersecting: true, intersectionRatio: 0.2 }]);
      report([{ isIntersecting: false, intersectionRatio: 0 }]);

      expect(seen).not.toHaveBeenCalled();
    });
  });
});
