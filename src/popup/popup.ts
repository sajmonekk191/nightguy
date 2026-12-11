import type { PageRequest, PageState } from '../shared/messages';
import { withPreset } from '../shared/presets';
import { lastTurn, nextTurn, scheduleOf } from '../shared/schedule';
import {
  BRIGHTNESS_RANGE,
  followSettings,
  levelsInUse,
  NORMAL_BRIGHTNESS,
  PRESET_NAMES,
  saveSettings,
  STRENGTH_RANGE,
  WARMTH_RANGE,
  type PresetName,
  type Settings,
} from '../shared/settings';
import { isDarkened, siteKey, withSiteChoice } from '../shared/site';
import { toCss, warmTint, type Rgb } from '../shared/tint';
import { showPlan } from './plan';
import { byId, clockTime, showChoice, text } from './words';

type LevelKey = 'warmth' | 'brightness';

interface Level {
  input: HTMLInputElement;
  toggle: HTMLInputElement;
  output: HTMLOutputElement;
  range: { min: number; max: number };
  heldUntil: number;
  gliding: number;
  save: { soon(value: number): void; now(): void };
}

const SAVE_EVERY_MS = 40;
const HOLD_MS = 400;
const GLIDE_MS = 320;
const MINUTE_MS = 60_000;
const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const MOONLIGHT: Rgb = [238, 241, 255];
const SUNLIGHT: Rgb = [255, 214, 102];
const DAYBREAK = 0.4;
const MOON_UNTIL = 60;
const DETENT = 4;
const GRADIENT_STOPS = 6;

const enabled = byId<HTMLInputElement>('enabled');
const powerState = byId('power-state');
const controls = byId('controls');
const presets = byId<HTMLFieldSetElement>('presets');
const pause = byId('pause');
const pauseChips = [...pause.querySelectorAll('button')];
const darkMode = byId<HTMLInputElement>('dark-mode');
const siteRow = byId('site');
const siteHost = byId('site-host');
const siteState = byId('site-state');
const siteDark = byId<HTMLInputElement>('site-dark');
const sky = document.documentElement.style;
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

const levels: Record<LevelKey, Level> = {
  warmth: createLevel('warmth', WARMTH_RANGE),
  brightness: createLevel('brightness', BRIGHTNESS_RANGE, NORMAL_BRIGHTNESS),
};

let settings: Settings | undefined;
let presetShown: PresetName | undefined;
let site: string | null = null;
let page: PageState | null | undefined;

start();

async function start(): Promise<void> {
  for (const element of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    element.textContent = text(element.dataset.i18n ?? '');
  }
  levels.warmth.input.style.setProperty('--range', warmthGradient());

  enabled.addEventListener('change', () => saveSettings({ enabled: enabled.checked }));
  darkMode.addEventListener('change', () => saveSettings({ darkMode: darkMode.checked }));
  presets.addEventListener('change', (event) => changePreset((event.target as HTMLInputElement).value));
  pause.addEventListener('click', (event) => {
    const chip = pauseChips.find((button) => button === event.target);
    if (chip) togglePause(Number(chip.value));
  });
  siteDark.addEventListener('change', () => {
    if (!settings || !site || !page) return;
    void saveSettings({ sites: withSiteChoice(settings.sites, site, siteDark.checked, page.nativelyDark) });
  });

  void readPage();
  await followSettings((latest) => {
    settings = latest;
    render(latest);
  });
}

