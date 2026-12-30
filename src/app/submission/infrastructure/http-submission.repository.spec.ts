import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { SubmissionRepository, UploadProgress } from '../domain/submission.repository';
import { UPLOAD_REQUEST } from './upload-request';
import { HttpSubmissionRepository } from './http-submission.repository';
import {
  AddressSearchError, NetworkError, NewGraffiti, PayloadTooLargeError, UnauthorizedError, ValidationError,
} from '../domain/models/submission.model';
import { API_BASE_URL } from '../../shared/infrastructure/api.config';
import { SecureTokenStorage } from '../../auth/domain/token-storage';

const BASE_URL = '/api';
const CATEGORY = 'a20c46cf-596c-4481-a214-ec3f025b83a8';
const ARTIST = 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e';

class StubTokenStorage {
  getAccessToken(): Promise<string | null> {
    return Promise.resolve('token');
  }
}

/** Records what was asked of it; the test decides how the server answers. */
class FakeXhr {
  method = '';
  url = '';
  headers: Record<string, string> = {};
  form?: FormData;
  status = 0;
  responseText = '';
  upload: Partial<Pick<XMLHttpRequestUpload, 'onprogress' | 'onload'>> = {};
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  /** What `send` leads to; a 201 unless the test says otherwise. */
  answer: () => void = () => this.respond(201, { data: { id: 'new-id' } });

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
  }

  setRequestHeader(name: string, value: string): void {
    this.headers[name] = value;
  }

  send(body: FormData): void {
    this.form = body;
    this.answer();
  }

  respond(status: number, body: object | string): void {
    this.status = status;
    this.responseText = typeof body === 'string' ? body : JSON.stringify(body);
    this.onload?.call(this);
  }
}

function base(): NewGraffiti {
  return {
    category: CATEGORY, latitude: 41.3875, longitude: 2.1686,
    locationSource: 'device', declaredRights: false,
  };
}

const PHOTO = () => new Blob(['x'], { type: 'image/jpeg' });

/**
 * `create()` bypasses HttpClient (CapacitorHttp corrupts multipart bodies on
 * native), so the request is asserted on a stand-in XHR.
 */
