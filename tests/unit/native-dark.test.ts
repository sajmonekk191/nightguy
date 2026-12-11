import { describe, expect, it } from 'vitest';
import { looksDark } from '../../src/content/native-dark';

const grey = (level: number) => ({ r: level, g: level, b: level, a: 1 });
const white = grey(255);
const nearBlack = grey(18);
const ink = grey(20);
const paper = grey(235);
const many = <T>(value: T, count: number): T[] => Array.from({ length: count }, () => value);

describe('looksDark', () => {
  it('sees an ordinary light page as light', () => {
    expect(looksDark({ backdrop: white, text: ink, surfaces: many(white, 20) })).toBe(false);
  });

  it('sees an ordinary dark page as dark', () => {
    expect(looksDark({ backdrop: nearBlack, text: paper, surfaces: many(nearBlack, 20) })).toBe(true);
  });

  it('still calls a dark page dark when a few spots are light', () => {
    const surfaces = [...many(nearBlack, 17), ...many(white, 3)];
    expect(looksDark({ backdrop: nearBlack, text: paper, surfaces })).toBe(true);
  });

  it('calls a white sheet on a dark backdrop light', () => {
    const surfaces = [...many(nearBlack, 8), ...many(white, 12)];
    expect(looksDark({ backdrop: nearBlack, text: ink, surfaces })).toBe(false);
  });

  it('calls a light page with a dark first screen light', () => {
    expect(looksDark({ backdrop: white, text: ink, surfaces: many(nearBlack, 20) })).toBe(false);
  });

  it('calls a page dark when everything on it is dark and its text is light', () => {
    expect(looksDark({ backdrop: white, text: paper, surfaces: many(nearBlack, 20) })).toBe(true);
  });

  it('goes by the backdrop when too little of the page can be read', () => {
    expect(looksDark({ backdrop: nearBlack, text: paper, surfaces: [] })).toBe(true);
    expect(looksDark({ backdrop: white, text: ink, surfaces: many(nearBlack, 3) })).toBe(false);
  });
});
