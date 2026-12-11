import type { BrowserContext, Page, Worker } from '@playwright/test';
import { nightAround, scheduleOf } from '../../src/shared/schedule';
import { DEFAULTS } from '../../src/shared/settings';
import { expect, test } from './fixtures';

const stored = (worker: Worker, key: string) =>
  worker.evaluate(async (name) => (await chrome.storage.local.get(name))[name], key);

/** The popup's wording for a message in whatever language the browser runs in. */
const say = (popup: Page, key: string, substitution?: string) =>
  popup.evaluate(([name, value]) => chrome.i18n.getMessage(name as string, value), [key, substitution]);

/** A time of day, in minutes after midnight, the way the popup writes it. */
const spoken = (popup: Page, minutes: number) =>
  popup.evaluate(
    (minute) => new Date(2026, 0, 1, 0, minute).toLocaleTimeString(chrome.i18n.getUILanguage(), { hour: 'numeric', minute: '2-digit' }),
    minutes,
  );

/** A moment's time of day the way the popup writes it. */
const clock = (popup: Page, moment: number) =>
  popup.evaluate(
    (at) => new Date(at).toLocaleTimeString(chrome.i18n.getUILanguage(), { hour: 'numeric', minute: '2-digit' }),
    moment,
  );

const minuteOfDay = (minutesFromNow: number) => {
  const now = new Date();
  return (now.getHours() * 60 + now.getMinutes() + minutesFromNow + 1440) % 1440;
};

const LIT = [127, 147, 255];

/** Where a time of day lies along the bar of the night, once the sheet holding it has come to rest. */
async function onNightBar(popup: Page, minutes: number): Promise<{ x: number; y: number }> {
  const bar = popup.locator('#night-bar');
  await (await bar.elementHandle())?.waitForElementState('stable');
  const box = (await bar.boundingBox())!;
  return { x: box.x + 10 + ((box.width - 20) * minutes) / 1440, y: box.y + box.height / 2 };
}

