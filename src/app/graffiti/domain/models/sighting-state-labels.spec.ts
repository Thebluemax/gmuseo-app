import { sightingStateLabel } from './sighting-state-labels';

describe('sightingStateLabel', () => {
  it('labels every state the API announces, in Spanish', () => {
    expect(sightingStateLabel('original')).toBe('Original');
    expect(sightingStateLabel('retouched')).toBe('Retocado');
    expect(sightingStateLabel('partially_covered')).toBe('Parcialmente tapado');
    expect(sightingStateLabel('covered')).toBe('Tapado');
    expect(sightingStateLabel('restored')).toBe('Restaurado');
  });

  it('has no label for a missing state', () => {
    expect(sightingStateLabel(null)).toBeNull();
    expect(sightingStateLabel(undefined)).toBeNull();
  });

  it('leaves out a value it does not know, instead of showing it raw', () => {
    expect(sightingStateLabel('intact')).toBeNull();
    expect(sightingStateLabel('constructor')).toBeNull();
  });
});
