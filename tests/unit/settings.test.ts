import { describe, expect, it } from 'vitest';
import { DEFAULTS, levelsInUse, normalizeSettings } from '../../src/shared/settings';

describe('normalizeSettings', () => {
  it('falls back to the defaults when storage is empty', () => {
    expect(normalizeSettings({})).toEqual(DEFAULTS);
  });

  it('keeps valid stored values', () => {
    const stored = {
      enabled: false,
      warmth: 70,
      warmthOn: false,
      brightness: 55,
      brightnessOn: false,
      darkMode: false,
      sites: { 'example.com': 'off' },
      scheduled: true,
      scheduleStart: 1290,
      scheduleEnd: 375,
      scheduleSun: true,
      scheduleFade: 60,
      strength: 40,
      resumeAt: 1_800_000_000_000,
      resumeAfter: 60,
      preset: 'film',
      presets: {
        evening: { warmth: 10, warmthOn: false, brightness: 60, brightnessOn: true, darkMode: false },
        reading: { warmth: 80, warmthOn: true, brightness: 120, brightnessOn: false, darkMode: true },
        film: { warmth: 5, warmthOn: true, brightness: 90, brightnessOn: true, darkMode: true },
      },
    };
    expect(normalizeSettings(stored)).toEqual(stored);
  });

  it('pulls levels back into their ranges and rounds them', () => {
    const settings = normalizeSettings({ warmth: 140.6, brightness: 3 });
    expect(settings.warmth).toBe(100);
    expect(settings.brightness).toBe(20);
    expect(normalizeSettings({ brightness: 260 }).brightness).toBe(200);
    expect(normalizeSettings({ brightness: 150 }).brightness).toBe(150);
    expect(normalizeSettings({ warmth: 33.4 }).warmth).toBe(33);
  });

  it('replaces values of the wrong kind with defaults', () => {
    const settings = normalizeSettings({ enabled: 'yes', warmth: '40', brightness: Number.NaN, sites: 'all' });
    expect(settings).toEqual(DEFAULTS);
  });

  it('drops site choices it does not understand', () => {
    const settings = normalizeSettings({ sites: { 'a.com': 'on', 'b.com': 'maybe', 'c.com': 1 } });
    expect(settings.sites).toEqual({ 'a.com': 'on' });
  });

  it('starts with both levels switched on and a schedule from 20:00 to 7:00 that is off', () => {
    expect(DEFAULTS).toMatchObject({ warmthOn: true, brightnessOn: true, scheduled: false, scheduleStart: 1200, scheduleEnd: 420 });
  });

  it('keeps schedule times within the day', () => {
    expect(normalizeSettings({ scheduleStart: 1440, scheduleEnd: -5 })).toMatchObject({ scheduleStart: 1439, scheduleEnd: 0 });
    expect(normalizeSettings({ scheduleStart: '20:00' }).scheduleStart).toBe(DEFAULTS.scheduleStart);
  });
});

describe('normalizeSettings for what came with presets, pauses and fades', () => {
  it('starts on the evening preset with a half-hour fade, at full strength and without a pause', () => {
    expect(DEFAULTS).toMatchObject({ preset: 'evening', scheduleSun: false, scheduleFade: 30, strength: 100, resumeAt: 0, resumeAfter: 0 });
    expect(DEFAULTS.presets.evening).toEqual({ warmth: 40, warmthOn: true, brightness: 85, brightnessOn: true, darkMode: true });
  });

  it('falls back to the evening preset for a name it does not know', () => {
    expect(normalizeSettings({ preset: 'party' }).preset).toBe('evening');
  });

  it('repairs each preset on its own, level by level', () => {
    const { presets } = normalizeSettings({ presets: { reading: { warmth: 300, darkMode: 'no' }, film: 'none' } });
    expect(presets.reading).toEqual({ ...DEFAULTS.presets.reading, warmth: 100 });
    expect(presets.film).toEqual(DEFAULTS.presets.film);
    expect(presets.evening).toEqual(DEFAULTS.presets.evening);
  });

  it('takes no notice of the sites an older version left unshaded', () => {
    expect(normalizeSettings({ unshadedSites: ['youtube.com'] })).toEqual(DEFAULTS);
  });

  it('keeps strength, fade and pause within what they can be', () => {
    expect(normalizeSettings({ strength: 140, scheduleFade: 999, resumeAt: -5, resumeAfter: -1 })).toMatchObject({
      strength: 100,
      scheduleFade: 120,
      resumeAt: 0,
      resumeAfter: 0,
    });
    expect(normalizeSettings({ resumeAt: Number.NaN }).resumeAt).toBe(0);
  });
});

describe('levelsInUse', () => {
  const levels = { warmth: 70, warmthOn: true, brightness: 55, brightnessOn: true };

  it('is the stored levels while both are switched on', () => {
    expect(levelsInUse(levels)).toEqual({ warmth: 70, brightness: 55 });
  });

  it('counts a level that is switched off as leaving the page alone', () => {
    expect(levelsInUse({ ...levels, warmthOn: false })).toEqual({ warmth: 0, brightness: 55 });
    expect(levelsInUse({ ...levels, brightnessOn: false })).toEqual({ warmth: 70, brightness: 100 });
  });

  it('lets through only the share of each level the schedule has eased in', () => {
    expect(levelsInUse({ ...levels, strength: 50 })).toEqual({ warmth: 35, brightness: 78 });
    expect(levelsInUse({ ...levels, brightness: 150, strength: 50 })).toEqual({ warmth: 35, brightness: 125 });
    expect(levelsInUse({ ...levels, strength: 0 })).toEqual({ warmth: 0, brightness: 100 });
    expect(levelsInUse({ ...levels, strength: 100 })).toEqual({ warmth: 70, brightness: 55 });
  });
});
