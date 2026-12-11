import type { Worker } from '@playwright/test';
import { lastTurn, scheduleOf } from '../../src/shared/schedule';
import { DEFAULTS } from '../../src/shared/settings';
import { expect, test } from './fixtures';

const ALARM = 'nightguy-schedule';
const HALF_HOUR_MS = 30 * 60_000;

const minuteOfDay = (minutesFromNow: number) => {
  const now = new Date();
  return (((now.getHours() * 60 + now.getMinutes() + minutesFromNow) % 1440) + 1440) % 1440;
};

const enabled = (worker: Worker) => worker.evaluate(async () => (await chrome.storage.local.get('enabled')).enabled);

const stored = (worker: Worker, key: string) =>
  worker.evaluate(async (name) => (await chrome.storage.local.get(name))[name], key);

const plannedSwitch = (worker: Worker) =>
  worker.evaluate(async (name) => (await chrome.alarms.get(name))?.scheduledTime ?? null, ALARM);

/** Makes the planned switch come up now and waits until NightGuy has dealt with it and planned the next one. */
async function reachPlannedSwitch(worker: Worker): Promise<void> {
  await worker.evaluate((name) => chrome.alarms.create(name, { when: Date.now() }), ALARM);
  await expect.poll(async () => ((await plannedSwitch(worker)) ?? 0) - Date.now()).toBeGreaterThan(HALF_HOUR_MS);
}

test('switches NightGuy on inside the scheduled hours and off outside them', async ({ worker, configure }) => {
  await configure({ enabled: false, scheduled: true, scheduleStart: minuteOfDay(-1), scheduleEnd: minuteOfDay(60) });
  await expect.poll(() => enabled(worker)).toBe(true);

  await configure({ scheduleStart: minuteOfDay(60), scheduleEnd: minuteOfDay(120) });
  await expect.poll(() => enabled(worker)).toBe(false);
});

test('plans to wake at the next switch, and stops planning when the schedule is turned off', async ({ worker, configure }) => {
  await configure({ scheduled: true, scheduleStart: minuteOfDay(60), scheduleEnd: minuteOfDay(120) });
  await expect.poll(async () => ((await plannedSwitch(worker)) ?? 0) - Date.now()).toBeGreaterThan(HALF_HOUR_MS);
  expect(((await plannedSwitch(worker)) ?? 0) - Date.now()).toBeLessThanOrEqual(2 * HALF_HOUR_MS);

  await configure({ scheduled: false });
  await expect.poll(() => plannedSwitch(worker)).toBeNull();
});

test('lets a switch made by hand stand until the next scheduled one', async ({ worker, configure }) => {
  await configure({ scheduled: true, scheduleStart: minuteOfDay(60), scheduleEnd: minuteOfDay(120) });
  await expect.poll(() => enabled(worker)).toBe(false);

  await configure({ enabled: true });
  await reachPlannedSwitch(worker);
  expect(await enabled(worker)).toBe(true);
});

test('makes up for a switch it slept through', async ({ worker, configure }) => {
  await configure({ scheduled: true, scheduleStart: minuteOfDay(60), scheduleEnd: minuteOfDay(120) });
  await expect.poll(() => enabled(worker)).toBe(false);

  await configure({ enabled: true });
  await worker.evaluate(() => chrome.storage.local.set({ scheduleApplied: 0 }));
  await reachPlannedSwitch(worker);
  await expect.poll(() => enabled(worker)).toBe(false);
});

test('eases the levels in after switching NightGuy on, one step a minute', async ({ worker, configure }) => {
  await configure({ enabled: false, scheduled: true, scheduleFade: 60, scheduleStart: minuteOfDay(-30), scheduleEnd: minuteOfDay(240) });
  await expect.poll(() => enabled(worker)).toBe(true);
  await expect.poll(() => stored(worker, 'strength')).toBeLessThanOrEqual(53);
  expect(await stored(worker, 'strength')).toBeGreaterThanOrEqual(49);
  expect(((await plannedSwitch(worker)) ?? 0) - Date.now()).toBeLessThanOrEqual(61_000);

  await configure({ scheduleFade: 0 });
  await expect.poll(() => stored(worker, 'strength')).toBe(100);
});

test('goes on easing in when the schedule is changed while it does', async ({ worker, configure }) => {
  await configure({ enabled: false, scheduled: true, scheduleFade: 60, scheduleStart: minuteOfDay(-30), scheduleEnd: minuteOfDay(240) });
  await expect.poll(() => stored(worker, 'strength')).toBeLessThanOrEqual(53);

  await configure({ scheduleEnd: minuteOfDay(300), scheduleFade: 120 });
  await expect.poll(() => stored(worker, 'strength')).toBeLessThanOrEqual(28);
  expect(await stored(worker, 'strength')).toBeGreaterThanOrEqual(24);
});

