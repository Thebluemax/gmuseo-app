import { Component, computed, inject, output, signal } from '@angular/core';
import { IonButton, IonInput, IonItem, IonList, IonNote, IonSpinner } from '@ionic/angular/standalone';
import { SubmissionRepository } from '../../domain/submission.repository';
import {
  ADDRESS_QUERY_LIMITS, AddressResult, AddressSearchError,
} from '../../domain/models/submission.model';

/**
 * Looks an address up, only when the person confirms the search: the provider
 * forbids searching as they type.
 */
@Component({
  selector: 'gm-address-search',
  standalone: true,
  imports: [IonButton, IonInput, IonItem, IonList, IonNote, IonSpinner],
  template: `
    <ion-item lines="full">
      <ion-input
        class="address__query"
        label="Buscar una dirección"
        labelPlacement="floating"
        enterkeyhint="search"
        [maxlength]="limits.max"
        [value]="query()"
        (ionInput)="edit($event.detail.value ?? '')"
        (keydown.enter)="search()">
      </ion-input>
      <ion-button slot="end" fill="outline" class="address__search" [disabled]="!canSearch()" (click)="search()">
        @if (searching()) {
          <ion-spinner name="crescent" aria-label="Buscando"></ion-spinner>
        } @else {
          Buscar
        }
      </ion-button>
    </ion-item>

    @if (error(); as message) {
      <ion-note color="danger" class="address__error" role="alert">{{ message }}</ion-note>
    }

    @if (results(); as found) {
      @if (found.length === 0) {
        <ion-note class="address__none" role="status">Sin resultados para esa dirección.</ion-note>
      } @else {
        <ion-list>
          @for (result of found; track $index) {
            <ion-item button detail="false" class="address__result" (click)="pick(result)">
              <span class="ion-text-wrap">{{ result.label }}</span>
            </ion-item>
          }
        </ion-list>
      }
    }
  `,
  styles: [
    `
      ion-item { --background: transparent; --padding-start: 0; --inner-padding-end: 0; }
    `,
  ],
})
export class AddressSearchComponent {
  /** The place the person chose among the results. */
  readonly picked = output<AddressResult>();

  readonly limits = ADDRESS_QUERY_LIMITS;
  readonly query = signal('');
  readonly searching = signal(false);
  readonly results = signal<AddressResult[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly canSearch = computed(
    () => this.query().trim().length >= ADDRESS_QUERY_LIMITS.min && !this.searching()
  );

  private submissions = inject(SubmissionRepository);
  private request = 0;

  /** What was found belongs to the old text, so it goes. Nothing is asked. */
  edit(text: string): void {
    this.query.set(text);
    this.forget();
  }

  async search(): Promise<void> {
    if (!this.canSearch()) return;
    this.forget();
    const request = this.request;
    this.searching.set(true);
    try {
      const found = await this.submissions.searchAddress(this.query().trim());
      if (request === this.request) this.results.set(found);
    } catch (err) {
      if (request === this.request) this.error.set(messageFor(err));
    } finally {
      if (request === this.request) this.searching.set(false);
    }
  }

  pick(result: AddressResult): void {
    this.forget();
    this.picked.emit(result);
  }

  private forget(): void {
    this.request++;
    this.searching.set(false);
    this.results.set(null);
    this.error.set(null);
  }
}

function messageFor(err: unknown): string {
  if (!(err instanceof AddressSearchError) || err.reason === 'failed') {
    return 'No se pudo buscar la dirección. Podés seguir con el mapa.';
  }
  const when = err.retryAfter === null
    ? 'en un momento'
    : `en ${err.retryAfter} segundo${err.retryAfter === 1 ? '' : 's'}`;
  const what = err.reason === 'limited'
    ? 'Hiciste demasiadas búsquedas.'
    : 'La búsqueda no está disponible ahora.';
  return `${what} Probá de nuevo ${when}, o seguí con el mapa.`;
}
