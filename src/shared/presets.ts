import type { Look, PresetName, Settings } from './settings';

/** What switching to a preset changes in the settings: the one left keeps its look, the one entered brings back its own. */
export function withPreset(settings: Settings, name: PresetName): Partial<Settings> {
  if (name === settings.preset) return {};
  const { warmth, warmthOn, brightness, brightnessOn, darkMode } = settings;
  const left: Look = { warmth, warmthOn, brightness, brightnessOn, darkMode };
  return { preset: name, presets: { ...settings.presets, [settings.preset]: left }, ...settings.presets[name] };
}
