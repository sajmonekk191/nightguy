import { describe, expect, it } from 'vitest';
import { lastTurn, nextTurn, nextWake, nightAround, scheduleOf, strengthAt } from '../../src/shared/schedule';
import { DEFAULTS } from '../../src/shared/settings';

const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes).getTime();
const NIGHT = { start: 20 * 60, end: 7 * 60 };
const AFTERNOON = { start: 13 * 60 + 30, end: 17 * 60 };
const PRAGUE = { latitude: 50.1, longitude: 14.4 };
const FEW_MINUTES_MS = 4 * 60_000;

const expectNear = (moment: number | undefined, expected: number) =>
  expect(Math.abs((moment ?? 0) - expected)).toBeLessThan(FEW_MINUTES_MS);

describe('lastTurn', () => {
  it('is the switch on of this evening during the evening', () => {
    expect(lastTurn(NIGHT, at(10, 21, 30))).toEqual({ at: at(10, 20), on: true });
  });

  it('is still the switch on of yesterday evening before the night ends', () => {
    expect(lastTurn(NIGHT, at(10, 6, 59))).toEqual({ at: at(9, 20), on: true });
  });

  it('is the switch off of this morning during the day', () => {
    expect(lastTurn(NIGHT, at(10, 12))).toEqual({ at: at(10, 7), on: false });
  });

  it('counts a switch from the very minute it falls on', () => {
    expect(lastTurn(NIGHT, at(10, 20))).toEqual({ at: at(10, 20), on: true });
    expect(lastTurn(NIGHT, at(10, 7))).toEqual({ at: at(10, 7), on: false });
  });

  it('handles hours that stay within one day', () => {
    expect(lastTurn(AFTERNOON, at(10, 9))).toEqual({ at: at(9, 17), on: false });
    expect(lastTurn(AFTERNOON, at(10, 14))).toEqual({ at: at(10, 13, 30), on: true });
    expect(lastTurn(AFTERNOON, at(10, 23))).toEqual({ at: at(10, 17), on: false });
  });

  it('only ever switches on when both times are the same', () => {
    const always = { start: 8 * 60, end: 8 * 60 };
    expect(lastTurn(always, at(10, 9))).toEqual({ at: at(10, 8), on: true });
    expect(lastTurn(always, at(10, 7))).toEqual({ at: at(9, 8), on: true });
  });
});

describe('nextTurn', () => {
  it('is the nearest switch ahead, whichever way it goes', () => {
    expect(nextTurn(NIGHT, at(10, 21, 30))).toEqual({ at: at(11, 7), on: false });
    expect(nextTurn(NIGHT, at(10, 12))).toEqual({ at: at(10, 20), on: true });
    expect(nextTurn(NIGHT, at(10, 20))).toEqual({ at: at(11, 7), on: false });
  });

  it('can look for the next switch to one state only', () => {
    expect(nextTurn(NIGHT, at(10, 21, 30), true)).toEqual({ at: at(11, 20), on: true });
    expect(nextTurn(NIGHT, at(10, 12), false)).toEqual({ at: at(11, 7), on: false });
  });

  it('finds no switch off when both times are the same', () => {
    const always = { start: 8 * 60, end: 8 * 60 };
    expect(nextTurn(always, at(10, 9), false)).toBeNull();
    expect(nextTurn(always, at(10, 9))).toEqual({ at: at(11, 8), on: true });
  });
});

describe('a schedule that follows the sun', () => {
  const byTheSun = { ...NIGHT, sun: PRAGUE };
  const midday = Date.UTC(2026, 11, 21, 11);

  it('switches on at sunset and off at the sunrise after it', () => {
    const on = nextTurn(byTheSun, midday);
    const off = nextTurn(byTheSun, on?.at ?? 0);

    expect(lastTurn(byTheSun, midday).on).toBe(false);
    expect(on?.on).toBe(true);
    expectNear(on?.at, Date.UTC(2026, 11, 21, 15, 2));
    expect(off?.on).toBe(false);
    expectNear(off?.at, Date.UTC(2026, 11, 22, 6, 58));
  });

  it('keeps its hours on a day the sun neither rises nor sets', () => {
    const polar = { ...NIGHT, sun: { latitude: 69.7, longitude: 19 } };
    expect(lastTurn(polar, at(21, 21, 30))).toEqual({ at: at(21, 20), on: true });
  });
});

