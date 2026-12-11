import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fixFor, matchesSite, parseFixes } from '../../src/shared/site-fixes';

const LIST = `*

INVERT
.logo

CSS
::placeholder {
    opacity: 0.5 !important;
}

================================

example.com
*.example.org

INVERT
#map
.icon

CSS
.card {
    background: \${white} !important;
}

IGNORE INLINE STYLE
.picker *

IGNORE IMAGE ANALYSIS
.hero

IGNORE CSS URL
chat-widget

================================

example.com/docs

CSS
.docs { color: red; }

================================

a note without any section
`;

describe('parseFixes', () => {
  it('reads every entry with its sites and only the sections it has', () => {
    expect(parseFixes(LIST)).toEqual([
      { sites: ['*'], fix: { invert: ['.logo'], css: '::placeholder {\n    opacity: 0.5 !important;\n}' } },
      {
        sites: ['example.com', '*.example.org'],
        fix: {
          invert: ['#map', '.icon'],
          css: '.card {\n    background: ${white} !important;\n}',
          ignoreInlineStyle: ['.picker *'],
          ignoreImageAnalysis: ['.hero'],
          ignoreCSSUrl: ['chat-widget'],
        },
      },
      { sites: ['example.com/docs'], fix: { css: '.docs { color: red; }' } },
    ]);
  });

  it('copes with Windows line endings', () => {
    expect(parseFixes('a.com\r\n\r\nINVERT\r\n.x\r\n')).toEqual([{ sites: ['a.com'], fix: { invert: ['.x'] } }]);
  });
});

describe('matchesSite', () => {
  it.each([
    ['https://example.com/', 'example.com', true],
    ['https://www.example.com/a/b?c#d', 'example.com', true],
    ['http://example.com:8080/', 'example.com', true],
    ['https://docs.example.com/', 'example.com', false],
    ['https://example.org/', 'example.com', false],
    ['https://notexample.com/', 'example.com', false],
    ['https://docs.example.com/', '*.example.com', true],
    ['https://a.b.example.com/', '*.example.com', true],
    ['https://example.com/', '*.example.com', false],
    ['https://www.google.cz/', 'google.*', true],
    ['https://mail.google.com/', 'google.*', false],
    ['https://www.google.co.uk/', 'google.*.*', true],
    ['https://www.google.com/maps/place/x', 'google.*/maps', true],
    ['https://www.google.com/search', 'google.*/maps', false],
    ['https://www.google.com/', 'google.*/maps', false],
    ['https://example.com/en/plans', 'example.com/*/plans', true],
    ['https://example.com/plans', 'example.com/*/plans', false],
    ['https://example.com/docs/', 'example.com/docs/', true],
    ['https://www.example.com/', '^example.com', false],
    ['https://example.com/', '^example.com', true],
    ['https://example.com/docs', 'example.com/docs$', true],
    ['https://example.com/docs/more', 'example.com/docs$', false],
    ['http://localhost:8080/', 'localhost:8080', true],
    ['http://localhost:3000/', 'localhost:8080', false],
    ['https://example.com/', 'https://example.com', true],
    ['http://example.com/', 'https://example.com', false],
    ['https://example.com/item/42', '/example\\.com\\/item\\/\\d+$/', true],
    ['https://example.com/item/x', '/example\\.com\\/item\\/\\d+$/', false],
    ['https://example.com/', '/(/', false],
    ['about:blank', 'example.com', false],
    ['not an address', '*', false],
    ['https://example.com/', '', false],
  ])('%s against %s is %s', (address, pattern, expected) => {
    expect(matchesSite(address, pattern)).toBe(expected);
  });
});

describe('fixFor', () => {
  const list = parseFixes(LIST);

  it('is the fix for every site alone where no entry names the site', () => {
    expect(fixFor('https://elsewhere.net/', list)).toEqual({
      invert: ['.logo'],
      css: '::placeholder {\n    opacity: 0.5 !important;\n}',
      ignoreInlineStyle: [],
      ignoreImageAnalysis: [],
      ignoreCSSUrl: [],
    });
    expect(fixFor('about:blank', list)?.invert).toEqual(['.logo']);
  });

  it('adds the entry of the site to the fix for every site', () => {
    expect(fixFor('https://www.example.com/shop', list)).toEqual({
      invert: ['.logo', '#map', '.icon'],
      css: '::placeholder {\n    opacity: 0.5 !important;\n}\n.card {\n    background: ${white} !important;\n}',
      ignoreInlineStyle: ['.picker *'],
      ignoreImageAnalysis: ['.hero'],
      ignoreCSSUrl: ['chat-widget'],
    });
  });

  it('picks the one entry that names the place most precisely', () => {
    const fix = fixFor('https://example.com/docs/intro', list);
    expect(fix?.css).toBe('::placeholder {\n    opacity: 0.5 !important;\n}\n.docs { color: red; }');
    expect(fix?.invert).toEqual(['.logo']);
  });

  it('is null when the list knows nothing that applies', () => {
    expect(fixFor('https://example.com/', [])).toBeNull();
    expect(fixFor('about:blank', parseFixes('a.com\n\nINVERT\n.x\n'))).toBeNull();
  });
});

describe('the list that ships with NightGuy', () => {
  const list = parseFixes(readFileSync('vendor/darkreader/dynamic-theme-fixes.config', 'utf8'));

  it('holds a fix for every site and thousands for single sites', () => {
    expect(list[0]?.sites).toEqual(['*']);
    expect(list.length).toBeGreaterThan(2500);
    expect(list.every(({ sites }) => sites.length > 0)).toBe(true);
  });

  it('knows what a well-known site needs, on top of what every site needs', () => {
    const general = fixFor('https://elsewhere.invalid/', list);
    const fix = fixFor('https://news.ycombinator.com/item?id=1', list);
    expect(general?.invert).toContain('img.Wirisformula');
    expect(fix?.invert).toContain('.votearrow');
    expect(fix?.css).toContain('#hnmain');
    expect(fix?.css.startsWith(general?.css ?? 'none')).toBe(true);
  });
});