function createLevel(key: LevelKey, range: { min: number; max: number }, rest?: number): Level {
  const input = byId<HTMLInputElement>(key);
  const toggle = byId<HTMLInputElement>(`${key}-on`);
  const level: Level = {
    input,
    toggle,
    output: byId<HTMLOutputElement>(`${key}-value`),
    range,
    heldUntil: 0,
    gliding: 0,
    save: createSaver(key),
  };
  input.min = String(range.min);
  input.max = String(range.max);
  let dragging = false;
  if (rest !== undefined) input.style.setProperty('--rest', String(share(rest, range)));
  input.addEventListener('pointerdown', () => (dragging = true));
  input.addEventListener('input', () => {
    if (dragging && rest !== undefined && Math.abs(input.valueAsNumber - rest) <= DETENT) input.valueAsNumber = rest;
    cancelAnimationFrame(level.gliding);
    level.heldUntil = performance.now() + HOLD_MS;
    showLevel(level);
    level.save.soon(input.valueAsNumber);
  });
  input.addEventListener('change', () => {
    dragging = false;
    level.save.now();
  });
  toggle.addEventListener('change', () => {
    showLevel(level);
    void saveSettings({ [`${key}On`]: toggle.checked });
  });
  return level;
}

/** Switches to the preset of a name, letting its levels in even if one was touched a moment ago. */
function changePreset(value: string): void {
  const name = PRESET_NAMES.find((preset) => preset === value);
  if (!settings || !name) return;
  for (const level of Object.values(levels)) level.heldUntil = 0;
  void saveSettings(withPreset(settings, name));
}

/** Asks for NightGuy to come back on by itself after some minutes, or takes that back when asked for the same again. */
function togglePause(minutes: number): void {
  const taken = settings?.resumeAfter === minutes && settings.resumeAt > 0;
  void saveSettings(taken ? { resumeAt: 0, resumeAfter: 0 } : { resumeAt: Date.now() + minutes * MINUTE_MS, resumeAfter: minutes });
}

/** Saves the latest value of a level at a steady pace while it is dragged, and at once on release. */
function createSaver(key: LevelKey): Level['save'] {
  let waiting: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const now = () => {
    clearTimeout(timer);
    timer = undefined;
    if (waiting !== undefined) void saveSettings({ [key]: waiting });
    waiting = undefined;
  };
  return {
    now,
    soon(value) {
      waiting = value;
      timer ??= setTimeout(now, SAVE_EVERY_MS);
    },
  };
}

function render(latest: Settings): void {
  const glide = presetShown !== undefined && presetShown !== latest.preset && !stillness.matches;
  presetShown = latest.preset;
  enabled.checked = latest.enabled;
  controls.inert = presets.disabled = !latest.enabled;
  pause.inert = latest.enabled;
  powerState.textContent = powerText(latest, Date.now());
  darkMode.checked = latest.darkMode;
  showChoice(presets, latest.preset);
  for (const chip of pauseChips) chip.ariaPressed = String(latest.resumeAt > 0 && latest.resumeAfter === Number(chip.value));

  for (const key of ['warmth', 'brightness'] as const) {
    const level = levels[key];
    level.toggle.checked = latest[`${key}On`];
    if (performance.now() >= level.heldUntil) moveLevel(level, latest[key], glide);
    else showLevel(level);
  }
  showPlan(latest);
  renderSite(latest);
}

/** Puts a level's slider at a value, gliding there when asked to. */
function moveLevel(level: Level, to: number, glide: boolean): void {
  const from = level.input.valueAsNumber;
  const began = performance.now();
  const step = (now: number) => {
    const done = glide && from !== to ? Math.min(1, (now - began) / GLIDE_MS) : 1;
    level.input.valueAsNumber = Math.round(from + (to - from) * (1 - (1 - done) ** 3));
    showLevel(level);
    if (done < 1) level.gliding = requestAnimationFrame(step);
  };
  cancelAnimationFrame(level.gliding);
  step(began);
}

function showLevel({ input, toggle, output, range }: Level): void {
  const value = input.valueAsNumber;
  input.disabled = !toggle.checked;
  input.style.setProperty('--ratio', String(share(value, range)));
  output.textContent = toggle.checked && value !== 0 ? text('percent', String(value)) : text('levelOff');
  paintSky();
}

