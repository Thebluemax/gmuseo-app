import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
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

  it('has a route in the stack of each page that links to it', () => {
    const paths = routes[0].children?.map((r) => r.path);

    expect(paths).toContain('submit/privacy');
    expect(paths).toContain('profile/privacy');
  });
});
