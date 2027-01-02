import { inject, Injectable } from '@angular/core';
import { AltaV1Store } from '../domain/alta-v1.store';
import { API_BASE_URL } from '../../shared/infrastructure/api.config';
import { PREFERENCES_PLUGIN } from '../../shared/infrastructure/server-url.store.preferences';

/** Capacitor Preferences on every platform; one entry per server. */
@Injectable()
export class PreferencesAltaV1Store extends AltaV1Store {
  private plugin = inject(PREFERENCES_PLUGIN);
  private key = `gm_alta_v1:${inject(API_BASE_URL)}`;

  async get(): Promise<boolean | null> {
    const { value } = await this.plugin.get({ key: this.key });
    return value ? value === 'true' : null;
  }

  async set(announced: boolean): Promise<void> {
    await this.plugin.set({ key: this.key, value: String(announced) });
  }
}
