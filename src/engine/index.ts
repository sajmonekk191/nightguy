import { disable, enable, setFetchMethod } from 'darkreader';
import { PAGE_BACKGROUND, PAGE_TEXT, type Engine } from '../shared/engine';

const THEME = {
  darkSchemeBackgroundColor: PAGE_BACKGROUND,
  darkSchemeTextColor: PAGE_TEXT,
};

globalThis.__nightguyEngineFor = (fix): Engine => ({
  enable(fetchResource) {
    setFetchMethod(fetchResource);
    enable(THEME, fix ?? undefined);
  },

  disable,

  withOriginalStyles(read) {
    const active = [...document.querySelectorAll<HTMLStyleElement>('style.darkreader')]
      .map((style) => style.sheet)
      .filter((sheet): sheet is CSSStyleSheet => sheet !== null && !sheet.disabled);
    for (const sheet of active) sheet.disabled = true;
    try {
      return read();
    } finally {
      for (const sheet of active) sheet.disabled = false;
    }
  },
});
