import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { ProfilePage } from './profile.page';
import { AuthService } from '../../application/auth.service';

describe('ProfilePage', () => {
  it('links to the privacy notice', async () => {
    await TestBed.configureTestingModule({
      imports: [ProfilePage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideIonicAngular(),
        { provide: AuthService, useValue: { user: signal(null) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ProfilePage);
    await fixture.whenStable();

    const link = (fixture.nativeElement as HTMLElement).querySelector('.gm-privacy-link');
    expect(link?.textContent?.trim()).toBe('Aviso de privacidad');
    expect(link?.getAttribute('href') ?? link?.getAttribute('ng-reflect-router-link')).toBe('/tabs/profile/privacy');
  });
});
