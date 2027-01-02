import {
  afterNextRender, Component, effect, ElementRef, inject, input, OnDestroy, output, signal,
  viewChild,
} from '@angular/core';
import { IonButton, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { location } from 'ionicons/icons';
import { circleMarker, CircleMarker, LatLng, latLng, Map as LeafletMap, map, TileLayer, tileLayer } from 'leaflet';
import { Coordinates } from '../../../shared/domain/geolocation.model';
import { MAP_TILES } from './map-tiles';

export interface MapView extends Coordinates {
  zoom: number;
}

export interface MapChange {
  view: MapView;
  /** The person moved the point under the pin; zooming does not. */
  moved: boolean;
}

/** Further than this from where it was put, the centre was moved by hand. */
const MOVE_TOLERANCE_PX = 2;

/**
 * An OpenStreetMap map with a pin fixed at its centre: the person picks a place
 * by moving the map under it. Only the tiles on screen are requested.
 */
@Component({
  selector: 'gm-location-map',
  standalone: true,
  imports: [IonButton, IonIcon],
  template: `
    <div class="map">
      <div class="map__canvas" #canvas></div>
      <ion-icon class="map__pin" name="location" aria-hidden="true"></ion-icon>
    </div>
    @if (tilesFailed()) {
      <div class="map__error" role="alert">
        <span>No se pudo cargar el mapa.</span>
        <ion-button size="small" fill="outline" (click)="reloadTiles()">Reintentar</ion-button>
      </div>
    }
  `,
  styles: [
    `
      .map { position: relative; height: 320px; isolation: isolate; }
      .map__canvas { height: 100%; border-radius: 10px; }
      .map__pin {
        position: absolute; top: 50%; left: 50%; z-index: 1000;
        transform: translate(-50%, -100%); pointer-events: none;
        font-size: 36px; color: var(--ion-color-danger);
      }
      .map__error { display: flex; flex-direction: column; gap: 8px; padding-top: 8px; color: var(--ion-color-danger); }
    `,
  ],
})
export class LocationMapComponent implements OnDestroy {
  /** Where to show the map. A new object re-centres it. */
  readonly view = input.required<MapView>();
  /** Where the device says it is, when it has said. */
  readonly device = input<Coordinates | null>(null);
  readonly changed = output<MapChange>();

  readonly tilesFailed = signal(false);

  private tiles = inject(MAP_TILES);
  private canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');

  private map?: LeafletMap;
  private layer?: TileLayer;
  private marker?: CircleMarker;
  private resize?: ResizeObserver;
  /** The centre the map was last known to have. */
  private shown!: LatLng;
  private emitted?: MapView;
  private repositioning = false;

  constructor() {
    addIcons({ location });
    afterNextRender(() => this.create());
    effect(() => {
      const view = this.view();
      if (this.map && view !== this.emitted) this.show(view);
    });
    effect(() => this.mark(this.device()));
  }

  ngOnDestroy(): void {
    this.resize?.disconnect();
    this.map?.remove();
  }

  reloadTiles(): void {
    this.tilesFailed.set(false);
    this.layer?.redraw();
  }

  private create(): void {
    const view = this.view();
    this.shown = latLng(view.latitude, view.longitude);
    // Zooming around the centre keeps the chosen point under the pin.
    this.map = map(this.canvas().nativeElement, {
      center: this.shown,
      zoom: view.zoom,
      touchZoom: 'center',
      scrollWheelZoom: 'center',
      doubleClickZoom: 'center',
      boxZoom: false,
      worldCopyJump: true,
    });
    this.layer = tileLayer(this.tiles.url, { attribution: this.tiles.attribution, maxZoom: 19 })
      .on('tileerror', () => this.tilesFailed.set(true))
      .addTo(this.map);
    this.map.on('moveend', () => this.onMoveEnd());
    this.resize = new ResizeObserver(() => this.onResize());
    this.resize.observe(this.canvas().nativeElement);
    this.mark(this.device());
  }

  private show(view: MapView): void {
    this.shown = latLng(view.latitude, view.longitude);
    this.repositioning = true;
    this.map!.setView(this.shown, view.zoom, { animate: false });
    this.repositioning = false;
  }

  private onResize(): void {
    this.repositioning = true;
    this.map!.invalidateSize({ pan: false });
    this.map!.setView(this.shown, this.map!.getZoom(), { animate: false });
    this.repositioning = false;
  }

  private onMoveEnd(): void {
    if (this.repositioning) return;
    const current = this.map!;
    const offset = current.latLngToContainerPoint(this.shown)
      .distanceTo(current.getSize().divideBy(2));
    const moved = offset > MOVE_TOLERANCE_PX;
    if (moved) this.shown = current.getCenter();
    // `wrap` rounds off even when there is nothing to wrap.
    const centre = Math.abs(this.shown.lng) > 180 ? this.shown.wrap() : this.shown;
    this.emitted = { latitude: centre.lat, longitude: centre.lng, zoom: current.getZoom() };
    this.changed.emit({ view: this.emitted, moved });
  }

  private mark(device: Coordinates | null): void {
    if (!this.map) return;
    this.marker?.remove();
    this.marker = undefined;
    if (!device) return;
    this.marker = circleMarker([device.latitude, device.longitude], {
      radius: 7, color: '#fff', weight: 2, fillColor: '#1e88e5', fillOpacity: 1,
      interactive: false, className: 'map__device',
    }).addTo(this.map);
  }
}