/** Opens the popup as a tab that believes the given page is the one the user is looking at. */
async function openPopup(context: BrowserContext, worker: Worker, about?: Page): Promise<Page> {
  const tab = about
    ? await worker.evaluate(async (url) => {
        const [found] = await chrome.tabs.query({ url });
        return { id: found?.id, url: found?.url };
      }, about.url())
    : undefined;
  const popup = await context.newPage();
  if (tab) await popup.addInitScript((active) => (chrome.tabs.query = (async () => [active]) as never), tab);
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup/popup.html`);
  return popup;
}

test('shows the settings and saves what the user changes', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  const warmth = popup.getByRole('slider', { name: await say(popup, 'warmth') });
  const brightness = popup.getByRole('slider', { name: await say(popup, 'brightness') });
  const darkMode = popup.getByRole('switch', { name: await say(popup, 'darkMode') });

  await expect(popup.getByRole('switch', { name: 'NightGuy' })).toBeChecked();
  await expect(warmth).toHaveValue('40');
  await expect(brightness).toHaveValue('85');
  await expect(darkMode).toBeChecked();

  await warmth.focus();
  for (let press = 0; press < 5; press++) await popup.keyboard.press('ArrowRight');
  await expect(popup.locator('#warmth-value')).toHaveText(await say(popup, 'percent', '45'));
  await expect.poll(() => stored(worker, 'warmth')).toBe(45);

  await brightness.fill('20');
  await expect(popup.locator('#brightness-value')).toHaveText(await say(popup, 'percent', '20'));
  await expect.poll(() => stored(worker, 'brightness')).toBe(20);

  await warmth.fill('0');
  await expect(popup.locator('#warmth-value')).toHaveText(await say(popup, 'levelOff'));

  await darkMode.click();
  await expect.poll(() => stored(worker, 'darkMode')).toBe(false);
});

test('switches everything off and on again without losing the levels', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  const power = popup.getByRole('switch', { name: 'NightGuy' });

  await power.click();
  await expect.poll(() => stored(worker, 'enabled')).toBe(false);
  await expect(popup.locator('#power-state')).toHaveText(await say(popup, 'stateOff'));
  await expect(popup.locator('#controls')).toHaveAttribute('inert');

  await power.click();
  await expect(popup.locator('#power-state')).toHaveText(await say(popup, 'stateOn'));
  await expect(popup.locator('#controls')).not.toHaveAttribute('inert');
  await expect(popup.locator('#warmth')).toHaveValue('40');
});

test('switches one level off on its own and brings it back as it was', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  const filter = popup.getByRole('switch', { name: await say(popup, 'warmth') });
  const slider = popup.getByRole('slider', { name: await say(popup, 'warmth') });

  await expect(filter).toBeChecked();
  await filter.click();
  await expect.poll(() => stored(worker, 'warmthOn')).toBe(false);
  await expect(popup.locator('#warmth-value')).toHaveText(await say(popup, 'levelOff'));
  await expect(slider).toBeDisabled();
  await expect(popup.getByRole('slider', { name: await say(popup, 'brightness') })).toBeEnabled();

  await filter.click();
  await expect.poll(() => stored(worker, 'warmthOn')).toBe(true);
  await expect(slider).toBeEnabled();
  await expect(slider).toHaveValue('40');
  await expect(popup.locator('#warmth-value')).toHaveText(await say(popup, 'percent', '40'));
});

test('paints the sky from the levels that are switched on', async ({ context, worker, configure }) => {
  await configure({ warmth: 100, brightness: 20 });
  const popup = await openPopup(context, worker);
  const sky = (name: string) => popup.evaluate((property) => getComputedStyle(document.documentElement).getPropertyValue(property), name);
  await expect.poll(() => sky('--night')).toBe('1');

  await popup.getByRole('switch', { name: await say(popup, 'brightness') }).click();
  await expect.poll(() => sky('--day')).toBe('1');
  await expect(popup.locator('#brightness-value')).toHaveText(await say(popup, 'levelOff'));

  await popup.getByRole('switch', { name: await say(popup, 'warmth') }).click();
  await expect(popup.locator('.orb')).toHaveCSS('background-color', 'rgb(255, 214, 102)');
});

test('flips a switch only when the switch itself is clicked, not the rest of its row', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);

  for (const [name, on] of [['darkMode', true], ['warmth', true], ['schedule', false]] as const) {
    const toggle = popup.getByRole('switch', { name: await say(popup, name) });
    await popup.getByText(await say(popup, name), { exact: true }).first().click();
    await expect(toggle).toBeChecked({ checked: on });
    await popup.locator('.row', { has: toggle }).click({ position: { x: 190, y: 12 } });
    await expect(toggle).toBeChecked({ checked: on });
  }

  const schedule = popup.getByRole('switch', { name: await say(popup, 'schedule') });
  await schedule.click();
  await expect(schedule).toBeChecked();
  await expect.poll(() => stored(worker, 'scheduled')).toBe(true);
});

test('keeps NightGuy to scheduled hours and says when it switches next', async ({ context, worker, configure }) => {
  await configure({ scheduleFade: 0 });
  const popup = await openPopup(context, worker);
  const schedule = popup.getByRole('switch', { name: await say(popup, 'schedule') });
  const hours = popup.locator('#hours');
  const state = popup.locator('#power-state');

  await expect(schedule).not.toBeChecked();
  await expect(hours).toBeHidden();
  await expect(state).toHaveText(await say(popup, 'stateOn'));

  await schedule.click();
  await expect(hours).toBeVisible();
  await expect(hours).toHaveText(`${await spoken(popup, 20 * 60)} – ${await spoken(popup, 7 * 60)}`);
  await expect.poll(() => stored(worker, 'scheduled')).toBe(true);

  const [soonOver, later, laterStill] = [minuteOfDay(60), minuteOfDay(120), minuteOfDay(180)];
  await configure({ scheduleStart: minuteOfDay(-1), scheduleEnd: soonOver });
  await expect(popup.getByRole('switch', { name: 'NightGuy' })).toBeChecked();
  await expect(hours).toContainText(await spoken(popup, soonOver));
  await expect(state).toHaveText(await say(popup, 'stateOnUntil', await spoken(popup, soonOver)));

  await configure({ scheduleStart: later, scheduleEnd: laterStill });
  await expect.poll(() => stored(worker, 'enabled')).toBe(false);
  await expect(state).toHaveText(await say(popup, 'stateOffUntil', await spoken(popup, later)));
  await expect(popup.locator('#controls')).toHaveAttribute('inert');
  await expect(schedule).toBeEnabled();

  await popup.getByRole('switch', { name: 'NightGuy' }).click();
  await expect(state).toHaveText(await say(popup, 'stateOnUntil', await spoken(popup, laterStill)));

  await schedule.click();
  await expect(hours).toBeHidden();
  await expect(state).toHaveText(await say(popup, 'stateOn'));
});

test('sets the hours of the night by dragging an end of its bar, and saves them once it is let go', async ({ context, worker, configure }) => {
  await configure({ scheduled: true });
  const popup = await openPopup(context, worker);
  const start = popup.getByRole('slider', { name: await say(popup, 'scheduleStart') });
  const startTime = popup.locator('#start-time');

  await popup.locator('#hours').click();
  await expect(start).toHaveValue('1200');
  await expect(start).toHaveAttribute('aria-valuetext', await spoken(popup, 20 * 60));
  await expect(startTime).toHaveText(await spoken(popup, 20 * 60));
  await expect(popup.locator('#end-time')).toHaveText(await spoken(popup, 7 * 60));
  const hourMarks = await popup.evaluate(() =>
    [0, 6, 12, 18, 0].map((hour) => new Date(2026, 0, 1, hour).toLocaleTimeString(chrome.i18n.getUILanguage(), { hour: 'numeric' })),
  );
  await expect(popup.locator('#night-scale span')).toHaveText(hourMarks);

  const [from, to] = [await onNightBar(popup, 20 * 60), await onNightBar(popup, 21 * 60 + 30)];
  await popup.mouse.move(from.x, from.y);
  await popup.mouse.down();
  await popup.mouse.move(to.x, to.y, { steps: 5 });
  await expect(startTime).toHaveText(await spoken(popup, 21 * 60 + 30));
  expect(await stored(worker, 'scheduleStart')).toBeUndefined();

  await popup.mouse.up();
  await expect.poll(() => stored(worker, 'scheduleStart')).toBe(21 * 60 + 30);
  await expect(popup.locator('#hours')).toHaveText(`${await spoken(popup, 21 * 60 + 30)} – ${await spoken(popup, 7 * 60)}`);
  await expect(start).toBeFocused();
  expect(await stored(worker, 'scheduleEnd')).toBeUndefined();
});

test('moves the nearer end of the night to where its bar is clicked', async ({ context, worker, configure }) => {
  await configure({ scheduled: true });
  const popup = await openPopup(context, worker);
  await popup.locator('#hours').click();

  const morning = await onNightBar(popup, 6 * 60);
  await popup.mouse.click(morning.x, morning.y);
  await expect.poll(() => stored(worker, 'scheduleEnd')).toBe(6 * 60);
  await expect(popup.locator('#end-time')).toHaveText(await spoken(popup, 6 * 60));

  const evening = await onNightBar(popup, 18 * 60 + 45);
  await popup.mouse.click(evening.x, evening.y);
  await expect.poll(() => stored(worker, 'scheduleStart')).toBe(18 * 60 + 45);
  expect(await stored(worker, 'scheduleEnd')).toBe(6 * 60);
});

test('lets the keyboard move an end of the night a quarter of an hour at a time', async ({ context, worker, configure }) => {
  await configure({ scheduled: true, scheduleStart: 20 * 60 + 5 });
  const popup = await openPopup(context, worker);
  const startTime = popup.locator('#start-time');

  await popup.locator('#hours').click();
  await expect(startTime).toHaveText(await spoken(popup, 20 * 60 + 5));

  await popup.getByRole('slider', { name: await say(popup, 'scheduleStart') }).focus();
  await popup.keyboard.press('ArrowRight');
  await expect.poll(() => stored(worker, 'scheduleStart')).toBe(20 * 60 + 15);
  await expect(startTime).toHaveText(await spoken(popup, 20 * 60 + 15));

  await popup.getByRole('slider', { name: await say(popup, 'scheduleEnd') }).focus();
  await popup.keyboard.press('ArrowLeft');
  await popup.keyboard.press('ArrowLeft');
  await expect.poll(() => stored(worker, 'scheduleEnd')).toBe(6 * 60 + 30);
});

test('lights the bar over the hours of the night, around midnight when it ends before it starts', async ({ context, worker, configure, pixelAt }) => {
  await configure({ scheduled: true, scheduleStart: 22 * 60, scheduleEnd: 7 * 60 });
  const popup = await openPopup(context, worker);
  const colourAt = async (minutes: number) => {
    const { x, y } = await onNightBar(popup, minutes);
    return pixelAt(popup, Math.round(x), Math.round(y));
  };

  await popup.locator('#hours').click();
  expect(await colourAt(23 * 60)).toEqual(LIT);
  expect(await colourAt(2 * 60)).toEqual(LIT);
  expect(await colourAt(12 * 60)).not.toEqual(LIT);

  await configure({ scheduleStart: 8 * 60, scheduleEnd: 16 * 60 });
  await expect.poll(() => colourAt(12 * 60)).toEqual(LIT);
  expect(await colourAt(2 * 60)).not.toEqual(LIT);
  expect(await colourAt(23 * 60)).not.toEqual(LIT);
});

test('takes midnight at either end of the bar, and lights all of it for a night that never ends', async ({ context, worker, configure, pixelAt }) => {
  await configure({ scheduled: true });
  const popup = await openPopup(context, worker);
  const start = popup.getByRole('slider', { name: await say(popup, 'scheduleStart') });

  await popup.locator('#hours').click();
  const [from, dayEnd, dayStart, noon] = [await onNightBar(popup, 20 * 60), await onNightBar(popup, 1440), await onNightBar(popup, 0), await onNightBar(popup, 720)];
  await popup.mouse.move(from.x, from.y);
  await popup.mouse.down();
  await popup.mouse.move(dayEnd.x + 40, dayEnd.y, { steps: 5 });
  await popup.mouse.up();
  await expect.poll(() => stored(worker, 'scheduleStart')).toBe(0);
  await expect(popup.locator('#start-time')).toHaveText(await spoken(popup, 0));
  await expect(popup.locator('#hours')).toContainText(await spoken(popup, 0));
  await expect(start).toHaveValue('1440');

  await popup.mouse.click(dayStart.x, dayStart.y);
  await expect.poll(() => stored(worker, 'scheduleEnd')).toBe(0);
  await expect.poll(() => pixelAt(popup, Math.round(noon.x), Math.round(noon.y))).toEqual(LIT);
});

test('keeps a moon up to 60 % brightness, makes it a sun by 100 % and a bigger one above', async ({ context, worker, configure }) => {
  await configure({ warmth: 0, brightness: 20 });
  const popup = await openPopup(context, worker);
  const orb = popup.locator('.orb');
  const rays = popup.locator('.rays');
  const brightness = popup.locator('#brightness');
  const sky = (name: string) => popup.evaluate((property) => getComputedStyle(document.documentElement).getPropertyValue(property), name);
  const blue = () => orb.evaluate((disc) => Number(getComputedStyle(disc).backgroundColor.match(/\d+/g)?.[2]));

  await expect(orb).toHaveCSS('background-color', 'rgb(238, 241, 255)');
  await expect(rays).toHaveCSS('opacity', '0');

  await brightness.fill('60');
  expect(await sky('--day')).toBe('0');
  await expect(orb).toHaveCSS('background-color', 'rgb(238, 241, 255)');

  await brightness.fill('100');
  expect(await sky('--day')).toBe('1');
  expect(await sky('--boost')).toBe('0');
  await expect(orb).toHaveCSS('background-color', 'rgb(255, 214, 102)');
  await expect(rays).toHaveCSS('opacity', '1');

  await brightness.fill('200');
  expect(await sky('--boost')).toBe('1');

  await popup.locator('#warmth').fill('100');
  await expect.poll(blue).toBeLessThan(40);

});

test('keeps the sun or moon the levels make while NightGuy is off, and hides it behind a cloud', async ({ context, worker, configure }) => {
  await configure({ warmth: 0, brightness: 200 });
  const popup = await openPopup(context, worker);
  const power = popup.getByRole('switch', { name: 'NightGuy' });
  const cloud = popup.locator('.cloud');
  const sky = (name: string) => popup.evaluate((property) => getComputedStyle(document.body).getPropertyValue(property), name);
  await expect(popup.locator('.rays')).toHaveCSS('opacity', '1');
  await expect(cloud).toHaveCSS('opacity', '0');

  await power.click();
  await expect(cloud).toHaveCSS('opacity', '1');
  await expect(popup.locator('.rays')).toHaveCSS('opacity', '1');
  await expect(popup.locator('.orb')).toHaveCSS('background-color', 'rgb(255, 214, 102)');
  expect(await sky('--day')).toBe('1');
  expect(await sky('--boost')).toBe('1');

  await configure({ brightness: 20 });
  await expect.poll(() => sky('--day')).toBe('0');
  await expect(popup.locator('.rays')).toHaveCSS('opacity', '0');
  await expect(popup.locator('.orb')).toHaveCSS('background-color', 'rgb(238, 241, 255)');

  await power.click();
  await expect(cloud).toHaveCSS('opacity', '0');
});

test('rests the brightness thumb at 100 % when dragged close to it, but not for the keyboard', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  const slider = popup.locator('#brightness');
  const box = (await slider.boundingBox())!;
  const middle = box.y + box.height / 2;
  const at = (percent: number) => box.x + 10 + ((percent - 20) / 180) * (box.width - 20);

  await popup.mouse.move(at(85), middle);
  await popup.mouse.down();
  await popup.mouse.move(at(103), middle, { steps: 4 });
  await expect(slider).toHaveValue('100');
  await popup.mouse.move(at(140), middle, { steps: 4 });
  await popup.mouse.up();
  expect(Math.abs(Number(await slider.inputValue()) - 140)).toBeLessThanOrEqual(1);

  await slider.fill('100');
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('101');
  await expect.poll(() => stored(worker, 'brightness')).toBe(101);
});

test('stays as wide as its controls when brightness is all the way up', async ({ context, worker, configure }) => {
  await configure({ brightness: 200 });
  const popup = await openPopup(context, worker);
  await popup.setViewportSize({ width: 340, height: 600 });
  await expect(popup.locator('#brightness')).toHaveValue('200');

  expect(await popup.evaluate(() => document.documentElement.scrollWidth)).toBe(340);
});

test('follows changes made elsewhere, such as the keyboard shortcut', async ({ context, worker, configure }) => {
  const popup = await openPopup(context, worker);
  await expect(popup.locator('#enabled')).toBeChecked();

  await configure({ enabled: false, warmth: 72 });
  await expect(popup.locator('#enabled')).not.toBeChecked();
  await expect(popup.locator('#warmth')).toHaveValue('72');
});

test('darkens or leaves the current site at the user\'s choice', async ({ context, worker, origin }) => {
  const page = await context.newPage();
  await page.goto(`${origin}/light`);
  await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

  const popup = await openPopup(context, worker, page);
  const site = popup.getByRole('switch', { name: await say(popup, 'siteToggle', 'localhost') });
  await expect(popup.locator('#site-host')).toHaveText('localhost');
  await expect(popup.locator('#site-state')).toHaveText(await say(popup, 'siteDarkened'));
  await expect(site).toBeChecked();

  await site.click();
  await expect(popup.locator('#site-state')).toHaveText(await say(popup, 'siteLeft'));
  await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'off');
  expect(await stored(worker, 'sites')).toEqual({ localhost: 'off' });

  await site.click();
  await expect(popup.locator('#site-state')).toHaveText(await say(popup, 'siteDarkened'));
  await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
  expect(await stored(worker, 'sites')).toEqual({});
});

test('says when a site is dark on its own and can darken it anyway', async ({ context, worker, origin }) => {
  const page = await context.newPage();
  await page.goto(`${origin}/dark`);
  await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'native');

  const popup = await openPopup(context, worker, page);
  await expect(popup.locator('#site-state')).toHaveText(await say(popup, 'siteNative'));
  await expect(popup.locator('#site-dark')).not.toBeChecked();

  await popup.locator('#site-dark').click();
  await expect(popup.locator('#site-state')).toHaveText(await say(popup, 'siteDarkened'));
  await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
  expect(await stored(worker, 'sites')).toEqual({ localhost: 'on' });
});

test('shows the settings at once, even while the page takes its time to answer', async ({ context, worker, configure }) => {
  await configure({ warmth: 70, brightness: 45 });
  const popup = await context.newPage();
  await popup.addInitScript(() => {
    chrome.tabs.query = (async () => [{ id: 1, url: 'https://www.example.com/' }]) as never;
    chrome.tabs.sendMessage = (() => new Promise(() => undefined)) as never;
  });
  await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup/popup.html`);

  await expect(popup.locator('#enabled')).toBeChecked();
  await expect(popup.locator('#warmth')).toHaveValue('70');
  await expect(popup.locator('#brightness')).toHaveValue('45');
  await expect(popup.locator('#site-host')).toHaveText('example.com');
  await expect(popup.locator('#site-dark')).toBeHidden();
});

