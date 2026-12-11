import type { Engine, ResourceFetcher } from '../shared/engine';
import type { DarkDemand } from '../shared/site';
import { isNativelyDark } from './native-dark';
import { createRation } from './ration';
import { stylesSettled } from './styles-settled';

export interface DarkMode {
  /** Tells dark mode what to do on this page from now on. */
  demand(next: DarkDemand): void;
  /** Whether the page is dark on its own, whatever dark mode is doing to it. */
  nativelyDark(): boolean;
  /** Undoes everything and stops watching the page. */
  retire(): void;
}

type Mark = 'dark' | 'native' | 'off';

const MARK = 'data-nightguy';
const RETHINK_MS = 300;
const RETHINKS_AT_ONCE = 5;
const RETHINK_REGAINED_MS = 5000;

/** Dark mode for one frame: darkens the page unless it is dark already, and keeps that decision current. */
export function createDarkMode(loadEngine: () => Promise<Engine | null>, fetchResource: ResourceFetcher): DarkMode {
  let demand: DarkDemand | null = null;
  let mark: Mark | null = null;
  let applied: Engine | null = null;
  let nativelyDark: boolean | null = null;
  let attempt = 0;
  let rethinking: ReturnType<typeof setTimeout> | undefined;
  const restBeforeReading = createRation(RETHINKS_AT_ONCE, RETHINK_REGAINED_MS);
  const listening = new AbortController();
  const page = new MutationObserver(onPageChanged);

  function setMark(next: Mark): void {
    mark = next;
    keepMark();
  }

  function keepMark(): void {
    const root = document.documentElement;
    if (mark && root && root.getAttribute(MARK) !== mark) root.setAttribute(MARK, mark);
  }

  function darken(engine: Engine): void {
    if (applied !== engine) engine.enable(fetchResource);
    applied = engine;
    setMark('dark');
  }

  function lighten(next: 'native' | 'off'): void {
    applied?.disable();
    applied = null;
    setMark(next);
  }

  function readNativelyDark(): boolean {
    const read = () => withoutPrepaint(isNativelyDark);
    return withoutTransitions(() => (applied ? applied.withOriginalStyles(read) : read()));
  }

  async function settle(): Promise<void> {
    const mine = ++attempt;
    if (demand === 'off') {
      nativelyDark = null;
      return lighten('off');
    }
    if (demand === 'auto') {
      await stylesSettled();
      if (mine !== attempt) return;
      nativelyDark = readNativelyDark();
      if (nativelyDark) return lighten('native');
    } else {
      nativelyDark = null;
    }
    const engine = await loadEngine();
    if (mine !== attempt) return;
    if (engine) darken(engine);
    else lighten('off');
  }

  function rethink(): void {
    if (rethinking !== undefined) return;
    rethinking = setTimeout(
      () => {
        rethinking = undefined;
        if (demand === 'auto' && nativelyDark !== null) void settle();
      },
      RETHINK_MS + (applied ? restBeforeReading() : 0),
    );
  }

  function observePage(): void {
    page.disconnect();
    page.observe(document, { childList: true });
    if (document.documentElement) page.observe(document.documentElement, { attributes: true, childList: true });
    if (document.body) page.observe(document.body, { attributes: true });
  }

  function onPageChanged(records: MutationRecord[]): void {
    if (records.some((record) => record.type === 'childList')) observePage();
    keepMark();
    if (records.some(isPageRestyled)) rethink();
  }

  observePage();
  document.addEventListener('DOMContentLoaded', rethink, { signal: listening.signal });
  addEventListener('load', rethink, { signal: listening.signal });
  globalThis.navigation?.addEventListener('navigatesuccess', rethink, { signal: listening.signal });

  return {
    demand(next) {
      if (next === demand) return;
      demand = next;
      void settle();
    },

    nativelyDark: () => nativelyDark ?? readNativelyDark(),

    retire() {
      attempt++;
      clearTimeout(rethinking);
      listening.abort();
      page.disconnect();
      lighten('off');
    },
  };
}

function isPageRestyled(record: MutationRecord): boolean {
  if (record.type === 'childList') return record.target === document;
  const name = record.attributeName ?? '';
  return name !== MARK && !name.startsWith('data-darkreader');
}

let still: CSSStyleSheet | undefined;

/** Runs a reader with transitions switched off, so it sees where colours are heading instead of where they were. */
function withoutTransitions<T>(read: () => T): T {
  if (!still) {
    still = new CSSStyleSheet();
    still.replaceSync('*, *::before, *::after { transition: none !important; }');
  }
  document.adoptedStyleSheets.push(still);
  try {
    return read();
  } finally {
    applyPendingStyles();
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== still);
  }
}

/** Makes the browser work out the styles of the page as it stands now. */
function applyPendingStyles(): void {
  void getComputedStyle(document.documentElement).color;
}

/** Runs a reader with the pre-paint cover lifted, so it sees the page's own colours. */
function withoutPrepaint<T>(read: () => T): T {
  const root = document.documentElement;
  if (root.hasAttribute(MARK)) return read();
  root.setAttribute(MARK, 'reading');
  try {
    return read();
  } finally {
    root.removeAttribute(MARK);
  }
}
