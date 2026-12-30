import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { AddressSearchComponent } from './address-search.component';
import { SubmissionRepository } from '../../domain/submission.repository';
import { AddressResult, AddressSearchError } from '../../domain/models/submission.model';

const PLACE: AddressResult = { label: 'Carrer de Pallars, Barcelona', latitude: 41.4, longitude: 2.2 };

describe('AddressSearchComponent', () => {
  let fixture: ComponentFixture<AddressSearchComponent>;
  let el: HTMLElement;
  let picked: AddressResult[];
  let searchAddress: jasmine.Spy<(query: string) => Promise<AddressResult[]>>;

  beforeEach(async () => {
    searchAddress = jasmine.createSpy('searchAddress').and.resolveTo([PLACE]);
    await TestBed.configureTestingModule({
      imports: [AddressSearchComponent],
      providers: [
        provideZonelessChangeDetection(),
        { provide: SubmissionRepository, useValue: { searchAddress } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AddressSearchComponent);
    el = fixture.nativeElement;
    picked = [];
    fixture.componentInstance.picked.subscribe((r) => picked.push(r));
    await settle();
  });

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();
  }

  function input(): HTMLElement {
    return el.querySelector('.address__query') as HTMLElement;
  }

  async function type(value: string): Promise<void> {
    input().dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    await settle();
  }

  async function click(selector: string): Promise<void> {
    (el.querySelector(selector) as HTMLElement).click();
    await settle();
  }

  function button(): HTMLIonButtonElement {
    return el.querySelector('.address__search') as HTMLIonButtonElement;
  }

  function error(): string | undefined {
    return el.querySelector('.address__error')?.textContent?.trim();
  }

  it('asks nothing while the person types', async () => {
    await type('Carrer');
    await type('Carrer de Pallars');
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(searchAddress).not.toHaveBeenCalled();
  });

  it('searches when confirmed with the button or the enter key', async () => {
    await type(' Pallars ');
    await click('.address__search');
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle();

    expect(searchAddress.calls.allArgs()).toEqual([['Pallars'], ['Pallars']]);
  });

  it('does not search with fewer than three characters', async () => {
    await type('ab');

    expect(button().disabled).toBeTrue();
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await settle();
    expect(searchAddress).not.toHaveBeenCalled();
  });

  it('hands over the result the person picks and closes the list', async () => {
    await type('Pallars');
    await click('.address__search');

    await click('.address__result');

    expect(picked).toEqual([PLACE]);
    expect(el.querySelector('.address__result')).toBeNull();
  });

  it('says there are no results, which is not an error', async () => {
    searchAddress.and.resolveTo([]);
    await type('Nowhere');
    await click('.address__search');

    expect(el.querySelector('.address__none')?.textContent).toContain('Sin resultados');
    expect(error()).toBeUndefined();
  });

  for (const [name, failure, expected] of [
    ['429', new AddressSearchError('limited', 42), 'Hiciste demasiadas búsquedas. Probá de nuevo en 42 segundos'],
    ['503', new AddressSearchError('unavailable', 1), 'no está disponible ahora. Probá de nuevo en 1 segundo,'],
    ['429 without Retry-After', new AddressSearchError('limited'), 'Probá de nuevo en un momento'],
    ['any other failure', new AddressSearchError('failed'), 'No se pudo buscar'],
  ] as const) {
    it(`explains a ${name}, not as "no results"`, async () => {
      searchAddress.and.rejectWith(failure);
      await type('Pallars');
      await click('.address__search');

      expect(error()).toContain(expected);
      expect(el.querySelector('.address__none')).toBeNull();
      expect(button().disabled).toBeFalse();
    });
  }

  it('drops the answer for a text that has since changed', async () => {
    let answer!: (found: AddressResult[]) => void;
    searchAddress.and.returnValue(new Promise((resolve) => (answer = resolve)));
    await type('Pallars');
    await click('.address__search');
    await type('Pallare');

    answer([PLACE]);
    await settle();

    expect(el.querySelector('.address__result')).toBeNull();
  });
});
