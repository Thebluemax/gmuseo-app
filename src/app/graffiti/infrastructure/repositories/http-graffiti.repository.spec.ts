import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { GraffitiRepository } from '../../domain/repositories/graffiti.repository';
import { HttpGraffitiRepository } from './http-graffiti.repository';
import { API_BASE_URL } from '../../../shared/infrastructure/api.config';

const BASE_URL = '/api';
const URL = `${BASE_URL}/v1/graffitis`;
const CAT_A = 'a20c46cf-596c-4481-a214-ec3f025b83a8';
const CAT_B = 'a20c46cf-57f4-4c1d-b358-df1c0c34e986';
const ARTIST = 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e';

function emptyPage() {
  return {
    data: [],
    links: { first: null, last: null, prev: null, next: null },
    meta: { current_page: 1, from: null, last_page: 1, per_page: 10, to: null, total: 0 },
  };
}

/** What the repository puts on the query string for a given filter. */
describe('HttpGraffitiRepository.getList query', () => {
  let repo: GraffitiRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: GraffitiRepository, useClass: HttpGraffitiRepository },
      ],
    });
    repo = TestBed.inject(GraffitiRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  /** Sends the filters and returns the query the API would receive. */
  function queryOf(filters: Parameters<GraffitiRepository['getList']>[0]): Record<string, string> {
    void repo.getList(filters);
    const req = http.expectOne((r) => r.url === URL);
    req.flush(emptyPage());

    return Object.fromEntries(req.request.params.keys().map((k) => [k, req.request.params.get(k)!]));
  }

  it('sends nothing for the defaults: the API keeps latest and no filter', () => {
    expect(queryOf({})).toEqual({});
  });

  it('sends paging as page and per_page', () => {
    expect(queryOf({ page: 2, perPage: 10 })).toEqual({ page: '2', per_page: '10' });
  });

  it('joins several categories with a comma', () => {
    expect(queryOf({ category: [CAT_A, CAT_B] })).toEqual({ category: `${CAT_A},${CAT_B}` });
  });

  it('sends one category as it always was', () => {
    expect(queryOf({ category: [CAT_A] })).toEqual({ category: CAT_A });
  });

  it('sends artists with unidentified among them', () => {
    expect(queryOf({ artist: [ARTIST, 'unidentified'] })).toEqual({ artist: `${ARTIST},unidentified` });
  });

  it('treats an empty list as no filter', () => {
    expect(queryOf({ category: [], artist: [] })).toEqual({});
  });

  it('sends the reference position, the radius and the sort', () => {
    expect(
      queryOf({ latitude: 40.4168, longitude: -3.7038, radius: 1000, sort: 'nearest' }),
    ).toEqual({ latitude: '40.4168', longitude: '-3.7038', radius: '1000', sort: 'nearest' });
  });

  it('sends no radius when none is given, even with a position', () => {
    expect(queryOf({ latitude: 40.4168, longitude: -3.7038, sort: 'nearest' })).toEqual({
      latitude: '40.4168', longitude: '-3.7038', sort: 'nearest',
    });
  });

  it('sends every filter together', () => {
    expect(
      queryOf({
        page: 1,
        perPage: 10,
        category: [CAT_A, CAT_B],
        artist: [ARTIST],
        latitude: 41.3874,
        longitude: 2.1686,
        radius: 250,
        sort: 'oldest',
      }),
    ).toEqual({
      page: '1',
      per_page: '10',
      category: `${CAT_A},${CAT_B}`,
      artist: ARTIST,
      latitude: '41.3874',
      longitude: '2.1686',
      radius: '250',
      sort: 'oldest',
    });
  });
});
