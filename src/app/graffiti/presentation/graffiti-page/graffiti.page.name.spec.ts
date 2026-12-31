import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { GraffitiPage } from './graffiti.page';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { AuthService } from '../../../auth/application/auth.service';
import { CategoryService } from '../../../catalog/application/category.service';
import { environment } from 'src/environments/environment';
import { defaultFeedFilters } from '../../domain/models/feed-filters.model';

describe('GraffitiPage name', () => {
  const feed = {
    items: signal([]),
    loading: signal(false),
    error: signal<string | null>(null),
    refreshing: signal(false),
    refreshError: signal<string | null>(null),
    revision: signal(0),
    locationFailure: signal(null),
    replacing: signal(false),
    filters: signal(defaultFeedFilters()),
    position: signal(null),
    applied: signal(defaultFeedFilters()),
    applyFilters: () => Promise.resolve(),
    loadFirst: () => Promise.resolve(),
    loadNext: () => Promise.resolve(),
    refresh: () => Promise.resolve(),
    retry: () => Promise.resolve(),
    dismissRefreshError: () => undefined,
  };

  it('is called GMuseo, on the listing and in the environment', async () => {
    TestBed.configureTestingModule({
      imports: [GraffitiPage],
      providers: [
        provideRouter([]),
        provideIonicAngular(),
        { provide: GraffitiFeedService, useValue: feed },
        { provide: AuthService, useValue: { isAuthenticated: signal(false) } },
        { provide: CategoryService, useValue: { categories: signal([]), loadList: () => Promise.resolve() } },
      ],
    });
    const fixture = TestBed.createComponent(GraffitiPage);
    await fixture.whenStable();
    const brand = (fixture.nativeElement as HTMLElement).querySelector('.feed-header__brand');

    expect(environment.appName).toBe('GMuseo');
    expect(brand?.textContent?.trim()).toBe('GMuseo');
  });
});
