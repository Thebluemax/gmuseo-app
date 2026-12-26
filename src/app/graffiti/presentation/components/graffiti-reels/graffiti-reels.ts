import {
  AfterViewInit, Component, ElementRef, OnDestroy, computed, effect, input, linkedSignal, output,
  viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import type { Graffiti } from '../../../domain/models/graffiti.model';

/** Pointer travel, in CSS pixels, beyond which a gesture is a swipe. */
const SWIPE_THRESHOLD = 50;

interface ReelImage {
  id: string;
  url: string;
}

/**
 * The feed: vertical swipe moves between artworks, horizontal swipe moves
 * between the photos of the artwork on screen. The two axes never share a
 * meaning. Dragging down on the first artwork, where there is nothing above,
 * asks for a refresh. Dots count `photosCount` as the API states it, not the photos
 * array, and an artwork with no photo keeps its place in the vertical run.
 */
@Component({
  selector: 'gm-graffiti-reels',
  templateUrl: './graffiti-reels.html',
  styleUrls: ['./graffiti-reels.scss'],
  imports: [RouterLink, DatePipe, DecimalPipe],
})
export class GraffitiReelsComponent implements AfterViewInit, OnDestroy {
  readonly graffitis = input.required<Graffiti[]>();

  /** Bumped when the list is replaced: back to the first artwork and photo. */
  readonly revision = input(0);

  /** Fires on a drag down over the first artwork. */
  readonly pulledAtStart = output<void>();

  /** Fires when a swipe changes the artwork on screen. */
  readonly movedToArtwork = output<void>();

  /** Fires when the artwork on screen is the last one loaded: time to fetch more. */
  readonly reachedEnd = output<void>();

  readonly index = linkedSignal({ source: this.revision, computation: () => 0 });
  readonly imageIndex = linkedSignal({ source: this.revision, computation: () => 0 });

  readonly current = computed(() => this.graffitis()[this.index()] ?? null);
  readonly images = computed<ReelImage[]>(() => {
    const g = this.current();
    if (!g) return [];
    return g.photos.map((p) => ({ id: p.id, url: p.files.lg }));
  });
  readonly currentImage = computed(() => this.images()[this.imageIndex()] ?? null);
  /** One entry per dot. Hidden by the template when there is nothing to move between. */
  readonly dots = computed(() => Array.from({ length: this.current()?.photosCount ?? 0 }, (_, i) => i));

  private stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private startX = 0;
  private startY = 0;
  /** The last pointer gesture travelled far enough to be a swipe, so its click is not a tap. */
  private swiped = false;

  constructor() {
    effect(() => {
      const total = this.graffitis().length;
      if (total > 0 && this.index() >= total - 1) this.reachedEnd.emit();
    });
  }

  ngAfterViewInit(): void {
    const el = this.stage().nativeElement;
    el.addEventListener('pointerdown', this.onDown);
    el.addEventListener('pointerup', this.onUp);
    // Capture phase: must run before the link's own click handler navigates.
    el.addEventListener('click', this.onClick, true);
  }

  ngOnDestroy(): void {
    const el = this.stage().nativeElement;
    el.removeEventListener('pointerdown', this.onDown);
    el.removeEventListener('pointerup', this.onUp);
    el.removeEventListener('click', this.onClick, true);
  }

  private onDown = (e: PointerEvent): void => {
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.swiped = false;
  };

  private onUp = (e: PointerEvent): void => {
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    this.swiped = Math.max(Math.abs(dx), Math.abs(dy)) > SWIPE_THRESHOLD;
    this.onSwipe(dx, dy);
  };

  /**
   * A mouse swipe that starts and ends on a link still fires `click`. Keyboard
   * activation (`detail` 0) has no gesture behind it and always goes through,
   * even when an earlier swipe ended without a click.
   */
  private onClick = (e: MouseEvent): void => {
    if (!this.swiped || e.detail === 0) return;
    this.swiped = false;
    e.preventDefault();
    e.stopPropagation();
  };

  private onSwipe(dx: number, dy: number): void {
    if (Math.abs(dy) > Math.abs(dx)) {
      if (dy < -SWIPE_THRESHOLD) this.step(this.index, this.graffitis().length, +1, true);
      else if (dy > SWIPE_THRESHOLD) {
        if (this.index() === 0) this.pulledAtStart.emit();
        else this.step(this.index, this.graffitis().length, -1, true);
      }
    } else {
      if (dx < -SWIPE_THRESHOLD) this.step(this.imageIndex, this.images().length, +1, false);
      else if (dx > SWIPE_THRESHOLD) this.step(this.imageIndex, this.images().length, -1, false);
    }
  }

  private step(target: typeof this.index, length: number, dir: 1 | -1, resetImage: boolean): void {
    const next = target() + dir;
    if (next < 0 || next >= length) return;
    target.set(next);
    if (resetImage) {
      this.imageIndex.set(0);
      this.movedToArtwork.emit();
    }
  }
}
