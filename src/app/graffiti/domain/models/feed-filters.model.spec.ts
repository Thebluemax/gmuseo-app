import {
  activeFilterCount, defaultFeedFilters, effectiveSort, FeedFilters, resetOffered, withoutDistance,
} from './feed-filters.model';

const CATEGORY = 'a20c46cf-596c-4481-a214-ec3f025b83a8';
const ARTIST = 'a20c46cf-2c90-4a40-b83b-d5fa7755a33e';

describe('feed filters model', () => {
  describe('effectiveSort', () => {
    it('with a position, applies the order chosen', () => {
      expect(effectiveSort('nearest', true)).toBe('nearest');
      expect(effectiveSort('latest', true)).toBe('latest');
      expect(effectiveSort('oldest', true)).toBe('oldest');
    });

    it('without a position, nearest becomes newest first and the others stay', () => {
      expect(effectiveSort('nearest', false)).toBe('latest');
      expect(effectiveSort('latest', false)).toBe('latest');
      expect(effectiveSort('oldest', false)).toBe('oldest');
    });
  });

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

    it('without a position counts category, artist and an order other than newest first', () => {
      const filters: FeedFilters = { category: [], artist: [], radius: 250, sort: 'nearest' };
      expect(activeFilterCount(filters, false)).toBe(0);
      expect(activeFilterCount({ ...filters, sort: 'latest' }, false)).toBe(0);
      expect(activeFilterCount({ ...filters, sort: 'oldest' }, false)).toBe(1);
      expect(activeFilterCount({ ...filters, sort: 'oldest', category: [CATEGORY] }, false)).toBe(2);
    });

    it('without a position does not count the distance, even when it is not Todo', () => {
      expect(activeFilterCount({ ...defaultFeedFilters(), radius: 250 }, false)).toBe(0);
    });
  });

  describe('resetOffered', () => {
    it('with a position, goes back to every default', () => {
      const filters: FeedFilters = { category: [CATEGORY], artist: [ARTIST], radius: null, sort: 'latest' };
      expect(resetOffered(filters, true)).toEqual(defaultFeedFilters());
    });

    it('without a position, clears category and artist, keeps the distance and sends the order to newest first', () => {
      const filters: FeedFilters = { category: [CATEGORY], artist: [ARTIST], radius: 250, sort: 'oldest' };
      expect(resetOffered(filters, false)).toEqual({ category: [], artist: [], radius: 250, sort: 'latest' });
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
