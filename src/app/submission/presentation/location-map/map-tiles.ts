import { InjectionToken } from '@angular/core';
import { environment } from '../../../../environments/environment';

export interface MapTiles {
  url: string;
  attribution: string;
}

export const MAP_TILES = new InjectionToken<MapTiles>('MAP_TILES', {
  providedIn: 'root',
  factory: () => ({
    url: environment.tileUrl,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }),
});
