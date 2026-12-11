import type { Settings } from './settings';
import { daylight, placeOf, type Place } from './sun';

/** The hours NightGuy is on, as minutes after midnight, an end before the start being on the next day; with `sun`, from sunset to sunrise at that place. */
export interface Schedule {
  start: number;
  end: number;
  sun?: Place | null;
}

/** A moment the schedule switches NightGuy, and whether on or off. */
export interface Turn {
  at: number;
  on: boolean;
}

const DAYS_AROUND = [-1, 0, 1];
const MINUTE_MS = 60_000;

/** The schedule the settings ask for; it follows the sun only in a time zone whose place is known. */
export function scheduleOf(
  settings: Pick<Settings, 'scheduleStart' | 'scheduleEnd' | 'scheduleSun'>,
  timeZone: string,
): Schedule {
  return { start: settings.scheduleStart, end: settings.scheduleEnd, sun: settings.scheduleSun ? placeOf(timeZone) : null };
}

/** The latest switch the schedule made up to a moment; the day before always holds one. */
export function lastTurn(schedule: Schedule, now: number): Turn {
  return turnsAround(schedule, now).findLast((turn) => turn.at <= now)!;
}

/** The first switch the schedule makes after a moment, to the given state if one is named; null when there is none. */
export function nextTurn(schedule: Schedule, now: number, on?: boolean): Turn | null {
  return turnsAround(schedule, now).find((turn) => turn.at > now && (on === undefined || turn.on === on)) ?? null;
}

/** The night the schedule is in at a moment, or the next one ahead: when it switches on, and off again if it ever does. */
export function nightAround(schedule: Schedule, now: number): { from: number; until: number | null } {
  const last = lastTurn(schedule, now);
  const from = last.on ? last.at : (nextTurn(schedule, now, true)?.at ?? now);
  return { from, until: nextTurn(schedule, from, false)?.at ?? null };
}

/** Share of the levels, from 0 to 1, the schedule lets through: it eases them in over `fade` minutes after a switch-on it made at `easedFrom`, and out before its next switch-off. */
export function strengthAt(schedule: Schedule, fade: number, now: number, easedFrom: number): number {
  if (fade <= 0) return 1;
  const off = nextTurn(schedule, now, false);
  const rising = easedFrom > 0 ? (now - easedFrom) / (fade * MINUTE_MS) : 1;
  const falling = off ? (off.at - now) / (fade * MINUTE_MS) : 1;
  return Math.min(1, Math.max(0, Math.min(rising, falling)));
}

/** When the schedule next needs looking at: its next switch, the start of the next fade-out, or a minute on while a fade is under way. */
export function nextWake(schedule: Schedule, fade: number, now: number, easedFrom: number): number | null {
  const next = nextTurn(schedule, now);
  if (!next || fade <= 0) return next?.at ?? null;
  const off = nextTurn(schedule, now, false);
  const fadeOut = off ? off.at - fade * MINUTE_MS : Infinity;
  const fading = now >= fadeOut || (easedFrom > 0 && now < easedFrom + fade * MINUTE_MS);
  return Math.min(next.at, fading ? now + MINUTE_MS : fadeOut);
}

/** Every switch from the day before a moment to the day after it, in order; equal times only ever switch on. */
function turnsAround(schedule: Schedule, now: number): Turn[] {
  return DAYS_AROUND.flatMap((daysAway) => turnsOn(schedule, dayAway(now, daysAway))).sort((early, late) => early.at - late.at);
}

/** The switches of one day: at sunrise and sunset where the schedule follows a sun that does both that day, else at its hours. */
function turnsOn({ start, end, sun }: Schedule, day: Date): Turn[] {
  const light = sun ? daylight(sun, day.getFullYear(), day.getMonth(), day.getDate()) : null;
  if (light) return [{ at: light.rise, on: false }, { at: light.set, on: true }];
  const on = { at: timeOn(day, start), on: true };
  return end === start ? [on] : [on, { at: timeOn(day, end), on: false }];
}

function dayAway(now: number, daysAway: number): Date {
  const day = new Date(now);
  day.setDate(day.getDate() + daysAway);
  return day;
}

function timeOn(day: Date, minutes: number): number {
  return new Date(day).setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
}