test('explains itself on pages it cannot change', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  await expect(popup.locator('#site-host')).toHaveText(await say(popup, 'pageUnreachable'));
  await expect(popup.locator('#site-dark')).toBeHidden();
});

test('shows the current site only while dark mode is on, with dark mode as its one switch', async ({ context, worker, origin }) => {
  const page = await context.newPage();
  await page.goto(`${origin}/light`);
  const popup = await openPopup(context, worker, page);
  const card = popup.locator('#site');
  const darkMode = popup.getByRole('switch', { name: await say(popup, 'darkMode') });
  await expect(card).toBeVisible();
  await expect(card.getByRole('switch')).toHaveCount(1);

  await darkMode.click();
  await expect(card).toBeHidden();

  await darkMode.click();
  await expect(card).toBeVisible();
});

test('switches between presets, each keeping the look it was left with', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  const evening = popup.getByRole('radio', { name: await say(popup, 'presetEvening') });
  const reading = popup.getByRole('radio', { name: await say(popup, 'presetReading') });
  const darkMode = popup.getByRole('switch', { name: await say(popup, 'darkMode') });
  await expect(evening).toBeChecked();

  await popup.locator('#warmth').fill('55');
  await expect.poll(() => stored(worker, 'warmth')).toBe(55);

  await reading.check();
  await expect(popup.locator('#warmth')).toHaveValue('60');
  await expect(popup.locator('#brightness')).toHaveValue('95');
  await expect(popup.locator('#warmth-value')).toHaveText(await say(popup, 'percent', '60'));
  await expect(darkMode).not.toBeChecked();
  await expect.poll(() => stored(worker, 'preset')).toBe('reading');
  expect(await stored(worker, 'darkMode')).toBe(false);

  await evening.check();
  await expect(popup.locator('#warmth')).toHaveValue('55');
  await expect(popup.locator('#brightness')).toHaveValue('85');
  await expect(darkMode).toBeChecked();
});

