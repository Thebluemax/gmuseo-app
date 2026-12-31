export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Why the device gave no position. Each case is resolved by a different action
 * — grant the permission, switch location on, or simply try again — so the
 * form must tell them apart instead of showing one generic failure.
 */
export type LocationFailure = 'permission_denied' | 'unavailable' | 'timeout';

export class LocationError extends Error {
  constructor(readonly reason: LocationFailure, message?: string) {
    super(message ?? reason);
    this.name = 'LocationError';
  }
}
