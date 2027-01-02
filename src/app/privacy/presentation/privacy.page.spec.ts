import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { PrivacyPage } from './privacy.page';
import { routes } from '../../app.routes';

const NOTICE =
  'Para mostrar el mapa, tu dispositivo pide las imágenes a OpenStreetMap, que recibe tu dirección IP y la zona que miras. ' +
  'Si buscas una dirección, nuestro servidor envía el texto a OpenStreetMap (Nominatim), sin datos de tu cuenta. ' +
  'Guardamos los resultados hasta 30 días y no anotamos lo que buscas en nuestros registros.';

describe('PrivacyPage', () => {
  it('shows the approved notice, word for word', async () => {
    await TestBed.configureTestingModule({
      imports: [PrivacyPage],
      providers: [provideZonelessChangeDetection(), provideRouter([]), provideIonicAngular()],
    }).compileComponents();
    const fixture = TestBed.createComponent(PrivacyPage);
    await fixture.whenStable();

    const notice = (fixture.nativeElement as HTMLElement).querySelector('.gm-privacy-notice');
    expect(notice?.textContent?.trim()).toBe(NOTICE);
  });

  it('goes back to the access page when it was opened from there, and to Explorar otherwise', async () => {
    const backTo = async (from: string | null): Promise<string> => {
      const params = from === null ? {} : { from };
      await TestBed.configureTestingModule({
        imports: [PrivacyPage],
        providers: [
          provideZonelessChangeDetection(),
          provideRouter([]),
          provideIonicAngular(),
          { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(params) } } },
        ],
      }).compileComponents();
      const page = TestBed.createComponent(PrivacyPage).componentInstance;
      TestBed.resetTestingModule();
      return page.backTo;
    };

    expect(await backTo('/auth/login')).toBe('/auth/login');
    expect(await backTo(null)).toBe('/tabs/catalog');
    expect(await backTo('https://otro.ejemplo')).toBe('/tabs/catalog');
    });

  it('shows the position notice of the nearby list, word for word', async () => {
    await TestBed.configureTestingModule({
      imports: [PrivacyPage],
      providers: [provideZonelessChangeDetection(), provideRouter([]), provideIonicAngular()],
    }).compileComponents();
    const fixture = TestBed.createComponent(PrivacyPage);
    await fixture.whenStable();

    const notice = (fixture.nativeElement as HTMLElement).querySelector('.gm-privacy-location');
    expect(notice?.textContent?.trim()).toBe(
      'Para mostrar graffitis cercanos, la app envía a GMuseo tu posición con cuatro decimales ' +
      '(unos 11 metros de precisión). Esa posición se usa para calcular la lista y no se guarda en GMuseo. ' +
      'No la usamos para identificarte ni la compartimos con terceros.',
    );
  });

  it('has a route in the stack of each page that links to it', () => {
    const paths = routes[0].children?.map((r) => r.path);

    expect(paths).toContain('submit/privacy');
    expect(paths).toContain('profile/privacy');
  });
});
