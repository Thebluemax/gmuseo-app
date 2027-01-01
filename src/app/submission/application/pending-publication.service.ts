import { Injectable } from '@angular/core';

/**
 * A graffiti published while the person is no longer on the form: the form
 * cannot take them to the feed, so the feed reads this on its next visit and
 * starts over with the new graffiti first.
 */
@Injectable({ providedIn: 'root' })
export class PendingPublicationService {
  private pending = false;

  /** Remembers that the feed is out of date: a publication happened since it was read. */
  mark(): void {
    this.pending = true;
  }

  /** Whether there was one, which is then forgotten. */
  take(): boolean {
    const was = this.pending;
    this.pending = false;
    return was;
  }
}
