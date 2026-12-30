import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom, map, timeout } from 'rxjs';
import { SubmissionRepository, UploadProgressListener } from '../domain/submission.repository';
import {
  AddressResult, AddressSearchError, Artist, NetworkError, NewGraffiti, PayloadTooLargeError, UnauthorizedError, ValidationError,
} from '../domain/models/submission.model';
import { API_BASE_URL } from '../../shared/infrastructure/api.config';
import { SecureTokenStorage } from '../../auth/domain/token-storage';
import { UPLOAD_REQUEST } from './upload-request';

interface CreatedGraffiti {
  id: string;
}

/** How long the version check waits before counting as unanswered. */
export const VERSION_TIMEOUT_MS = 5000;

/**
 * The whole upload, body and answer: 30 MB at about 1 Mbit/s. Without it a
 * request nobody answers leaves the form publishing for good.
 */
export const UPLOAD_TIMEOUT_MS = 300_000;

interface ArtistDto {
  id: string;
  name: string;
}

@Injectable()
export class HttpSubmissionRepository extends SubmissionRepository {
  private http = inject(HttpClient);
  private baseUrl = inject(API_BASE_URL);
  private tokenStorage = inject(SecureTokenStorage);
  private newRequest = inject(UPLOAD_REQUEST);

  create(graffiti: NewGraffiti, files: Blob[], onProgress?: UploadProgressListener): Promise<string> {
    const form = new FormData();
    form.append('category', graffiti.category);
    // Omit artist_id when unset. Absence *is* unknown authorship: the server
    // stores no artist for the piece. There is no anonymous artist to send.
    if (graffiti.artistId) form.append('artist_id', graffiti.artistId);
    if (graffiti.artistName) form.append('artist_name', graffiti.artistName);
    form.append('latitude', String(graffiti.latitude));
    form.append('longitude', String(graffiti.longitude));
    form.append('location_source', graffiti.locationSource);
    if (graffiti.declaredRights) form.append('declared_rights', 'true');
    if (graffiti.state) form.append('state', graffiti.state);
    if (graffiti.description) form.append('description', graffiti.description);
    files.forEach((file, i) => {
      form.append('files[]', file, `graffiti-${i}.jpg`);
      form.append('photo_positions[]', String(i));
    });

    // Single multipart create (graffiti + first sighting + photos), on a raw
    // XHR so the body leaves the WebView untouched by CapacitorHttp and its
    // upload progress is visible (see upload-request.ts). No Content-Type is
    // set: the browser adds the multipart boundary itself.
    return this.send(form, onProgress);
  }

  private async send(form: FormData, onProgress?: UploadProgressListener): Promise<string> {
    const token = await this.tokenStorage.getAccessToken();
    const xhr = this.newRequest();

    return new Promise<string>((resolve, reject) => {
      let total = 0;
      xhr.open('POST', `${this.baseUrl}/v1/graffitis`);
      xhr.timeout = UPLOAD_TIMEOUT_MS;
      xhr.setRequestHeader('Accept', 'application/json');
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (event) => {
        if (!event.lengthComputable) return;
        total = event.total;
        onProgress?.({ sent: event.loaded, total: event.total });
      };
      // The body is out: from here the wait is the server's. Said even when no
      // progress event came, so the page can change phase.
      xhr.upload.onload = () => onProgress?.({ sent: total || 1, total: total || 1 });

      xhr.onload = () => {
        // The bypass skips authInterceptor, so surface a dead session as a
        // typed error the page can turn into a forced logout.
        if (xhr.status === 401) return reject(new UnauthorizedError());
        // 422 carries the reason — too many files, one too large, not an image.
        // Surface it as the server wrote it: the form shows it next to the
        // selection so the person can fix exactly that.
        if (xhr.status === 422) return reject(toValidationError(xhr.responseText));
        if (xhr.status === 413) return reject(new PayloadTooLargeError());
        if (xhr.status < 200 || xhr.status >= 300) {
          return reject(new Error(`La creación del graffiti falló (HTTP ${xhr.status}).`));
        }
        const id = parseCreatedId(xhr.responseText);
        if (!id) return reject(new Error('La respuesta de creación no incluyó un id.'));
        resolve(id);
      };
      xhr.onerror = () => reject(new NetworkError());
      xhr.ontimeout = xhr.onerror;
      xhr.onabort = xhr.onerror;

      xhr.send(form);
    });
  }

  async supportsAltaV1(): Promise<boolean> {
    const res = await firstValueFrom(
      this.http
        .get<{ data?: { features?: string[] } }>(`${this.baseUrl}/v1/version`)
        .pipe(timeout(VERSION_TIMEOUT_MS))
    );
    // Anything else (a captive portal, a proxy) is no answer about this server.
    if (!res?.data) throw new Error('La respuesta de versión no es válida.');
    return res.data.features?.includes('alta-v1') ?? false;
  }

  /**
   * `POST`, with the text in the body: in a URL it would stay in the access
   * logs. It goes through HttpClient, so the session is renewed as usual.
   */
  async searchAddress(query: string): Promise<AddressResult[]> {
    try {
      const res = await firstValueFrom(
        this.http.post<{ data: AddressResult[] }>(`${this.baseUrl}/v1/geocoding/search`, { q: query })
      );
      return res.data.map(({ label, latitude, longitude }) => ({ label, latitude, longitude }));
    } catch (err) {
      throw toAddressSearchError(err);
    }
  }

  searchArtists(search: string): Promise<Artist[]> {
    // Encoded by hand: HttpParams leaves `+` as it is, which the server reads as a space.
    return firstValueFrom(
      this.http
        .get<{ data: ArtistDto[] }>(`${this.baseUrl}/v1/artists?search=${encodeURIComponent(search)}`)
        .pipe(map((res) => res.data.map((dto) => ({ id: dto.id, name: dto.name }))))
    );
  }
}

function toAddressSearchError(err: unknown): AddressSearchError {
  const response = err instanceof HttpErrorResponse ? err : null;
  if (response?.status !== 429 && response?.status !== 503) return new AddressSearchError('failed');
  // Absent, too, when CORS does not expose the header: the browser hides it.
  const seconds = Number(response.headers.get('Retry-After'));
  return new AddressSearchError(
    response.status === 429 ? 'limited' : 'unavailable',
    Number.isInteger(seconds) && seconds > 0 ? seconds : null
  );
}

/**
 * Laravel's 422 body: a `message` plus `errors` keyed by field. The field
 * messages are what say what went wrong ("The files.0 must not be greater than
 * 4096 kilobytes."); the top-level message only repeats the first of them.
 */
function toValidationError(responseText: string): ValidationError {
  let body: { message?: string; errors?: Record<string, string[]> } = {};
  try {
    body = JSON.parse(responseText);
  } catch {
    body = {};
  }
  const errors = body.errors ?? {};
  const reasons = Object.values(errors).flat();
  const message = reasons.length > 0
    ? reasons.join(' ')
    : body.message ?? 'El servidor rechazó el alta.';

  return new ValidationError(message, errors);
}

function parseCreatedId(responseText: string): string | null {
  try {
    const body = JSON.parse(responseText) as { data?: CreatedGraffiti };
    return body.data?.id ?? null;
  } catch {
    return null;
  }
}
