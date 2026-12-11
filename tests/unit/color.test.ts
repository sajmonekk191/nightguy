import { describe, expect, it } from 'vitest';
import { luma, over, parseRgb } from '../../src/shared/color';

describe('parseRgb', () => {
  it('reads the notations computed styles use', () => {
    expect(parseRgb('rgb(255, 128, 0)')).toEqual({ r: 255, g: 128, b: 0, a: 1 });
    expect(parseRgb('rgba(0, 0, 0, 0)')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseRgb('rgba(10, 20, 30, 0.5)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseRgb('rgb(10 20 30 / 25%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.25 });
  });

  it('is null for notations it does not read', () => {
    expect(parseRgb('oklch(0.7 0.1 200)')).toBeNull();
    expect(parseRgb('color(srgb 1 0 0)')).toBeNull();
    expect(parseRgb('transparent')).toBeNull();
  });
});

describe('over', () => {
  const white = { r: 255, g: 255, b: 255, a: 1 };
  const black = { r: 0, g: 0, b: 0, a: 1 };

  it('shows an opaque colour as it is', () => {
    expect(over(black, white)).toEqual(black);
  });

  it('shows what is underneath a clear colour', () => {
    expect(over({ r: 0, g: 0, b: 0, a: 0 }, white)).toEqual(white);
  });

  it('blends a half-clear colour evenly', () => {
    expect(over({ r: 0, g: 0, b: 0, a: 0.5 }, white)).toEqual({ r: 127.5, g: 127.5, b: 127.5, a: 1 });
  });

  it('stays clear when both colours are clear', () => {
    expect(over({ r: 9, g: 9, b: 9, a: 0 }, { r: 5, g: 5, b: 5, a: 0 }).a).toBe(0);
  });
});

describe('luma', () => {
  it('runs from black to white and weighs green most', () => {
    expect(luma({ r: 0, g: 0, b: 0, a: 1 })).toBe(0);
    expect(luma({ r: 255, g: 255, b: 255, a: 1 })).toBeCloseTo(1);
    expect(luma({ r: 0, g: 255, b: 0, a: 1 })).toBeGreaterThan(luma({ r: 255, g: 0, b: 0, a: 1 }));
    expect(luma({ r: 255, g: 0, b: 0, a: 1 })).toBeGreaterThan(luma({ r: 0, g: 0, b: 255, a: 1 }));
  });
});
