import { describe, expect, it } from 'vitest';
import { boostCurve, shadeColor, toCss, warmTint } from '../../src/shared/tint';

describe('warmTint', () => {
  it('leaves light untouched at zero warmth', () => {
    expect(warmTint(0)).toEqual([1, 1, 1]);
  });

  it('removes nearly all blue and about half the green at full warmth', () => {
    const [red, green, blue] = warmTint(100);
    expect(red).toBe(1);
    expect(green).toBeGreaterThan(0.45);
    expect(green).toBeLessThan(0.6);
    expect(blue).toBeLessThan(0.08);
  });

  it('takes away more blue than green, and more of both as warmth rises', () => {
    let [, lastGreen, lastBlue] = warmTint(0);
    for (let warmth = 10; warmth <= 100; warmth += 10) {
      const [, green, blue] = warmTint(warmth);
      expect(blue).toBeLessThan(green);
      expect(green).toBeLessThan(lastGreen);
      expect(blue).toBeLessThan(lastBlue);
      [lastGreen, lastBlue] = [green, blue];
    }
  });

  it('treats out-of-range warmth as the nearest end', () => {
    expect(warmTint(-20)).toEqual(warmTint(0));
    expect(warmTint(250)).toEqual(warmTint(100));
  });
});

describe('shadeColor', () => {
  it('is null when nothing would change', () => {
    expect(shadeColor(0, 100)).toBeNull();
  });

  it('dims every channel alike without warmth', () => {
    expect(shadeColor(0, 50)).toEqual([128, 128, 128]);
  });

  it('keeps red at full strength when only warming', () => {
    const [red, green, blue] = shadeColor(60, 100) ?? [];
    expect(red).toBe(255);
    expect(green).toBeLessThan(255);
    expect(blue).toBeLessThan(green ?? 0);
  });

  it('combines warmth and brightness by multiplying them', () => {
    const [, warmGreen] = shadeColor(60, 100) ?? [];
    const [red, green] = shadeColor(60, 50) ?? [];
    expect(red).toBe(128);
    expect(green).toBeCloseTo((warmGreen ?? 0) / 2, 0);
  });

  it('stops dimming at normal brightness and only warms above it', () => {
    expect(shadeColor(0, 150)).toBeNull();
    expect(shadeColor(60, 200)).toEqual(shadeColor(60, 100));
  });
});

describe('boostCurve', () => {
  const at = (curve: number[], level: number) => curve[Math.round(level * (curve.length - 1))] ?? Number.NaN;

  it('is null at normal brightness and below', () => {
    expect(boostCurve(100)).toBeNull();
    expect(boostCurve(40)).toBeNull();
  });

  it('keeps black black and white white', () => {
    const curve = boostCurve(200) ?? [];
    expect(curve[0]).toBe(0);
    expect(curve.at(-1)).toBe(1);
  });

  it('scales dark tones by the brightness and eases light ones towards white without clipping', () => {
    const curve = boostCurve(200) ?? [];
    expect(at(curve, 1 / 32) / (1 / 32)).toBeCloseTo(2, 1);
    expect(at(curve, 0.5)).toBeCloseTo(0.75, 5);
    expect(at(curve, 0.75)).toBeLessThan(1);
    expect(curve).toEqual([...curve].sort((low, high) => low - high));
  });

  it('brightens more the higher the brightness', () => {
    expect(at(boostCurve(150) ?? [], 0.25)).toBeGreaterThan(0.25);
    expect(at(boostCurve(200) ?? [], 0.25)).toBeGreaterThan(at(boostCurve(150) ?? [], 0.25));
  });
});

describe('toCss', () => {
  it('writes a colour the way CSS reads it', () => {
    expect(toCss([255, 128, 0])).toBe('rgb(255 128 0)');
  });
});
