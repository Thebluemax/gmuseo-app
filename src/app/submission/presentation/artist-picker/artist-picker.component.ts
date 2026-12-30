import { Component, computed, inject, model, OnDestroy, signal } from '@angular/core';
import { IonButton, IonInput, IonItem, IonList, IonNote } from '@ionic/angular/standalone';
import { SubmissionRepository } from '../../domain/submission.repository';
import {
  Artist, ARTIST_NAME_MAX_LENGTH, ArtistChoice, sameArtistName,
} from '../../domain/models/submission.model';

/** Wait for a pause in the typing before asking. */
export const SEARCH_DELAY_MS = 300;

/**
 * Picks the artist from the catalogue by name, or keeps a new name to be
 * created when publishing. Text that was not picked is not a choice.
 */
@Component({
  selector: 'gm-artist-picker',
  standalone: true,
  imports: [IonButton, IonInput, IonItem, IonList, IonNote],
  template: `
    @if (choice(); as chosen) {
      <div class="artist__chosen">
        <span>Artista: <strong>{{ chosen.name }}</strong>{{ chosen.id ? '' : ' (nuevo)' }}</span>
        <ion-button size="small" fill="clear" class="artist__clear" (click)="clear()">Quitar artista</ion-button>
      </div>
    } @else {
      <ion-item lines="full">
        <ion-input
          class="artist__search"
          label="Artista (opcional)"
          labelPlacement="floating"
          [maxlength]="maxLength"
          [value]="query()"
          (ionInput)="search($event.detail.value ?? '')">
        </ion-input>
      </ion-item>

      @if (failed()) {
        <div class="artist__error" role="alert">
          <ion-note color="danger">No se pudo buscar artistas.</ion-note>
          <ion-button size="small" fill="outline" (click)="search(query())">Reintentar</ion-button>
        </div>
      }

      @if (results(); as found) {
        <ion-list>
          @for (artist of found; track artist.id) {
            <ion-item button detail="false" class="artist__suggestion" (click)="pick(artist)">
              {{ artist.name }}
            </ion-item>
          }
          @if (canCreate()) {
            <ion-item button detail="false" class="artist__create" (click)="create()">
              Crear artista «{{ query().trim() }}»
            </ion-item>
          }
        </ion-list>
      }
    }
  `,
  styles: [
    `
      ion-item { --background: transparent; --padding-start: 0; --inner-padding-end: 0; }
      .artist__chosen { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .artist__error { display: flex; align-items: center; gap: 8px; }
    `,
  ],
})
export class ArtistPickerComponent implements OnDestroy {
  readonly choice = model<ArtistChoice | null>(null);

  readonly maxLength = ARTIST_NAME_MAX_LENGTH;
  readonly query = signal('');
  /** The answer for the text on screen; `null` while there is none. */
  readonly results = signal<Artist[] | null>(null);
  readonly failed = signal(false);

  /** Only once the server answered that nobody in the first page has that name. */
  readonly canCreate = computed(() => {
    const name = this.query().trim();
    const found = this.results();
    return !!name && name.length <= ARTIST_NAME_MAX_LENGTH && !!found
      && !found.some((artist) => sameArtistName(artist.name, name));
  });

  private submissions = inject(SubmissionRepository);
  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;

  search(text: string): void {
    this.query.set(text);
    this.drop();
    const name = text.trim();
    if (!name) return;
    const request = this.request;
    this.timer = setTimeout(async () => {
      try {
        const found = await this.submissions.searchArtists(name);
        if (request === this.request) this.results.set(found);
      } catch {
        if (request === this.request) this.failed.set(true);
      }
    }, SEARCH_DELAY_MS);
  }

  pick(artist: Artist): void {
    this.choose({ id: artist.id, name: artist.name });
  }

  /** Nothing is created now: the name travels with the publish. */
  create(): void {
    this.choose({ name: this.query().trim() });
  }

  clear(): void {
    this.choice.set(null);
  }

  ngOnDestroy(): void {
    this.drop();
  }

  private choose(choice: ArtistChoice): void {
    this.drop();
    this.query.set('');
    this.choice.set(choice);
  }

  /** Forgets the search under way and what it had answered. */
  private drop(): void {
    this.request++;
    clearTimeout(this.timer);
    this.results.set(null);
    this.failed.set(false);
  }
}