describe('HttpSubmissionRepository', () => {
  let repo: SubmissionRepository;
  let http: HttpTestingController;
  let xhr: FakeXhr;

  beforeEach(() => {
    xhr = new FakeXhr();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: BASE_URL },
        { provide: SecureTokenStorage, useClass: StubTokenStorage },
        { provide: UPLOAD_REQUEST, useValue: () => xhr as unknown as XMLHttpRequest },
        { provide: SubmissionRepository, useClass: HttpSubmissionRepository },
      ],
    });
    repo = TestBed.inject(SubmissionRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts one multipart request with the session and returns the new id', async () => {
    expect(await repo.create(base(), [PHOTO()])).toBe('new-id');

    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe(`${BASE_URL}/v1/graffitis`);
    expect(xhr.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer token' });
    expect(xhr.form?.get('category')).toBe(CATEGORY);
    expect(xhr.form?.get('latitude')).toBe('41.3875');
    expect(xhr.form?.get('longitude')).toBe('2.1686');
  });

  /**
   * Unknown authorship is the absence of an artist. Sending an empty or invented
   * `artist_id` would be rejected with 422 — there is no anonymous artist row.
   */
  it('omits artist_id and state entirely when none was chosen', async () => {
    await repo.create(base(), [PHOTO()]);

    expect(xhr.form?.has('artist_id')).toBeFalse();
    expect(xhr.form?.has('state')).toBeFalse();
  });

  it('sends artist_id and state when chosen', async () => {
    await repo.create({ ...base(), artistId: ARTIST, state: 'covered' }, [PHOTO()]);

    expect(xhr.form?.get('artist_id')).toBe(ARTIST);
    expect(xhr.form?.get('state')).toBe('covered');
  });

  it('sends where the location came from', async () => {
    await repo.create({ ...base(), locationSource: 'manual' }, [PHOTO()]);

    expect(xhr.form?.get('location_source')).toBe('manual');
  });

  it('sends each file with its position, in the order chosen', async () => {
    await repo.create(base(), [new Blob(['a']), new Blob(['bb']), new Blob(['ccc'])]);

    expect(xhr.form?.getAll('files[]').map((f) => (f as File).size)).toEqual([1, 2, 3]);
    expect(xhr.form?.getAll('photo_positions[]')).toEqual(['0', '1', '2']);
  });

  it('sends the declaration only when the person made it', async () => {
    await repo.create(base(), [PHOTO()]);
    expect(xhr.form?.has('declared_rights')).toBeFalse();

    await repo.create({ ...base(), declaredRights: true }, [PHOTO()]);
    expect(xhr.form?.get('declared_rights')).toBe('true');
  });

  it('reports the bytes sent, and the end of the upload', async () => {
    const seen: UploadProgress[] = [];
    xhr.answer = () => {
      const fire = (handler: unknown, event: ProgressEvent) => (handler as (e: ProgressEvent) => void)(event);
      fire(xhr.upload.onprogress, new ProgressEvent('progress', { lengthComputable: true, loaded: 40, total: 100 }));
      fire(xhr.upload.onload, new ProgressEvent('load'));
      xhr.respond(201, { data: { id: 'new-id' } });
    };

    await repo.create(base(), [PHOTO()], (p) => seen.push(p));

    expect(seen).toEqual([{ sent: 40, total: 100 }, { sent: 100, total: 100 }]);
  });

  it('turns a 401 into a dead session', async () => {
    xhr.answer = () => xhr.respond(401, {});

    await expectAsync(repo.create(base(), [PHOTO()])).toBeRejectedWithError(UnauthorizedError);
  });

  it('turns a 422 into the server\'s own field messages', async () => {
    xhr.answer = () => xhr.respond(422, { errors: { state: ['The selected state is invalid.'] } });

    const error = await repo.create(base(), [PHOTO()]).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).message).toBe('The selected state is invalid.');
  });

  /** A 413 body is whatever the proxy or PHP wrote, often HTML: only the status counts. */
  it('turns a 413 into a size error', async () => {
    xhr.answer = () => xhr.respond(413, '<html></html>');

    await expectAsync(repo.create(base(), [PHOTO()]))
      .toBeRejectedWithError(PayloadTooLargeError, /pesan demasiado/);
  });

  it('turns a request with no answer into a network error, not a size one', async () => {
    xhr.answer = () => xhr.onerror?.();

    await expectAsync(repo.create(base(), [PHOTO()]))
      .toBeRejectedWithError(NetworkError, /conexión/);
  });

  it('turns an aborted request into the same network error', async () => {
    xhr.answer = () => xhr.onabort?.();

    await expectAsync(repo.create(base(), [PHOTO()])).toBeRejectedWithError(NetworkError);
  });

  it('fails on any other status and on a 201 without an id', async () => {
    xhr.answer = () => xhr.respond(500, {});
    await expectAsync(repo.create(base(), [PHOTO()])).toBeRejectedWithError(/HTTP 500/);

    xhr.answer = () => xhr.respond(201, { data: {} });
    await expectAsync(repo.create(base(), [PHOTO()])).toBeRejectedWithError(/id/);
  });

  describe('supportsAltaV1', () => {
    async function answer(body: object | null, status = 200): Promise<boolean> {
      const pending = repo.supportsAltaV1();
      http.expectOne(`${BASE_URL}/v1/version`).flush(body, { status, statusText: String(status) });
      return pending;
    }

    it('is true when the server announces alta-v1', async () => {
      expect(await answer({ data: { app: '1', api: 'v1', features: ['alta-v1'] } })).toBeTrue();
    });

    it('is false when the answer has no features, as the previous API', async () => {
      expect(await answer({ data: { app: '1', api: 'v1' } })).toBeFalse();
    });

    it('gives up after five seconds without an answer', async () => {
      jasmine.clock().install();
      try {
        const pending = repo.supportsAltaV1();
        const request = http.expectOne(`${BASE_URL}/v1/version`);
        jasmine.clock().tick(4999);
        expect(request.cancelled).toBeFalse();
        jasmine.clock().tick(2);

        await expectAsync(pending).toBeRejected();
        expect(request.cancelled).toBeTrue();
      } finally {
        jasmine.clock().uninstall();
      }
    });

    it('rejects an answer that is not the version one, so it replaces nothing', async () => {
      await expectAsync(answer({})).toBeRejected();
    });

    it('rejects when the server cannot be asked', async () => {
      await expectAsync(answer(null, 500)).toBeRejected();
    });
  });

  describe('searchAddress', () => {
    const URL = `${BASE_URL}/v1/geocoding/search`;

    it('posts the text in the body, never in the URL, and reads the places', async () => {
      const pending = repo.searchAddress('Pallars 1');

      const request = http.expectOne(URL);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ q: 'Pallars 1' });
      request.flush({ data: [{ label: 'Pallars', latitude: 41.4, longitude: 2.2 }] });

      expect(await pending).toEqual([{ label: 'Pallars', latitude: 41.4, longitude: 2.2 }]);
    });

    async function failure(status: number, headers: Record<string, string> = {}): Promise<AddressSearchError> {
      const pending = repo.searchAddress('Pallars').catch((e: unknown) => e);
      http.expectOne(URL).flush({}, { status, statusText: String(status), headers });
      return (await pending) as AddressSearchError;
    }

    it('reads a 429 and a 503 with their Retry-After', async () => {
      expect(await failure(429, { 'Retry-After': '30' }))
        .toEqual(jasmine.objectContaining({ reason: 'limited', retryAfter: 30 }));
      expect(await failure(503, { 'Retry-After': '5' }))
        .toEqual(jasmine.objectContaining({ reason: 'unavailable', retryAfter: 5 }));
    });

    it('has no wait to show without the header, and calls anything else a failure', async () => {
      expect((await failure(503)).retryAfter).toBeNull();
      expect((await failure(500)).reason).toBe('failed');
      expect((await failure(422)).reason).toBe('failed');
    });
  });

  it('searches the artists by name, encoding the text, and reads the first page', async () => {
    const pending = repo.searchArtists('a+b & %');

    http.expectOne(`${BASE_URL}/v1/artists?search=a%2Bb%20%26%20%25`).flush({
      data: [{ id: ARTIST, name: 'Artur Artist', bio: null, graffiti_count: 3 }],
    });

    expect(await pending).toEqual([{ id: ARTIST, name: 'Artur Artist' }]);
  });

  it('sends a new artist by name', async () => {
    await repo.create({ ...base(), artistName: 'Nueva' }, [PHOTO()]);

    expect(xhr.form?.get('artist_name')).toBe('Nueva');
    expect(xhr.form?.has('artist_id')).toBeFalse();
  });
});
