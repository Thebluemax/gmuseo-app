import {
  AfterViewInit, Component, DestroyRef, ElementRef, computed, effect, inject, input, linkedSignal,
  output, signal, viewChild,
} from '@angular/core';
import type { Graffiti, GraffitiPhoto } from '../../../domain/models/graffiti.model';
import { sightingStateLabel } from '../../../domain/models/sighting-state-labels';
import { formatDistance, formatTimeAgo } from '../../format/feed-format';
import { preloadImage } from './preload-image';

type PhotoStatus = 'loaded' | 'error';

/**
 * One artwork in the feed: a full-width card with a horizontal carousel of its
 * photos. The carousel scrolls with scroll-snap, so the horizontal gesture stays
 * inside the card and the list keeps the vertical one. Dots come from
 * `photosCount`, as the API states it.
 */
@Component({
  selector: 'gm-graffiti-feed-card',
  templateUrl: './graffiti-feed-card.html',
  styleUrls: ['./graffiti-feed-card.scss'],
})
export class GraffitiFeedCardComponent implements AfterViewInit {
  readonly graffiti = input.required<Graffiti>();

  /** The category's name from the catalogue; `null` while unknown, and then nothing is shown. */
  readonly categoryName = input<string | null>(null);

  /** Fires once the card is at least half on screen: the list preloads what comes next. */
  readonly visible = output<void>();

  readonly photos = computed<GraffitiPhoto[]>(() => this.graffiti().photos);

  /** The photo on screen. Starts at the first one, and again for each new artwork object. */
  readonly index = linkedSignal({ source: this.graffiti, computation: () => 0 });
  readonly visiblePhoto = computed(() => this.photos()[this.index()] ?? null);

  /** One entry per dot, from the API's count. Hidden by the template for a single photo. */
  readonly dots = computed(() => Array.from({ length: this.graffiti().photosCount }, (_, i) => i));

  private statuses = signal<Record<string, PhotoStatus>>({});
  private carousel = viewChild.required<ElementRef<HTMLElement>>('carousel');
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private observer: IntersectionObserver | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.observer?.disconnect());

    // The neighbours of the photo on screen are fetched before the person swipes to them.
    effect(() => {
      const i = this.index();
      const photos = this.photos();
      for (const j of [i - 1, i + 1]) {
        const photo = photos[j];
        if (photo) preloadImage(photo.files.md);
      }
    });
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.5)) this.visible.emit();
      },
      { threshold: [0.5] },
    );
    this.observer.observe(this.host.nativeElement);
  }

  /** Scroll-snap leaves the carousel on a slide; that slide is the one on screen. */
  onScroll(): void {
    const el = this.carousel().nativeElement;
    if (el.clientWidth === 0) return;
    const i = Math.min(
      Math.max(Math.round(el.scrollLeft / el.clientWidth), 0),
      Math.max(this.photos().length - 1, 0),
    );
    if (i !== this.index()) this.index.set(i);
  }

  /** The state of the photo on screen, in words. Absent when the photo declares none. */
  stateLabel(): string | null {
    return sightingStateLabel(this.visiblePhoto()?.state);
  }

  distanceLabel(): string | null {
    return formatDistance(this.graffiti().distance);
  }

  /** Read at render time: "hace X" moves on while the card stays on screen. */
  timeAgo(): string | null {
    return formatTimeAgo(this.graffiti().createdAt, Date.now());
  }

  statusOf(photoId: string): PhotoStatus | null {
    return this.statuses()[photoId] ?? null;
  }

  markLoaded(photoId: string): void {
    this.statuses.update((s) => ({ ...s, [photoId]: 'loaded' }));
  }

  markFailed(photoId: string): void {
    this.statuses.update((s) => ({ ...s, [photoId]: 'error' }));
  }
}
