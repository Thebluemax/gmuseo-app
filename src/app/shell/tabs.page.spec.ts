import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';
import { RouterTestingHarness } from '@angular/router/testing';

import { TabsPage } from './tabs.page';

@Component({ template: '', standalone: true })
class StubPage {}

describe('TabsPage', () => {
  const routes = [
    {
      path: 'tabs',
      component: TabsPage,
      children: [
        { path: 'catalog', component: StubPage },
        { path: 'submit', component: StubPage },
        { path: 'profile', component: StubPage },
      ],
    },
    { path: 'auth/login', component: StubPage },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter(routes), provideIonicAngular()],
    });
  });

  it('shows three tabs in order: Explorar, Subir and Perfil', async () => {
    const harness = await RouterTestingHarness.create('/tabs/catalog');
    const buttons = Array.from(harness.routeNativeElement!.querySelectorAll('ion-tab-button'));

    expect(buttons.map((b) => b.querySelector('ion-label')?.textContent?.trim()))
      .toEqual(['Explorar', 'Subir', 'Perfil']);
    expect(buttons.map((b) => b.getAttribute('href')))
      .toEqual(['/tabs/catalog', '/tabs/submit', '/tabs/profile']);
  });

  it('opens each tab on its own route and marks it selected', async () => {
    const harness = await RouterTestingHarness.create('/tabs/catalog');
    const router = TestBed.inject(Router);
    const tabs = (): HTMLElement[] =>
      Array.from(harness.routeNativeElement!.querySelectorAll<HTMLElement>('ion-tab-button'));

    for (const [index, path] of [[1, '/tabs/submit'], [2, '/tabs/profile'], [0, '/tabs/catalog']] as const) {
      tabs()[index].click();
      await harness.fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 300)); // Ionic marks the tab after the navigation

      expect(router.url).toBe(path);
      expect(tabs()[index].classList.contains('tab-selected')).toBeTrue();
    }
  });
});
