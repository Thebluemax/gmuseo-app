import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';

import { GraffitiPage } from './graffiti.page';
import { GraffitiFeedService } from '../../application/services/graffiti-feed.service';
import { AuthService } from '../../../auth/application/auth.service';
import { Graffiti } from '../../domain/models/graffiti.model';

describe('GraffitiPage refresh', () => {
  const artwork: Graffiti = {
    id: 'g1', category: 'c', artist: null, latitude: 0, longitude: 0, createdAt: null,
    vote: 0, active: true, cover: '', photos: [], photosCount: 0,
  };
  const feed = {
    items: signal([artwork]),
    loading: signal(false),
    error: signal<string | null>(null),
    refreshing: signal(false),
    refreshError: signal<string | null>(null),
    revision: signal(0),
    loadFirst: jasmine.createSpy('loadFirst'),
    loadNext: jasmine.createSpy('loadNext'),
    refresh: jasmine.createSpy('refresh'),
  };

  async function render() {
    feed.refreshing.set(false);
    feed.refreshError.set(null);
    feed.refresh.calls.reset();
    TestBed.configureTestingModule({
      imports: [GraffitiPage],
      providers: [
        provideRouter([]),
        provideIonicAngular(),
        { provide: GraffitiFeedService, useValue: feed },
        { provide: AuthService, useValue: { isAuthenticated: signal(false) } },
      ],
    });
    const fixture = TestBed.createComponent(GraffitiPage);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('refreshes the feed when the reel is pulled down on its first artwork', async () => {
    const { el } = await render();
    const stage = el.querySelector('.reels') as HTMLElement;

    stage.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100, clientY: 100 }));
    stage.dispatchEvent(new PointerEvent('pointerup', { clientX: 100, clientY: 220 }));

    expect(feed.refresh).toHaveBeenCalledTimes(1);
  });

  it('shows a loading indicator over the artwork while refreshing', async () => {
    const { fixture, el } = await render();

    feed.refreshing.set(true);
    await fixture.whenStable();

    expect(el.querySelector('.reels-refreshing')).not.toBeNull();
    expect(el.querySelector('gm-graffiti-reels')).not.toBeNull();
  });

  it('explains a failed refresh and offers a retry, keeping the artwork', async () => {
    const { fixture, el } = await render();

    feed.refreshError.set('No se pudo actualizar el feed.');
    await fixture.whenStable();

    const notice = el.querySelector('.reels-notice') as HTMLElement;
    expect(notice.textContent).toContain('No se pudo actualizar el feed.');
    (notice.querySelector('ion-button') as HTMLElement).click();
    expect(feed.refresh).toHaveBeenCalledTimes(1);
    expect(el.querySelector('gm-graffiti-reels')).not.toBeNull();
  });
});