/** Whether NightGuy is on, and when a pause or the schedule changes that next, or how far a fade of the schedule has to go. */
function powerText(latest: Settings, now: number): string {
  const schedule = latest.scheduled ? scheduleOf(latest, ZONE) : null;
  if (!latest.enabled) {
    const back = latest.resumeAt || (schedule && nextTurn(schedule, now, true)?.at);
    return back ? text('stateOffUntil', clockTime(back)) : text('stateOff');
  }
  const off = schedule && nextTurn(schedule, now, false);
  if (!schedule || !off) return text('stateOn');
  const fade = latest.scheduleFade * MINUTE_MS;
  if (latest.strength === STRENGTH_RANGE.max) return text('stateOnUntil', clockTime(off.at));
  if (off.at - now <= fade) return text('stateFalling', clockTime(off.at));
  return text('stateRising', clockTime(lastTurn(schedule, now).at + fade));
}

/** Lights the sky the way the levels leave a page: a moon when dim, a sun when bright, warmed by the filter. */
function paintSky(): void {
  const { warmth, brightness } = levelsInUse({
    warmth: levels.warmth.input.valueAsNumber,
    warmthOn: levels.warmth.toggle.checked,
    brightness: levels.brightness.input.valueAsNumber,
    brightnessOn: levels.brightness.toggle.checked,
  });
  const day = share(brightness, { min: MOON_UNTIL, max: NORMAL_BRIGHTNESS });
  const light = mix(MOONLIGHT, SUNLIGHT, share(day, { min: DAYBREAK, max: 1 }));
  sky.setProperty('--night', String(1 - share(brightness, { min: BRIGHTNESS_RANGE.min, max: MOON_UNTIL })));
  sky.setProperty('--day', String(day));
  sky.setProperty('--boost', String(share(brightness, { min: NORMAL_BRIGHTNESS, max: BRIGHTNESS_RANGE.max })));
  sky.setProperty('--orb', toCss(warmed(light, warmth)));
}

/** Where a value lies within a range, from 0 to 1. */
function share(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

function renderSite(latest: Settings): void {
  const answered = page !== undefined;
  siteRow.hidden = page !== null && ((answered && site === null) || !latest.darkMode);
  siteDark.hidden = siteState.hidden = !page || !site;
  if (!page || !site) {
    siteHost.textContent = answered ? text('pageUnreachable') : (site ?? '');
    return;
  }
  const darkened = isDarkened({ ...latest, enabled: true }, site, page.nativelyDark);
  const leftBecause = latest.sites[site] === 'off' ? 'siteLeft' : 'siteNative';
  siteHost.textContent = site;
  siteState.textContent = text(darkened ? 'siteDarkened' : leftBecause);
  siteDark.checked = darkened;
  siteDark.setAttribute('aria-label', text('siteToggle', site));
}

/** Finds the site in the current tab, then what its page reports: null where NightGuy cannot run. */
async function readPage(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  site = siteKey(tab?.url);
  if (settings) renderSite(settings);
  const request: PageRequest = { type: 'page-state' };
  const asking = tab?.id === undefined ? null : chrome.tabs.sendMessage<PageRequest, PageState>(tab.id, request, { frameId: 0 });
  page = (await asking?.catch(() => null)) ?? null;
  if (settings) renderSite(settings);
}

function warmthGradient(): string {
  const stops = Array.from({ length: GRADIENT_STOPS }, (_, index) =>
    toCss(warmed(MOONLIGHT, (100 * index) / (GRADIENT_STOPS - 1))),
  );
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

/** A colour part of the way from one to another. */
function mix(from: Rgb, to: Rgb, share: number): Rgb {
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
}

/** A light as a page filtered at a warmth shows it. */
function warmed([red, green, blue]: Rgb, warmth: number): Rgb {
  const tint = warmTint(warmth);
  return [Math.round(red * tint[0]), Math.round(green * tint[1]), Math.round(blue * tint[2])];
}
