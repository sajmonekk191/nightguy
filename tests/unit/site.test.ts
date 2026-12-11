import { describe, expect, it } from 'vitest';
import { DEFAULTS, type Settings } from '../../src/shared/settings';
import { darkDemand, isDarkened, siteKey, untouchedSitePatterns, withSiteChoice } from '../../src/shared/site';

const settings = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULTS, ...patch });

describe('siteKey', () => {
  it('is the host without a leading www', () => {
    expect(siteKey('https://www.example.com/a?b#c')).toBe('example.com');
    expect(siteKey('http://docs.example.com:8080/')).toBe('docs.example.com');
  });

  it('is null for pages that are not websites', () => {
    expect(siteKey('chrome://extensions')).toBeNull();
    expect(siteKey('file:///Users/me/page.html')).toBeNull();
    expect(siteKey('not an address')).toBeNull();
    expect(siteKey(undefined)).toBeNull();
    expect(siteKey('null')).toBeNull();
  });
});

describe('darkDemand', () => {
  it('follows the page when the site has no choice', () => {
    expect(darkDemand(settings(), 'example.com')).toBe('auto');
    expect(darkDemand(settings(), null)).toBe('auto');
  });

  it('obeys the choice made for the site', () => {
    expect(darkDemand(settings({ sites: { 'example.com': 'on' } }), 'example.com')).toBe('forced');
    expect(darkDemand(settings({ sites: { 'example.com': 'off' } }), 'example.com')).toBe('off');
  });

  it('is off whenever NightGuy or dark mode is off', () => {
    const sites = { 'example.com': 'on' } as const;
    expect(darkDemand(settings({ enabled: false, sites }), 'example.com')).toBe('off');
    expect(darkDemand(settings({ darkMode: false, sites }), 'example.com')).toBe('off');
  });
});

describe('isDarkened', () => {
  it('darkens light sites and leaves dark ones alone by default', () => {
    expect(isDarkened(settings(), 'example.com', false)).toBe(true);
    expect(isDarkened(settings(), 'example.com', true)).toBe(false);
  });

  it('lets the choice for a site win over how the site looks', () => {
    expect(isDarkened(settings({ sites: { 'example.com': 'on' } }), 'example.com', true)).toBe(true);
    expect(isDarkened(settings({ sites: { 'example.com': 'off' } }), 'example.com', false)).toBe(false);
  });
});

describe('withSiteChoice', () => {
  it('records a choice that differs from what would happen anyway', () => {
    expect(withSiteChoice({}, 'example.com', false, false)).toEqual({ 'example.com': 'off' });
    expect(withSiteChoice({}, 'example.com', true, true)).toEqual({ 'example.com': 'on' });
  });

  it('forgets the site when the choice matches what would happen anyway', () => {
    expect(withSiteChoice({ 'example.com': 'off' }, 'example.com', true, false)).toEqual({});
    expect(withSiteChoice({ 'example.com': 'on' }, 'example.com', false, true)).toEqual({});
  });

  it('always records the choice when the site\'s own look is unknown', () => {
    expect(withSiteChoice({}, 'example.com', true, null)).toEqual({ 'example.com': 'on' });
  });

  it('leaves other sites and the original map untouched', () => {
    const before = { 'other.com': 'off' } as const;
    expect(withSiteChoice(before, 'example.com', false, false)).toEqual({ 'other.com': 'off', 'example.com': 'off' });
    expect(before).toEqual({ 'other.com': 'off' });
  });
});

describe('untouchedSitePatterns', () => {
  it('covers each switched-off site with and without www', () => {
    expect(untouchedSitePatterns({ 'example.com': 'off', 'forced.com': 'on' })).toEqual([
      '*://example.com/*',
      '*://www.example.com/*',
    ]);
  });

  it('adds no www form to a bare address, which would not be a valid host', () => {
    expect(untouchedSitePatterns({ '192.168.1.1': 'off' })).toEqual(['*://192.168.1.1/*']);
  });

  it('skips hosts that would not make a valid pattern', () => {
    expect(untouchedSitePatterns({ '[::1]': 'off', 'bad host': 'off', '*.evil.com': 'off' })).toEqual([]);
  });
});
