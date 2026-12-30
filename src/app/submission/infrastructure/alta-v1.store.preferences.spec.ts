import { TestBed } from '@angular/core/testing';
import { AltaV1Store } from '../domain/alta-v1.store';
import { PreferencesAltaV1Store } from './alta-v1.store.preferences';
import { API_BASE_URL } from '../../shared/infrastructure/api.config';
import { PREFERENCES_PLUGIN, PreferencesPlugin } from '../../shared/infrastructure/server-url.store.preferences';

describe('PreferencesAltaV1Store', () => {
  let saved: Map<string, string>;

  beforeEach(() => (saved = new Map()));

  /** A store as a freshly started app pointed at `server` builds it. */
  function start(server: string): AltaV1Store {
    const plugin: PreferencesPlugin = {
      get: ({ key }) => Promise.resolve({ value: saved.get(key) ?? null }),
      set: ({ key, value }) => Promise.resolve(void saved.set(key, value)),
      remove: ({ key }) => Promise.resolve(void saved.delete(key)),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: API_BASE_URL, useValue: server },
        { provide: PREFERENCES_PLUGIN, useValue: plugin },
        { provide: AltaV1Store, useClass: PreferencesAltaV1Store },
      ],
    });
    return TestBed.inject(AltaV1Store);
  }

  it('has nothing for a server that never answered', async () => {
    expect(await start('https://a.example/api').get()).toBeNull();
  });

  it('keeps each answer across a restart', async () => {
    await start('https://a.example/api').set(true);
    expect(await start('https://a.example/api').get()).toBeTrue();

    await start('https://a.example/api').set(false);
    expect(await start('https://a.example/api').get()).toBeFalse();
  });

  it('keeps one answer per server', async () => {
    await start('https://a.example/api').set(true);

    expect(await start('https://b.example/api').get()).toBeNull();
  });
});
