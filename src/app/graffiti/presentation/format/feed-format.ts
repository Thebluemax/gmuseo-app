/**
 * Distance as a person reads it, in Spanish: metres under a kilometre, then
 * kilometres with one decimal at most. `null` when there is no distance.
 */
export function formatDistance(metres: number | null): string | null {
  if (metres == null) return null;
  if (metres < 1000) return `${Math.round(metres)} m`;
  const km = Math.round(metres / 100) / 10;
  return `${String(km).replace('.', ',')} km`;
}

/**
 * How long ago the artwork entered the collection, as "hace X". `null` when
 * there is no date to measure from. A date in the future (a clock out of step)
 * reads as just now.
 */
export function formatTimeAgo(createdAt: string | null, now: number): string | null {
  if (!createdAt) return null;
  const then = Date.parse(createdAt);
  if (Number.isNaN(then)) return null;

  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
  const months = Math.floor(days / 30);
  if (months < 12) return `hace ${months} ${months === 1 ? 'mes' : 'meses'}`;
  const years = Math.floor(days / 365);
  return `hace ${years} ${years === 1 ? 'año' : 'años'}`;
}
