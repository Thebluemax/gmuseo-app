import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { Map as LeafletMap } from 'leaflet';

import { LocationMapComponent, MapChange, MapView } from './location-map.component';
import { MAP_TILES } from './map-tiles';

const HERE: MapView = { latitude: 41.38745, longitude: 2.16862, zoom: 17 };
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

describe('LocationMapComponent', () => {
  let fixture: ComponentFixture<LocationMapComponent>;
  let changes: MapChange[];
  let el: HTMLElement;

  async function render(url = PIXEL, device: MapView | null = null): Promise<void> {
    TestBed.configureTestingModule({
      imports: [LocationMapComponent],
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: MAP_TILES,
          useValue: { url, attribution: '&copy; <a href="#">OpenStreetMap</a>' },
        },
      ],
    });
    fixture = TestBed.createComponent(LocationMapComponent);
    el = fixture.nativeElement;
    document.body.appendChild(el);
    el.style.display = 'block';
    el.style.width = '360px';
    changes = [];
    fixture.componentInstance.changed.subscribe((c) => changes.push(c));
    fixture.componentRef.setInput('view', HERE);
    fixture.componentRef.setInput('device', device);
    await settle();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 50));
    fixture.detectChanges();
  }

  function leaflet(): LeafletMap {
    return (fixture.componentInstance as unknown as { map: LeafletMap }).map;
  }

  afterEach(() => {
    fixture.destroy();
    el.remove();
  });

  it('shows the OpenStreetMap attribution and buttons to zoom', async () => {
    await render();

    const attribution = el.querySelector<HTMLElement>('.leaflet-control-attribution')!;
    expect(attribution.textContent).toContain('OpenStreetMap');
    expect(attribution.offsetHeight).toBeGreaterThan(0);
    expect(el.querySelector('.leaflet-control-zoom-in')).not.toBeNull();
    expect(el.querySelector('.leaflet-control-zoom-out')).not.toBeNull();
  });

  it('marks the device position when there is one', async () => {
    await render(PIXEL, HERE);

    expect(el.querySelector('.map__device')).not.toBeNull();
  });

  it('reports a move of the person, with the new centre', async () => {
    await render();

    leaflet().panBy([120, 0], { animate: false });

    const last = changes[changes.length - 1];
    expect(last.moved).toBeTrue();
    expect(last.view.longitude).toBeGreaterThan(HERE.longitude);
  });

  it('does not count a zoom as a move', async () => {
    await render();

    leaflet().setZoom(14, { animate: false });

    const last = changes[changes.length - 1];
    expect(last.moved).toBeFalse();
    expect(last.view).toEqual({ ...HERE, zoom: 14 });
  });

  it('re-centres on a new view without calling it a move', async () => {
    await render();

    fixture.componentRef.setInput('view', { latitude: 40.41678, longitude: -3.70379, zoom: 17 });
    await settle();

    expect(changes.every((c) => !c.moved)).toBeTrue();
    expect(leaflet().getCenter().lat).toBeCloseTo(40.41678, 4);
  });

  it('keeps the centre when its size changes', async () => {
    await render();

    el.style.width = '200px';
    await settle();

    expect(changes.every((c) => !c.moved)).toBeTrue();
    expect(leaflet().getCenter().lng).toBeCloseTo(HERE.longitude, 4);
  });

  it('says the tiles did not load and offers to try again', async () => {
    await render('/no-such-tiles/{z}/{x}/{y}.png');
    await new Promise((resolve) => setTimeout(resolve, 500));
    fixture.detectChanges();

    expect(el.querySelector('.map__error')?.textContent).toContain('No se pudo cargar el mapa');

    const redraw = spyOn(
      (fixture.componentInstance as unknown as { layer: { redraw: () => void } }).layer, 'redraw'
    );
    (el.querySelector('.map__error ion-button') as HTMLElement).click();
    await settle();

    expect(redraw).toHaveBeenCalled();
    expect(el.querySelector('.map__error')).toBeNull();
  });
});