test('fades the levels out before it switches NightGuy off', async ({ worker, configure }) => {
  await configure({ scheduled: true, scheduleFade: 60, scheduleStart: minuteOfDay(-120), scheduleEnd: minuteOfDay(30) });
  await expect.poll(() => stored(worker, 'strength')).toBeLessThanOrEqual(51);
  expect(await stored(worker, 'strength')).toBeGreaterThanOrEqual(46);
  expect((await enabled(worker)) ?? true).toBe(true);
});

test('gives the levels in full when the scheduled start finds NightGuy already on', async ({ worker, configure }) => {
  await configure({ scheduled: true, scheduleFade: 60, scheduleStart: minuteOfDay(-5), scheduleEnd: minuteOfDay(240) });
  await expect.poll(() => plannedSwitch(worker)).not.toBeNull();
  expect(await stored(worker, 'strength') ?? 100).toBe(100);
  expect(((await plannedSwitch(worker)) ?? 0) - Date.now()).toBeGreaterThan(HALF_HOUR_MS);
});

test('shows a page the levels only as far as the fade has brought them', async ({ context, origin, configure, pixelAt }) => {
  const halfDimmed = async () => {
    const [red] = await pixelAt(page, 5, 5);
    return red >= 187 && red <= 192;
  };
  await configure({ darkMode: false, warmth: 0, brightness: 50, enabled: false });
  await configure({ scheduled: true, scheduleFade: 60, scheduleStart: minuteOfDay(-30), scheduleEnd: minuteOfDay(240) });
  const page = await context.newPage();
  await page.goto(`${origin}/light`);

  await expect.poll(halfDimmed).toBe(true);
});

test('follows the sun when the schedule is told to', async ({ worker, configure }) => {
  const zone = await worker.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const dark = lastTurn(scheduleOf({ ...DEFAULTS, scheduleSun: true }, zone), Date.now()).on;

  await configure({ enabled: !dark, scheduled: true, scheduleSun: true, scheduleStart: minuteOfDay(dark ? 60 : -60), scheduleEnd: minuteOfDay(dark ? 120 : 60) });
  await expect.poll(() => enabled(worker)).toBe(dark);
});

test('switches NightGuy back on when a pause runs out', async ({ worker, configure }) => {
  await configure({ enabled: false, resumeAt: Date.now() + 2 * HALF_HOUR_MS, resumeAfter: 60 });
  await expect.poll(async () => ((await plannedSwitch(worker)) ?? 0) - Date.now()).toBeGreaterThan(HALF_HOUR_MS);
  expect(await enabled(worker)).toBe(false);

  await configure({ resumeAt: Date.now() - 1000 });
  await expect.poll(() => enabled(worker)).toBe(true);
  await expect.poll(() => stored(worker, 'resumeAt')).toBe(0);
  await expect.poll(() => plannedSwitch(worker)).toBeNull();
});

test('forgets a pause when NightGuy is switched on by hand', async ({ worker, configure }) => {
  await configure({ enabled: false, resumeAt: Date.now() + 2 * HALF_HOUR_MS, resumeAfter: 60 });
  await expect.poll(() => plannedSwitch(worker)).not.toBeNull();

  await configure({ enabled: true });
  await expect.poll(() => stored(worker, 'resumeAt')).toBe(0);
  await expect.poll(() => stored(worker, 'resumeAfter')).toBe(0);
  await expect.poll(() => plannedSwitch(worker)).toBeNull();
});

test('keeps a pause through a scheduled start, and ends it at a scheduled end', async ({ worker, configure }) => {
  await configure({ enabled: false, resumeAt: Date.now() + HALF_HOUR_MS, resumeAfter: 30 });
  await configure({ scheduled: true, scheduleStart: minuteOfDay(-1), scheduleEnd: minuteOfDay(120) });
  await expect.poll(() => stored(worker, 'scheduleApplied')).toBeGreaterThan(0);
  expect(await enabled(worker)).toBe(false);
  expect(await stored(worker, 'resumeAfter')).toBe(30);

  await configure({ scheduleStart: minuteOfDay(60), scheduleEnd: minuteOfDay(120) });
  await expect.poll(() => stored(worker, 'resumeAt')).toBe(0);
  expect(await enabled(worker)).toBe(false);
});
