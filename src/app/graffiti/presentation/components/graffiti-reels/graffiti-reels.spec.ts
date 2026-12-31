import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { GraffitiReelsComponent } from './graffiti-reels';
import { Graffiti, GraffitiPhoto } from '../../../domain/models/graffiti.model';

function photo(n: number): GraffitiPhoto {
  return {
    id: `a20c46cf-9670-4025-82f4-80e63c4acc0${n}`,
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
    id: 'a20c46cf-836b-42d8-9a96-67189aa8490f',
    category: 'a20c46cf-596c-4481-a214-ec3f025b83a8',
    artist: { id: 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e', name: 'Artur Artist' },
    latitude: -5.6,
    longitude: 65.3,
    createdAt: '2026-05-17T07:03:35.000000Z',
    author: null,
    distance: null,
    vote: 1,
    active: true,
    cover: '',
    photos,
    photosCount: photos.length,
    ...overrides,
  };
}

describe('GraffitiReelsComponent', () => {
  let fixture: ComponentFixture<GraffitiReelsComponent>;
  let el: HTMLElement;

  async function render(input: Graffiti[]): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [GraffitiReelsComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(GraffitiReelsComponent);
    fixture.componentRef.setInput('graffitis', input);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  }

  async function swipe(dx: number, dy: number): Promise<void> {
    const stage = el.querySelector('.reels') as HTMLElement;
    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 300 }));
    stage.dispatchEvent(new PointerEvent('pointerup', { clientX: 100 + dx, clientY: 300 + dy }));
    await fixture.whenStable();
  }

  function dots(): NodeListOf<Element> {
    return el.querySelectorAll('.reels__dot');
  }

  function shownImage(): string | null {
    return el.querySelector('img.reels__img')?.getAttribute('src') ?? null;
  }

  describe('authorship', () => {
    it('names the artist and links to their collection', async () => {
      await render([graffiti()]);

      const link = el.querySelector('a.reels__artist');
      expect(link?.textContent?.trim()).toBe('Artur Artist');
      expect(link?.getAttribute('href')).toBe(
        '/tabs/artist/a20c46cf-2c90-4a40-b83b-d5fa7755a33e'
      );
    });

    /**
     * Anonymous is the majority case, so it must read as a real answer — and it
     * must not render a link, which would be a link to nowhere.
     */
    it('states unknown authorship without rendering a broken link', async () => {
      await render([graffiti({ artist: null })]);

      expect(el.querySelector('a.reels__artist')).toBeNull();
      expect(el.querySelector('.reels__artist--unknown')?.textContent?.trim()).toBe(
        'Autor desconocido'
      );
    });
  });

  describe('photos and dots', () => {
    it('shows the first photo of the artwork, from the flattened list', async () => {
      await render([graffiti()]);

      expect(shownImage()).toBe('http://media.test/p1_1900.jpg');
    });

    /** The dots come from `photosCount`, one per photo the API counts. */
    it('draws one dot per photosCount with the current one highlighted', async () => {
      await render([graffiti({ photosCount: 3 })]);

      expect(dots().length).toBe(3);
      expect(dots()[0].classList).toContain('reels__dot--active');
      expect(dots()[1].classList).not.toContain('reels__dot--active');
    });

    it('draws no dots for an artwork with a single photo', async () => {
      await render([graffiti({ photos: [photo(1)], photosCount: 1 })]);

      expect(dots().length).toBe(0);
    });

    /**
     * No photo is not a gap: the artwork keeps its slot in the vertical run and
     * the stage says why it is dark, instead of a blank or a placeholder image.
     */
    it('marks an artwork with no photos instead of leaving the stage blank', async () => {
      await render([graffiti({ photos: [], photosCount: 0 })]);

      expect(shownImage()).toBeNull();
      expect(el.querySelector('.reels__img--empty')).not.toBeNull();
      expect(el.querySelector('.reels__empty-label')?.textContent?.trim()).toBe('Sin foto todavía');
      expect(dots().length).toBe(0);
    });
  });

  describe('gestures', () => {
    const first = graffiti();
    const second = graffiti({
      id: 'a20c46cf-8a12-4a70-9ad1-2f0f6d9c1a53',
      photos: [photo(7), photo(8)],
      photosCount: 2,
    });

    it('moves to the next photo of the same artwork on a horizontal swipe', async () => {
      await render([first, second]);

      await swipe(-120, 0);

      expect(fixture.componentInstance.index()).toBe(0);
      expect(fixture.componentInstance.imageIndex()).toBe(1);
      expect(shownImage()).toBe('http://media.test/p2_1900.jpg');
      expect(dots()[1].classList).toContain('reels__dot--active');
    });

    it('moves to the next artwork on a vertical swipe, starting at its first photo', async () => {
      await render([first, second]);
      await swipe(-120, 0);

      await swipe(0, -120);

      expect(fixture.componentInstance.index()).toBe(1);
      expect(fixture.componentInstance.imageIndex()).toBe(0);
      expect(shownImage()).toBe('http://media.test/p7_1900.jpg');
    });

    it('does not change anything on a horizontal swipe over a single photo', async () => {
      await render([graffiti({ photos: [photo(1)], photosCount: 1 })]);

      await swipe(-120, 0);

      expect(fixture.componentInstance.imageIndex()).toBe(0);
      expect(shownImage()).toBe('http://media.test/p1_1900.jpg');
    });

    it('stops at the ends instead of wrapping', async () => {
      await render([first, second]);

      await swipe(0, 120);
      expect(fixture.componentInstance.index()).toBe(0);

      await swipe(120, 0);
      expect(fixture.componentInstance.imageIndex()).toBe(0);
    });
  });

  describe('mouse', () => {
    /** A native image drag cancels the pointer, so no swipe would ever end. */
    it('does not let the photo be dragged', async () => {
      await render([graffiti()]);

      expect(el.querySelector<HTMLImageElement>('img.reels__img')?.draggable).toBeFalse();
    });

    /** Links are draggable by default, with the same effect on a swipe. */
    it('does not let the artist link be dragged', async () => {
      await render([graffiti()]);

      expect(el.querySelector<HTMLAnchorElement>('a.reels__artist')?.draggable).toBeFalse();
    });
  });

  describe('clicking the artist link', () => {
    let navigate: jasmine.Spy;

    beforeEach(async () => {
      await render([graffiti(), graffiti({ id: 'a20c46cf-8a12-4a70-9ad1-2f0f6d9c1a53' })]);
      navigate = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    });

    function link(): HTMLAnchorElement {
      return el.querySelector('a.reels__artist') as HTMLAnchorElement;
    }

    /** What a browser sends for a press and release on the link; `detail` 1 marks a pointer click. */
    async function mouse(dx: number, dy: number): Promise<void> {
      const target = link();
      const at = (x: number, y: number) => ({ bubbles: true, cancelable: true, clientX: x, clientY: y });
      target.dispatchEvent(new PointerEvent('pointerdown', at(100, 300)));
      target.dispatchEvent(new PointerEvent('pointerup', at(100 + dx, 300 + dy)));
      target.dispatchEvent(new MouseEvent('click', { ...at(100 + dx, 300 + dy), detail: 1 }));
      await fixture.whenStable();
    }

    /** Enter on a focused link: a click with no pointer events and `detail` 0. */
    function pressEnter(): void {
      link().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }

    it('navigates on a plain click', async () => {
      await mouse(0, 0);

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('navigates on a click that wobbles less than a swipe', async () => {
      await mouse(30, 20);

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('changes the photo, without navigating, on a horizontal swipe over the link', async () => {
      await mouse(-120, 0);

      expect(fixture.componentInstance.imageIndex()).toBe(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('changes the artwork, without navigating, on a vertical swipe over the link', async () => {
      await mouse(0, -120);

      expect(fixture.componentInstance.index()).toBe(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('navigates on the click that follows a swipe over the link', async () => {
      await mouse(-120, 0);

      await mouse(0, 0);

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('navigates on a click after a swipe that ended without one', async () => {
      await swipe(-120, 0);

      await mouse(0, 0);

      expect(navigate).toHaveBeenCalledTimes(1);
    });

    it('navigates from the keyboard after a swipe that ended without a click', async () => {
      await swipe(-120, 0);

      pressEnter();

      expect(navigate).toHaveBeenCalledTimes(1);
    });
  });

  describe('end of the loaded page', () => {
    it('asks for more when the artwork on screen becomes the last one loaded', async () => {
      await render([graffiti(), graffiti({ id: 'a20c46cf-8a12-4a70-9ad1-2f0f6d9c1a53' })]);
      const reached = jasmine.createSpy('reachedEnd');
      fixture.componentInstance.reachedEnd.subscribe(reached);

      await swipe(0, -120);

      expect(reached).toHaveBeenCalledTimes(1);
    });

    /** A page of one is already at its end: the next page must be asked for at once. */
    it('asks for more as soon as a single-artwork page is shown', async () => {
      const reached = jasmine.createSpy('reachedEnd');
      await TestBed.configureTestingModule({
        imports: [GraffitiReelsComponent],
        providers: [provideRouter([])],
      }).compileComponents();
      fixture = TestBed.createComponent(GraffitiReelsComponent);
      fixture.componentInstance.reachedEnd.subscribe(reached);
      fixture.componentRef.setInput('graffitis', [graffiti()]);

      await fixture.whenStable();

      expect(reached).toHaveBeenCalledTimes(1);
    });
  });

  describe('identity line', () => {
    /** No title and no name: coordinates and date are how an artwork is told apart. */
    it('shows the coordinates and the creation date', async () => {
      await render([graffiti({ latitude: 41.38745, longitude: 2.16862, createdAt: '2026-05-17T07:03:35.000000Z' })]);

      expect(el.querySelector('.reels__coords')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('41.38745, 2.16862');
      expect(el.querySelector('.reels__date')?.textContent?.trim()).toBe('17 May 2026');
    });

    it('omits the date when the artwork has none, instead of inventing one', async () => {
      await render([graffiti({ createdAt: null })]);

      expect(el.querySelector('.reels__coords')).not.toBeNull();
      expect(el.querySelector('.reels__date')).toBeNull();
    });
  });

  /**
   * What the DOM can prove about long feeds: how many images and nodes exist,
   * and where the person stays when the list changes under them. Frame rate
   * and memory are not measurable here and are not claimed.
   */
  describe('long feed', () => {
    function feed(length: number, from = 0): Graffiti[] {
      return Array.from({ length }, (_, i) => {
        const n = from + i;
        const only: GraffitiPhoto = {
          id: `photo-${n}`,
          files: { lg: `lg-${n}.jpg`, md: `md-${n}.jpg`, sm: `sm-${n}.jpg`, thumb: `thumb-${n}.jpg` },
          createdAt: '2026-05-17T07:03:35.000000Z',
          state: null,
        };
        return graffiti({ id: `g-${n}`, photos: [only], photosCount: 1 });
      });
    }

    function imageSources(): (string | null)[] {
      return Array.from(el.querySelectorAll('img'), (img) => img.getAttribute('src'));
    }

    async function setFeed(items: Graffiti[]): Promise<void> {
      fixture.componentRef.setInput('graffitis', items);
      await fixture.whenStable();
    }

    it('holds a single image, the one on screen, however many artworks are loaded', async () => {
      await render(feed(500));
      expect(imageSources()).toEqual(['lg-0.jpg']);

      await swipe(0, -120);

      expect(imageSources()).toEqual(['lg-1.jpg']);
    });

    it('renders no more elements for 500 artworks than for 2', async () => {
      await render(feed(2));
      const small = el.querySelectorAll('*').length;

      await setFeed(feed(500));

      expect(el.querySelectorAll('*').length).toBe(small);
    });

    it('stays on the same artwork when a page is appended in the middle of a swipe', async () => {
      await render(feed(10));
      await swipe(0, -120);
      const stage = el.querySelector('.reels') as HTMLElement;

      stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 300 }));
      await setFeed([...feed(10), ...feed(10, 10)]);
      expect(shownImage()).toBe('lg-1.jpg');
      stage.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 180 }));
      await fixture.whenStable();

      expect(shownImage()).toBe('lg-2.jpg');
    });

    it('keeps its place when an artwork further down is removed', async () => {
      const items = feed(5);
      await render(items);
      await swipe(0, -120);

      await setFeed(items.filter((g) => g.id !== 'g-3'));

      expect(shownImage()).toBe('lg-1.jpg');
    });

    /** The position is an index, not an id: removing an earlier entry shifts what is shown. */
    it('shows the following artwork when one above the current is removed', async () => {
      const items = feed(5);
      await render(items);
      await swipe(0, -120);

      await setFeed(items.slice(1));

      expect(shownImage()).toBe('lg-2.jpg');
    });
  });

  describe('pull to refresh', () => {
    const other = graffiti({ id: 'a20c46cf-8a12-4a70-9ad1-2f0f6d9c1a53', photos: [photo(7)], photosCount: 1 });

    async function renderWithSpy(items: Graffiti[]): Promise<jasmine.Spy> {
      await render(items);
      const pulled = jasmine.createSpy('pulledAtStart');
      fixture.componentInstance.pulledAtStart.subscribe(pulled);
      return pulled;
    }

    it('asks for a refresh when dragging down on the first artwork', async () => {
      const pulled = await renderWithSpy([graffiti(), other]);

      await swipe(0, 120);

      expect(pulled).toHaveBeenCalledTimes(1);
      expect(shownImage()).toBe('http://media.test/p1_1900.jpg');
    });

    it('goes to the previous artwork, without refreshing, anywhere else', async () => {
      const pulled = await renderWithSpy([graffiti(), other]);
      await swipe(0, -120);

      await swipe(0, 120);

      expect(fixture.componentInstance.index()).toBe(0);
      expect(pulled).not.toHaveBeenCalled();
    });

    it('ignores a short or mostly horizontal drag', async () => {
      const pulled = await renderWithSpy([graffiti()]);

      await swipe(0, 40);
      await swipe(150, 100);

      expect(pulled).not.toHaveBeenCalled();
    });

    it('shows the first artwork after a refresh that shortened the list', async () => {
      await render([graffiti(), graffiti({ id: 'b' }), other]);
      await swipe(0, -120);
      await swipe(0, -120);

      fixture.componentRef.setInput('graffitis', [other]);
      fixture.componentRef.setInput('revision', 1);
      await fixture.whenStable();

      expect(fixture.componentInstance.index()).toBe(0);
      expect(shownImage()).toBe('http://media.test/p7_1900.jpg');
    });

    it('starts at the first photo after a refresh', async () => {
      await render([graffiti()]);
      await swipe(-120, 0);

      fixture.componentRef.setInput('revision', 1);
      await fixture.whenStable();

      expect(shownImage()).toBe('http://media.test/p1_1900.jpg');
    });
  });
});