test('offers to switch back on after a while once NightGuy is off', async ({ context, worker }) => {
  const popup = await openPopup(context, worker);
  const power = popup.getByRole('switch', { name: 'NightGuy' });
  const state = popup.locator('#power-state');
  const presets = popup.locator('#presets');
  const pause = popup.getByRole('group', { name: await say(popup, 'pauseFor') });
  const halfHour = pause.getByRole('button', { name: await say(popup, 'pause30') });
  await expect(presets).toBeVisible();
  await expect(popup.locator('#pause')).toBeHidden();

  await power.click();
  await expect(pause).toBeVisible();
  await expect(presets).toBeHidden();
  await expect(halfHour).toHaveAttribute('aria-pressed', 'false');

  const asked = Date.now();
  await halfHour.click();
  await expect(halfHour).toHaveAttribute('aria-pressed', 'true');
  const resumeAt = (await stored(worker, 'resumeAt')) as number;
  expect(resumeAt - asked).toBeGreaterThanOrEqual(30 * 60_000);
  expect(resumeAt - asked).toBeLessThan(31 * 60_000);
  await expect(state).toHaveText(await say(popup, 'stateOffUntil', await clock(popup, resumeAt)));

  await halfHour.click();
  await expect(halfHour).toHaveAttribute('aria-pressed', 'false');
  await expect(state).toHaveText(await say(popup, 'stateOff'));
  await expect.poll(() => stored(worker, 'resumeAt')).toBe(0);

  await pause.getByRole('button', { name: await say(popup, 'pause60') }).click();
  await expect.poll(() => stored(worker, 'resumeAfter')).toBe(60);
  await power.click();
  await expect(presets).toBeVisible();
  await expect.poll(() => stored(worker, 'resumeAt')).toBe(0);
  await expect(state).toHaveText(await say(popup, 'stateOn'));
});

