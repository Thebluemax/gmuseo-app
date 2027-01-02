import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, map } from 'rxjs';
import { GraffitiRepository } from '../../domain/repositories/graffiti.repository';
import { Graffiti, GraffitiDetail } from '../../domain/models/graffiti.model';
import { GraffitiFilters } from '../../domain/models/graffiti-filters.model';
import { PaginatedResponse } from '../../../shared/domain/pagination.model';
import { API_BASE_URL } from '../../../shared/infrastructure/api.config';
import {
  GraffitiDetailDto, GraffitiDto, toGraffiti, toGraffitiDetail,
} from '../adapters/graffiti-api.adapter';

@Injectable()
export class HttpGraffitiRepository extends GraffitiRepository {
  private http = inject(HttpClient);
  private baseUrl = inject(API_BASE_URL);
  private graffitiUrl = `${this.baseUrl}/v1/graffitis`;

  getList(filters: GraffitiFilters = {}): Promise<PaginatedResponse<Graffiti>> {
    return firstValueFrom(
      this.http
        .get<PaginatedResponse<GraffitiDto>>(this.graffitiUrl, {
          params: toParams(filters),
        })
        .pipe(map((res) => ({ ...res, data: res.data.map(toGraffiti) })))
    );
  }

  getById(id: string): Promise<GraffitiDetail> {
    return firstValueFrom(
      this.http
        .get<GraffitiDetailDto>(`${this.graffitiUrl}/${id}`)
        .pipe(map(toGraffitiDetail))
    );
  }
}

/**
 * Several values of one filter travel comma separated (`category=a,b`); an empty
 * list is no filter at all, which is what the API also reads it as.
 */
function toParams(filters: GraffitiFilters): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.page != null) params['page'] = String(filters.page);
  if (filters.perPage != null) params['per_page'] = String(filters.perPage);
  if (filters.category?.length) params['category'] = filters.category.join(',');
  if (filters.artist?.length) params['artist'] = filters.artist.join(',');
  if (filters.latitude != null) params['latitude'] = String(filters.latitude);
  if (filters.longitude != null) params['longitude'] = String(filters.longitude);
  if (filters.radius != null) params['radius'] = String(filters.radius);
  if (filters.sort) params['sort'] = filters.sort;
  return params;
}
