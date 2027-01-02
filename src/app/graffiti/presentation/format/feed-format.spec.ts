import { formatDistance, formatTimeAgo } from './feed-format';

describe('formatDistance', () => {
  it('reads metres under a kilometre', () => {
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(400)).toBe('400 m');
    expect(formatDistance(999.6)).toBe('1000 m');
  });

  it('reads kilometres with one decimal, with a comma', () => {
    expect(formatDistance(1000)).toBe('1 km');
    expect(formatDistance(1240)).toBe('1,2 km');
    expect(formatDistance(2500)).toBe('2,5 km');
  });

  it('has no distance when there is none', () => {
    expect(formatDistance(null)).toBeNull();
  });
});

describe('formatTimeAgo', () => {
  const NOW = Date.parse('2026-06-01T12:00:00Z');
  const ago = (ms: number) => new Date(NOW - ms).toISOString();
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  it('reads minutes, hours and days', () => {
    expect(formatTimeAgo(ago(30_000), NOW)).toBe('hace un momento');
    expect(formatTimeAgo(ago(5 * MIN), NOW)).toBe('hace 5 min');
    expect(formatTimeAgo(ago(3 * HOUR), NOW)).toBe('hace 3 h');
    expect(formatTimeAgo(ago(DAY), NOW)).toBe('hace 1 día');
    expect(formatTimeAgo(ago(4 * DAY), NOW)).toBe('hace 4 días');
  });

  it('reads months and years', () => {
    expect(formatTimeAgo(ago(31 * DAY), NOW)).toBe('hace 1 mes');
    expect(formatTimeAgo(ago(140 * DAY), NOW)).toBe('hace 4 meses');
    expect(formatTimeAgo(ago(400 * DAY), NOW)).toBe('hace 1 año');
    expect(formatTimeAgo(ago(800 * DAY), NOW)).toBe('hace 2 años');
  });

  it('reads a date in the future as just now', () => {
    expect(formatTimeAgo(ago(-10 * MIN), NOW)).toBe('hace un momento');
  });

  it('has nothing to say without a date, or with one it cannot read', () => {
    expect(formatTimeAgo(null, NOW)).toBeNull();
    expect(formatTimeAgo('no es una fecha', NOW)).toBeNull();
  });
});