test('sets the schedule to follow the sun, and how gently it fades, in its sheet', async ({ context, worker, configure }) => {
  await configure({ scheduled: true });
  const popup = await openPopup(context, worker);
  const sheet = popup.locator('#plan-sheet');
  const hours = popup.locator('#hours');
  await expect(sheet).toBeHidden();

  await hours.click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('radio', { name: await say(popup, 'planHours') })).toBeChecked();
  await expect(sheet.getByRole('radio', { name: await say(popup, 'fade30') })).toBeChecked();
  await expect(sheet.getByRole('slider', { name: await say(popup, 'scheduleStart') })).toBeEnabled();
  await expect(popup.locator('#plan-sun')).toBeHidden();
  await onNightBar(popup, 0);
  const ownHoursHeight = (await sheet.boundingBox())?.height;

  await sheet.getByRole('radio', { name: await say(popup, 'planSun') }).check();
  await expect.poll(() => stored(worker, 'scheduleSun')).toBe(true);

  const zone = await popup.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const night = nightAround(scheduleOf({ ...DEFAULTS, scheduleSun: true }, zone), Date.now());
  const [sunset, sunrise] = [await clock(popup, night.from), await clock(popup, night.until ?? 0)];
  await expect(hours).toHaveText(`${sunset} – ${sunrise}`);
  await expect(sheet.getByRole('slider', { name: await say(popup, 'sunset') })).toBeDisabled();
  await expect(sheet.getByRole('slider', { name: await say(popup, 'sunrise') })).toBeDisabled();
  await expect(popup.locator('#start-time')).toHaveText(sunset);
  await expect(popup.locator('#end-time')).toHaveText(sunrise);
  await expect(popup.locator('#plan-sun')).toBeHidden();
  expect((await sheet.boundingBox())?.height).toBe(ownHoursHeight);

  await sheet.getByRole('radio', { name: await say(popup, 'fade60') }).check();
  await expect.poll(() => stored(worker, 'scheduleFade')).toBe(60);

  await sheet.getByRole('button', { name: await say(popup, 'done') }).click();
  await expect(sheet).toBeHidden();
  await expect(hours).toBeFocused();
});