describe('scheduleOf', () => {
  it('is the hours of the settings', () => {
    expect(scheduleOf(DEFAULTS, 'Europe/Prague')).toEqual({ start: 1200, end: 420, sun: null });
  });

  it('follows the sun at the place of the time zone when the settings ask for it', () => {
    expect(scheduleOf({ ...DEFAULTS, scheduleSun: true }, 'Europe/Prague').sun).toEqual(PRAGUE);
  });

  it('stays with the hours in a time zone that names no place', () => {
    expect(scheduleOf({ ...DEFAULTS, scheduleSun: true }, 'UTC').sun).toBeNull();
  });
});

describe('nightAround', () => {
  it('is the night ahead during the day and the night under way after dark', () => {
    const night = { from: at(10, 20), until: at(11, 7) };
    expect(nightAround(NIGHT, at(10, 12))).toEqual(night);
    expect(nightAround(NIGHT, at(10, 23))).toEqual(night);
    expect(nightAround(NIGHT, at(11, 3))).toEqual(night);
  });

  it('has no end when the schedule only ever switches on', () => {
    expect(nightAround({ start: 8 * 60, end: 8 * 60 }, at(10, 9))).toEqual({ from: at(10, 8), until: null });
  });
});

describe('strengthAt', () => {
  const eased = at(10, 20);

  it('eases in after a switch-on the schedule made', () => {
    expect(strengthAt(NIGHT, 30, at(10, 20), eased)).toBe(0);
    expect(strengthAt(NIGHT, 30, at(10, 20, 15), eased)).toBeCloseTo(0.5);
    expect(strengthAt(NIGHT, 30, at(10, 20, 30), eased)).toBe(1);
    expect(strengthAt(NIGHT, 30, at(10, 23), eased)).toBe(1);
  });

  it('is full at once when the schedule found NightGuy already on', () => {
    expect(strengthAt(NIGHT, 30, at(10, 20, 1), 0)).toBe(1);
  });

  it('fades out before the schedule switches off', () => {
    expect(strengthAt(NIGHT, 30, at(11, 6, 29), eased)).toBe(1);
    expect(strengthAt(NIGHT, 30, at(11, 6, 45), eased)).toBeCloseTo(0.5);
    expect(strengthAt(NIGHT, 30, at(11, 6, 59), eased)).toBeCloseTo(1 / 30);
  });

  it('is full at any time without a fade', () => {
    expect(strengthAt(NIGHT, 0, at(10, 20), eased)).toBe(1);
    expect(strengthAt(NIGHT, 0, at(11, 6, 59), eased)).toBe(1);
  });

  it('takes the weaker of the two when a short night makes the fades meet', () => {
    const nap = { start: 20 * 60, end: 20 * 60 + 40 };
    expect(strengthAt(nap, 30, at(10, 20, 20), eased)).toBeCloseTo(2 / 3);
    expect(strengthAt(nap, 30, at(10, 20, 30), eased)).toBeCloseTo(1 / 3);
  });
});

describe('nextWake', () => {
  const eased = at(10, 20);

  it('is the next switch while nothing fades', () => {
    expect(nextWake(NIGHT, 0, at(10, 12), 0)).toBe(at(10, 20));
    expect(nextWake(NIGHT, 30, at(10, 12), 0)).toBe(at(10, 20));
    expect(nextWake(NIGHT, 0, at(10, 22), eased)).toBe(at(11, 7));
  });

  it('is the start of the fade-out once the night is under way', () => {
    expect(nextWake(NIGHT, 30, at(10, 22), eased)).toBe(at(11, 6, 30));
  });

  it('comes every minute while a fade is under way', () => {
    expect(nextWake(NIGHT, 30, at(10, 20, 10), eased)).toBe(at(10, 20, 11));
    expect(nextWake(NIGHT, 30, at(11, 6, 40), eased)).toBe(at(11, 6, 41));
  });

  it('never skips the switch a fade-out leads to', () => {
    expect(nextWake(NIGHT, 30, at(11, 6, 59) + 30_000, eased)).toBe(at(11, 7));
  });
});
