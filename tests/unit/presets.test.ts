import { describe, expect, it } from 'vitest';
import { withPreset } from '../../src/shared/presets';
import { DEFAULTS } from '../../src/shared/settings';

describe('withPreset', () => {
  it('brings in the look of the preset entered and remembers the one left', () => {
    const tuned = { ...DEFAULTS, warmth: 55, brightness: 70 };
    const patch = withPreset(tuned, 'reading');

    expect(patch).toMatchObject({ preset: 'reading', ...DEFAULTS.presets.reading });
    expect(patch.presets?.evening).toEqual({ warmth: 55, warmthOn: true, brightness: 70, brightnessOn: true, darkMode: true });
    expect(patch.presets?.film).toEqual(DEFAULTS.presets.film);
  });

  it('comes back to a preset the way it was left', () => {
    const tuned = { ...DEFAULTS, warmth: 55, darkMode: false };
    const away = { ...tuned, ...withPreset(tuned, 'film') };
    const back = { ...away, ...withPreset(away, 'evening') };

    expect(away).toMatchObject({ preset: 'film', ...DEFAULTS.presets.film });
    expect(back).toMatchObject({ preset: 'evening', warmth: 55, darkMode: false });
  });

  it('changes nothing when the preset is the one already on', () => {
    expect(withPreset(DEFAULTS, 'evening')).toEqual({});
  });
});