test('says when the levels are still easing in, and when they are fading out', async ({ context, worker, configure }) => {
  const [halfHourAgo, inHalfAnHour, muchLater] = [minuteOfDay(-30), minuteOfDay(30), minuteOfDay(240)];
  await configure({ enabled: false, scheduled: true, scheduleFade: 60, scheduleStart: halfHourAgo, scheduleEnd: muchLater });
  await expect.poll(() => stored(worker, 'enabled')).toBe(true);
  const popup = await openPopup(context, worker);
  const state = popup.locator('#power-state');
  await expect(state).toHaveText(await say(popup, 'stateRising', await spoken(popup, inHalfAnHour)));

  await configure({ scheduleStart: minuteOfDay(-120), scheduleEnd: inHalfAnHour });
  await expect(state).toHaveText(await say(popup, 'stateFalling', await spoken(popup, inHalfAnHour)));
});

test('fits the height a popup can have, even with every row showing', async ({ context, worker, origin, configure }) => {
  await configure({ scheduled: true });
  const page = await context.newPage();
  await page.goto(`${origin}/dark`);
  const popup = await openPopup(context, worker, page);
  await popup.setViewportSize({ width: 340, height: 600 });
  await expect(popup.locator('#site-state')).toHaveText(await say(popup, 'siteNative'));
  await expect(popup.locator('#hours')).toBeVisible();

  expect(await popup.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(600);
});
