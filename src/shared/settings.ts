export type SiteChoice = 'on' | 'off';

export const PRESET_NAMES = ['evening', 'reading', 'film'] as const;
export type PresetName = (typeof PRESET_NAMES)[number];

/** The levels and dark mode a preset keeps. */
export interface Look {
  warmth: number;
  warmthOn: boolean;
  brightness: number;
  brightnessOn: boolean;
  darkMode: boolean;
}

export interface Settings extends Look {
  enabled: boolean;
  sites: Record<string, SiteChoice>;
  preset: PresetName;
  presets: Record<PresetName, Look>;
  scheduled: boolean;
  scheduleStart: number;
  scheduleEnd: number;
  scheduleSun: boolean;
  scheduleFade: number;
  strength: number;
  resumeAt: number;
  resumeAfter: number;
}

export const WARMTH_RANGE = { min: 0, max: 100 } as const;
export const BRIGHTNESS_RANGE = { min: 20, max: 200 } as const;
export const NORMAL_BRIGHTNESS = 100;
export const MINUTE_OF_DAY_RANGE = { min: 0, max: 1439 } as const;
export const FADE_RANGE = { min: 0, max: 120 } as const;
export const STRENGTH_RANGE = { min: 0, max: 100 } as const;

const EVENING: Look = { warmth: 40, warmthOn: true, brightness: 85, brightnessOn: true, darkMode: true };

export const DEFAULTS: Settings = {
  ...EVENING,
  enabled: true,
  sites: {},
  preset: 'evening',
  presets: {
    evening: EVENING,
    reading: { warmth: 60, warmthOn: true, brightness: 95, brightnessOn: true, darkMode: false },
    film: { warmth: 20, warmthOn: true, brightness: 100, brightnessOn: true, darkMode: true },
  },
  scheduled: false,
  scheduleStart: 20 * 60,
  scheduleEnd: 7 * 60,
  scheduleSun: false,
  scheduleFade: 30,
  strength: STRENGTH_RANGE.max,
  resumeAt: 0,
  resumeAfter: 0,
};

const KEYS = Object.keys(DEFAULTS) as (keyof Settings)[];

type Stored = Record<string, unknown>;
type Changes = Record<string, chrome.storage.StorageChange>;

/** Settings built from whatever storage holds, falling back to defaults for anything missing or invalid. */
export function normalizeSettings(stored: Stored): Settings {
  return {
    ...asLook(stored, DEFAULTS),
    enabled: asBoolean(stored.enabled, DEFAULTS.enabled),
    sites: asSites(stored.sites),
    preset: PRESET_NAMES.find((name) => name === stored.preset) ?? DEFAULTS.preset,
    presets: asPresets(stored.presets),
    scheduled: asBoolean(stored.scheduled, DEFAULTS.scheduled),
    scheduleStart: asLevel(stored.scheduleStart, MINUTE_OF_DAY_RANGE, DEFAULTS.scheduleStart),
    scheduleEnd: asLevel(stored.scheduleEnd, MINUTE_OF_DAY_RANGE, DEFAULTS.scheduleEnd),
    scheduleSun: asBoolean(stored.scheduleSun, DEFAULTS.scheduleSun),
    scheduleFade: asLevel(stored.scheduleFade, FADE_RANGE, DEFAULTS.scheduleFade),
    strength: asLevel(stored.strength, STRENGTH_RANGE, DEFAULTS.strength),
    resumeAt: asLevel(stored.resumeAt, { min: 0, max: Number.MAX_SAFE_INTEGER }, DEFAULTS.resumeAt),
    resumeAfter: asLevel(stored.resumeAfter, MINUTE_OF_DAY_RANGE, DEFAULTS.resumeAfter),
  };
}

/** The warmth and brightness pages get: a level that is switched off leaves the page alone, and both only go as far as the schedule's strength lets them. */
export function levelsInUse(
  settings: Pick<Settings, 'warmth' | 'warmthOn' | 'brightness' | 'brightnessOn'> & { strength?: number },
): { warmth: number; brightness: number } {
  const share = (settings.strength ?? STRENGTH_RANGE.max) / STRENGTH_RANGE.max;
  const warmth = settings.warmthOn ? settings.warmth : WARMTH_RANGE.min;
  const brightness = settings.brightnessOn ? settings.brightness : NORMAL_BRIGHTNESS;
  return {
    warmth: Math.round(warmth * share),
    brightness: Math.round(NORMAL_BRIGHTNESS + (brightness - NORMAL_BRIGHTNESS) * share),
  };
}

/** The settings currently in storage. */
export async function loadSettings(): Promise<Settings> {
  return normalizeSettings(await chrome.storage.local.get(KEYS));
}

/** Writes the given settings to storage, leaving the others untouched. */
export function saveSettings(patch: Partial<Settings>): Promise<void> {
  return chrome.storage.local.set(patch);
}

/** Reports the settings now and after every change; resolves to a function that stops the reports. */
export async function followSettings(report: (settings: Settings) => void): Promise<() => void> {
  let stored: Stored | undefined;
  const early: Changes[] = [];
  const onChanged = (changes: Changes, area: string) => {
    if (area !== 'local' || !KEYS.some((key) => key in changes)) return;
    if (!stored) return void early.push(changes);
    stored = merged(stored, changes);
    report(normalizeSettings(stored));
  };
  chrome.storage.onChanged.addListener(onChanged);
  const initial: Stored = await chrome.storage.local.get(KEYS);
  const current = early.reduce(merged, initial);
  stored = current;
  report(normalizeSettings(current));
  return () => chrome.storage.onChanged.removeListener(onChanged);
}

function merged(stored: Stored, changes: Changes): Stored {
  const changed = KEYS.filter((key) => key in changes).map((key) => [key, changes[key]?.newValue]);
  return { ...stored, ...Object.fromEntries(changed) };
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asLevel(value: unknown, range: { min: number; max: number }, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(range.max, Math.max(range.min, Math.round(value)));
}

function asLook(value: unknown, fallback: Look): Look {
  const stored: Stored = value && typeof value === 'object' ? (value as Stored) : {};
  return {
    warmth: asLevel(stored.warmth, WARMTH_RANGE, fallback.warmth),
    warmthOn: asBoolean(stored.warmthOn, fallback.warmthOn),
    brightness: asLevel(stored.brightness, BRIGHTNESS_RANGE, fallback.brightness),
    brightnessOn: asBoolean(stored.brightnessOn, fallback.brightnessOn),
    darkMode: asBoolean(stored.darkMode, fallback.darkMode),
  };
}

function asPresets(value: unknown): Record<PresetName, Look> {
  const stored: Stored = value && typeof value === 'object' ? (value as Stored) : {};
  const looks = PRESET_NAMES.map((name) => [name, asLook(stored[name], DEFAULTS.presets[name])]);
  return Object.fromEntries(looks) as Record<PresetName, Look>;
}

function asSites(value: unknown): Record<string, SiteChoice> {
  if (!value || typeof value !== 'object') return {};
  const valid = Object.entries(value).filter(([, choice]) => choice === 'on' || choice === 'off');
  return Object.fromEntries(valid) as Record<string, SiteChoice>;
}
