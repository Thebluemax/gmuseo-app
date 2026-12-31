import {
  activeFilterCount, defaultFeedFilters, FeedFilters, resetOffered, withoutDistance,
} from './feed-filters.model';

const CATEGORY = 'a20c46cf-596c-4481-a214-ec3f025b83a8';
const ARTIST = 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e';

describe('feed filters model', () => {
  describe('activeFilterCount', () => {
    it('counts nothing for the defaults', () => {
      expect(activeFilterCount(defaultFeedFilters(), true)).toBe(0);
    });

    it('counts a distance other than 1 km, "Todo" included', () => {
      expect(activeFilterCount({ ...defaultFeedFilters(), radius: 250 }, true)).toBe(1);
      expect(activeFilterCount({ ...defaultFeedFilters(), radius: null }, true)).toBe(1);
    });

    it('counts an order other than cercanía', () => {
      expect(activeFilterCount({ ...defaultFeedFilters(), sort: 'latest' }, true)).toBe(1);
      expect(activeFilterCount({ ...defaultFeedFilters(), sort: 'oldest' }, true)).toBe(1);
    });

    it('counts categories and artists once each, however many values they hold', () => {
      const filters: FeedFilters = { ...defaultFeedFilters(), category: [CATEGORY, ARTIST], artist: [ARTIST, 'unidentified'] };
      expect(activeFilterCount(filters, true)).toBe(2);
    });

    it('without a position counts only category and artist', () => {
      const filters: FeedFilters = { category: [], artist: [], radius: 250, sort: 'oldest' };
      expect(activeFilterCount(filters, false)).toBe(0);
      expect(activeFilterCount({ ...filters, category: [CATEGORY] }, false)).toBe(1);
    });
  });

  describe('resetOffered', () => {
    it('with a position, goes back to every default', () => {
      const filters: FeedFilters = { category: [CATEGORY], artist: [ARTIST], radius: null, sort: 'latest' };
      expect(resetOffered(filters, true)).toEqual(defaultFeedFilters());
    });

    it('without a position, clears category and artist and keeps the distance and the order', () => {
      const filters: FeedFilters = { category: [CATEGORY], artist: [ARTIST], radius: 250, sort: 'oldest' };
      expect(resetOffered(filters, false)).toEqual({ category: [], artist: [], radius: 250, sort: 'oldest' });
    });

    it('does not change the object it is given', () => {
      const filters: FeedFilters = { category: [CATEGORY], artist: [], radius: 250, sort: 'nearest' };
      resetOffered(filters, false);
      expect(filters.category).toEqual([CATEGORY]);
    });
  });

  describe('withoutDistance', () => {
    it('drops only the distance limit', () => {
      const filters: FeedFilters = { category: [CATEGORY], artist: [], radius: 250, sort: 'oldest' };
      expect(withoutDistance(filters)).toEqual({ category: [CATEGORY], artist: [], radius: null, sort: 'oldest' });
    });
  });
});
