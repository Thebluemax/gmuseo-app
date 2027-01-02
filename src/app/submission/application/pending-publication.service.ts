import { Injectable, signal } from '@angular/core';

/**
 * A graffiti whose publication ended while the person was not on the form.
 * The form cannot take them to the feed, so the feed takes it: when it is on
 * screen, or on the next visit, it starts over with the new graffiti first and
 * shows the notice.
 */
@Injectable({ providedIn: 'root' })
export class PendingPublicationService {
  private readonly _pending = signal(false);
  /** Whether a publication is waiting for the feed. */
  readonly pending = this._pending.asReadonly();

  mark(): void {
    this._pending.set(true);
  }

  /** Whether there was one, which is then forgotten. */
  take(): boolean {
    const was = this._pending();
    this._pending.set(false);
    return was;
  }
}
