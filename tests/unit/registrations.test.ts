import { describe, expect, it } from 'vitest';
import { scriptsFor } from '../../src/background/registrations';
import { hintFile, hintSource, type Hint } from '../../src/shared/hint';
import { DEFAULTS } from '../../src/shared/settings';

const ids = (patch: Partial<typeof DEFAULTS>) => scriptsFor({ ...DEFAULTS, ...patch }).map((script) => script.id);

describe('scriptsFor', () => {
  it('covers the page and hints the shade levels by default', () => {
    expect(ids({})).toEqual(['nightguy-prepaint', 'nightguy-hint']);
  });

  it('asks for nothing while NightGuy is off', () => {
    expect(ids({ enabled: false })).toEqual([]);
  });

  it('drops the dark cover with dark mode and the hint when there is nothing to shade', () => {
    expect(ids({ darkMode: false })).toEqual(['nightguy-hint']);
    expect(ids({ warmth: 0, brightness: 100 })).toEqual(['nightguy-prepaint']);
    expect(ids({ darkMode: false, warmth: 0, brightness: 100 })).toEqual([]);
  });

  it('hints a brightness above normal even without warmth', () => {
    expect(ids({ darkMode: false, warmth: 0, brightness: 150 })).toEqual(['nightguy-hint']);
  });

  it('hints a level that is switched off as leaving the page alone', () => {
    expect(ids({ darkMode: false, warmthOn: false, brightness: 100 })).toEqual([]);
    expect(ids({ darkMode: false, warmth: 0, brightnessOn: false })).toEqual([]);
    const [hint] = scriptsFor({ ...DEFAULTS, darkMode: false, warmth: 30, brightness: 70, brightnessOn: false });
    expect(hint).toMatchObject({ js: ['hints/warmth-30.js', 'hints/brightness-100.js'] });
  });

  it('hints the exact levels, to the top frame only', () => {
    const [hint] = scriptsFor({ ...DEFAULTS, darkMode: false, warmth: 30, brightness: 70 });
    expect(hint).toMatchObject({ js: ['hints/warmth-30.js', 'hints/brightness-70.js'], allFrames: false, runAt: 'document_start' });
  });

  it('keeps the dark cover off sites the user switched off', () => {
    const [prepaint] = scriptsFor({ ...DEFAULTS, sites: { 'example.com': 'off', 'forced.org': 'on' } });
    expect(prepaint).toMatchObject({ css: ['prepaint.css'], excludeMatches: ['*://example.com/*', '*://www.example.com/*'], allFrames: true });
  });
});

describe('scriptsFor with a schedule that fades', () => {
  it('hints every site, whatever an older version was told to leave unshaded', () => {
    const [hint] = scriptsFor({ ...DEFAULTS, darkMode: false, unshadedSites: ['example.com'] } as typeof DEFAULTS);
    expect(hint?.excludeMatches).toBeUndefined();
  });

  it('hints only the share of the levels the schedule has eased in', () => {
    const [hint] = scriptsFor({ ...DEFAULTS, darkMode: false, strength: 50 });
    expect(hint).toMatchObject({ js: ['hints/warmth-20.js', 'hints/brightness-93.js'] });
    expect(ids({ darkMode: false, strength: 0 })).toEqual([]);
  });
});

describe('hint scripts', () => {
  it('leave both levels for the content script, whichever runs first', () => {
    const page: { __nightguyHint?: Hint; __nightguyOnHint?: () => void } = {};
    const seen: Hint[] = [];
    page.__nightguyOnHint = () => seen.push({ ...page.__nightguyHint });
    const run = (source: string) => new Function('globalThis', source)(page);

    run(hintSource('warmth', 30));
    run(hintSource('brightness', 70));

    expect(hintFile('warmth', 30)).toBe('hints/warmth-30.js');
    expect(page.__nightguyHint).toEqual({ warmth: 30, brightness: 70 });
    expect(seen).toEqual([{ warmth: 30 }, { warmth: 30, brightness: 70 }]);
  });
});
