import { describe, expect, it } from 'vitest';
import { daylight, placeOf } from '../../src/shared/sun';

const PRAGUE = { latitude: 50.1, longitude: 14.4 };
const TROMSO = { latitude: 69.7, longitude: 19 };
const FEW_MINUTES_MS = 4 * 60_000;

const expectNear = (moment: number | undefined, expected: number) =>
  expect(Math.abs((moment ?? 0) - expected)).toBeLessThan(FEW_MINUTES_MS);

describe('daylight', () => {
  it('finds the short day of midwinter in Prague', () => {
    const day = daylight(PRAGUE, 2026, 11, 21);
    expectNear(day?.rise, Date.UTC(2026, 11, 21, 6, 58));
    expectNear(day?.set, Date.UTC(2026, 11, 21, 15, 2));
  });

  it('finds the long day of midsummer in Prague', () => {
    const day = daylight(PRAGUE, 2026, 5, 21);
    expectNear(day?.rise, Date.UTC(2026, 5, 21, 2, 51));
    expectNear(day?.set, Date.UTC(2026, 5, 21, 19, 15));
  });

  it('keeps to the calendar day of places far from Greenwich', () => {
    const auckland = daylight({ latitude: -36.9, longitude: 174.8 }, 2026, 11, 21);
    expectNear(auckland?.rise, Date.UTC(2026, 11, 20, 16, 57));
    expectNear(auckland?.set, Date.UTC(2026, 11, 21, 7, 39));

    const honolulu = daylight({ latitude: 21.3, longitude: -157.9 }, 2026, 5, 21);
    expectNear(honolulu?.rise, Date.UTC(2026, 5, 21, 15, 49));
    expectNear(honolulu?.set, Date.UTC(2026, 5, 22, 5, 15));
  });

  it('has neither sunrise nor sunset in a polar night or under the midnight sun', () => {
    expect(daylight(TROMSO, 2026, 11, 21)).toBeNull();
    expect(daylight(TROMSO, 2026, 5, 21)).toBeNull();
  });
});

describe('placeOf', () => {
  it('is where the main city of a time zone lies', () => {
    expect(placeOf('Europe/Prague')).toEqual(PRAGUE);
  });

  it('knows a zone by its older name too', () => {
    expect(placeOf('Asia/Calcutta')).toEqual(placeOf('Asia/Kolkata'));
    expect(placeOf('Asia/Calcutta')).not.toBeNull();
  });

  it('is null for a zone that names no place', () => {
    expect(placeOf('UTC')).toBeNull();
    expect(placeOf('Etc/GMT+5')).toBeNull();
    expect(placeOf('toString')).toBeNull();
  });
});
