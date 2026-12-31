import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { RegisterPage } from './register.page';
import { AuthService } from '../../application/auth.service';

describe('RegisterPage', () => {
  it('warns that the alias is public, in one line on the registration form', async () => {
    await TestBed.configureTestingModule({
      imports: [RegisterPage],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        provideIonicAngular(),
        { provide: AuthService, useValue: {} },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(RegisterPage);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const notice = el.querySelector('.alias-notice');
    expect(notice).not.toBeNull();
    expect(notice?.textContent?.trim()).toBe('Tu alias es público: se verá en cada graffiti que publiques.');
  });
});
