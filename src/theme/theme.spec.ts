// The palette as the browser resolves it. Karma runs with the light scheme, so
// these are the light values; the dark ones are checked by the device pass.
describe('paleta de la app en claro', () => {
  const css = (name: string): string =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim().toLowerCase();

  /** WCAG contrast ratio between two #rrggbb colours. */
  function ratio(a: string, b: string): number {
    const lum = (hex: string): number => {
      const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
      return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }

  it('sets the prototype tokens on the Ionic variables', () => {
    expect(css('--ion-background-color')).toBe('#ffffff');
    expect(css('--ion-text-color')).toBe('#111111');
    expect(css('--ion-color-primary')).toBe('#111111');
    expect(css('--ion-color-dark')).toBe('#111111');
    expect(css('--ion-color-medium')).toBe('#6f6f6f');
    expect(css('--ion-color-light')).toBe('#f4f5f8');
    expect(css('--ion-color-danger')).toBe('#c8283a');
    expect(css('--ion-color-success')).toBe('#17814f');
    expect(css('--ion-color-warning')).toBe('#555555');
    expect(css('--gm-line')).toBe('#ebebeb');
    expect(css('--gm-soft')).toBe('#f3f3f3');
  });

  it('gives every colour its -rgb, -contrast, -shade and -tint', () => {
    for (const name of ['primary', 'dark', 'medium', 'light', 'success', 'warning', 'danger']) {
      expect(css(`--ion-color-${name}-rgb`)).not.toBe('');
      expect(css(`--ion-color-${name}-contrast`)).not.toBe('');
      expect(css(`--ion-color-${name}-shade`)).not.toBe('');
      expect(css(`--ion-color-${name}-tint`)).not.toBe('');
    }
    expect(css('--ion-color-primary-rgb')).toBe('17, 17, 17');
    expect(css('--ion-color-medium-rgb')).toBe('111, 111, 111');
  });

  it('keeps the primary action monochrome: ink fill, background text', () => {
    expect(css('--ion-color-primary-contrast')).toBe(css('--ion-background-color'));
  });

  it('keeps secondary text readable on the background and on the soft surface', () => {
    const muted = css('--ion-color-medium');
    expect(ratio(muted, css('--ion-background-color'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(muted, css('--gm-soft'))).toBeGreaterThanOrEqual(4.5);
  });
});
