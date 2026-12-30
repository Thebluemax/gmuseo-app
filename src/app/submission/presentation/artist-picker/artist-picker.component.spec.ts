import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { ArtistPickerComponent, SEARCH_DELAY_MS } from './artist-picker.component';
import { SubmissionRepository } from '../../domain/submission.repository';
import { Artist, sameArtistName } from '../../domain/models/submission.model';

const FINO: Artist = { id: 'a1', name: 'Tinte Fino' };

describe('sameArtistName', () => {
  it('ignores case, accents and surrounding spaces', () => {
    expect(sameArtistName(' José ', 'jose')).toBeTrue();
    expect(sameArtistName('Peña', 'pena')).toBeTrue();
    expect(sameArtistName('José', 'Josep')).toBeFalse();
  });
});

describe('ArtistPickerComponent', () => {
  let fixture: ComponentFixture<ArtistPickerComponent>;
  let picker: ArtistPickerComponent;
  let el: HTMLElement;
  let searchArtists: jasmine.Spy<(search: string) => Promise<Artist[]>>;

  beforeEach(async () => {
    searchArtists = jasmine.createSpy('searchArtists').and.resolveTo([FINO]);
    await TestBed.configureTestingModule({
      imports: [ArtistPickerComponent],
      providers: [
        provideZonelessChangeDetection(),
        { provide: SubmissionRepository, useValue: { searchArtists } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ArtistPickerComponent);
    picker = fixture.componentInstance;
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  async function settle(ms = 0): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await fixture.whenStable();
  }

  /** What the input emits as the person types, followed by the pause. */
  async function type(value: string): Promise<void> {
    el.querySelector('.artist__search')!
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    await settle(SEARCH_DELAY_MS + 30);
  }

  function suggestions(): string[] {
    return Array.from(el.querySelectorAll('.artist__suggestion')).map((e) => e.textContent!.trim());
  }

  async function click(selector: string): Promise<void> {
    (el.querySelector(selector) as HTMLElement).click();
    await settle();
  }

  function createOption(): HTMLElement | null {
    return el.querySelector('.artist__create');
  }

  it('asks once the typing pauses, with the text typed', async () => {
    picker.search('ti');
    picker.search('tin');
    await settle(SEARCH_DELAY_MS + 30);

    expect(searchArtists.calls.allArgs()).toEqual([['tin']]);
    expect(suggestions()).toEqual(['Tinte Fino']);
  });

  it('picks a suggestion with its id', async () => {
    await type('tinte');

    await click('.artist__suggestion');

    expect(picker.choice()).toEqual({ id: 'a1', name: 'Tinte Fino' });
    expect(el.querySelector('.artist__chosen')?.textContent).toContain('Tinte Fino');
    expect(el.querySelector('.artist__chosen')?.textContent).not.toContain('(nuevo)');
  });

  it('is no choice while the text is only typed', async () => {
    await type('tinte');

    expect(picker.choice()).toBeNull();
  });

  it('offers to create a name no suggestion has, and only keeps it', async () => {
    await type('  Tinte ');

    expect(createOption()?.textContent?.trim()).toBe('Crear artista «Tinte»');
    await click('.artist__create');

    expect(picker.choice()).toEqual({ name: 'Tinte' });
    expect(el.querySelector('.artist__chosen')?.textContent).toContain('(nuevo)');
  });

  it('does not offer to create a name a suggestion has, whatever its case or accents', async () => {
    await type('TINTÉ FINO');

    expect(createOption()).toBeNull();
    expect(suggestions()).toEqual(['Tinte Fino']);
  });

  it('can take the choice back', async () => {
    await type('tinte');
    await click('.artist__suggestion');

    await click('.artist__clear');

    expect(picker.choice()).toBeNull();
    expect(el.querySelector('.artist__search')).not.toBeNull();
  });

  it('says the search failed, offers a retry and no creation', async () => {
    searchArtists.and.rejectWith(new Error('down'));
    await type('nuevo');

    expect(el.querySelector('.artist__error')?.textContent).toContain('No se pudo buscar');
    expect(createOption()).toBeNull();

    searchArtists.and.resolveTo([]);
    await click('.artist__error ion-button');
    await settle(SEARCH_DELAY_MS + 30);

    expect(createOption()).not.toBeNull();
  });

  it('drops the answer for a text that is no longer there', async () => {
    let answer!: (found: Artist[]) => void;
    searchArtists.and.returnValue(new Promise((resolve) => (answer = resolve)));
    await type('tinte');
    await type('');

    answer([FINO]);
    await settle();

    expect(suggestions()).toEqual([]);
    expect(createOption()).toBeNull();
  });
});
