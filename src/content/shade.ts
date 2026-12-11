import { toCss, type Rgb } from '../shared/tint';

export interface Shade {
  /** Multiplies the whole page by a colour and brightens it along a tone curve; null lifts that part. */
  show(dim: Rgb | null, brighten: readonly number[] | null): void;
}

interface Surface<Look> {
  readonly element: HTMLElement;
  /** Shows a look, or with null fades towards leaving the page as it is. */
  paint(look: Look | null): void;
}

interface Layer<Look> {
  readonly create: () => Surface<Look>;
  surface: Surface<Look> | null;
  lit: boolean;
  removal?: ReturnType<typeof setTimeout>;
}

const TAG = 'nightguy-shade';
const CURVE = 'nightguy-curve';
const SVG = 'http://www.w3.org/2000/svg';
const WHITE: Rgb = [255, 255, 255];
const FADE_MS = 160;
const RAISES_PER_SECOND = 30;

const STYLE = [
  'all: initial',
  'position: fixed',
  'inset: 0',
  'width: auto',
  'height: auto',
  'margin: 0',
  'border: 0',
  'padding: 0',
  'display: block',
  'pointer-events: none',
  'z-index: 2147483647',
  `transition: background-color ${FADE_MS}ms linear`,
];

/** A shade over the page that stays above everything the page puts on screen. */
export function createShade(): Shade {
  const brightening: Layer<readonly number[]> = { create: createLens, surface: null, lit: false };
  const dimming: Layer<Rgb> = { create: createGel, surface: null, lit: false };
  let stopGuarding: (() => void) | null = null;

  const litElements = () =>
    [brightening, dimming].flatMap((layer) => (layer.lit && layer.surface ? [layer.surface.element] : []));

  return {
    show(dim, brighten) {
      const grew = [light(brightening, brighten), light(dimming, dim)].includes(true);
      const lit = litElements();
      if (!lit.length) {
        stopGuarding?.();
        stopGuarding = null;
        return;
      }
      if (grew) raise(lit);
      stopGuarding ??= guard(litElements);
    },
  };
}

/** Gives a layer its look, or fades it out and removes it; true when it has to be put on top again. */
function light<Look>(layer: Layer<Look>, look: Look | null): boolean {
  const wasLit = layer.lit;
  clearTimeout(layer.removal);
  layer.lit = look !== null;
  if (look === null) {
    if (!layer.surface) return false;
    layer.surface.paint(null);
    layer.removal = setTimeout(() => unmount(layer), FADE_MS);
    return false;
  }
  layer.surface ??= layer.create();
  layer.surface.paint(look);
  return !wasLit;
}

function unmount<Look>(layer: Layer<Look>): void {
  layer.surface?.element.remove();
  layer.surface = null;
}

/** A sheet of coloured glass: the page shows through multiplied by its colour. */
function createGel(): Surface<Rgb> {
  const element = createElement('mix-blend-mode: multiply');
  return {
    element,
    paint: (color) => element.style.setProperty('background-color', toCss(color ?? WHITE), 'important'),
  };
}

/** A pane that redraws the page behind it along a tone curve, kept in a shadow root out of the page's reach. */
function createLens(): Surface<readonly number[]> {
  const element = createElement();
  const drawing = createSvg('svg', { width: '0', height: '0' });
  const filter = createSvg('filter', { id: CURVE, 'color-interpolation-filters': 'sRGB', x: '0', y: '0', width: '1', height: '1' });
  const transfer = createSvg('feComponentTransfer');
  const channels = ['feFuncR', 'feFuncG', 'feFuncB'].map((name) => createSvg(name, { type: 'table' }));
  const pane = document.createElement('div');
  pane.style.cssText = `position: fixed; inset: 0; backdrop-filter: url(#${CURVE}); transition: opacity ${FADE_MS}ms linear`;
  transfer.append(...channels);
  filter.append(transfer);
  drawing.append(filter);
  element.attachShadow({ mode: 'closed' }).append(drawing, pane);
  return {
    element,
    paint(curve) {
      pane.style.opacity = curve ? '1' : '0';
      const levels = curve?.map((level) => level.toFixed(4)).join(' ');
      if (levels) for (const channel of channels) channel.setAttribute('tableValues', levels);
    },
  };
}

function createSvg(name: string, attributes: Record<string, string> = {}): SVGElement {
  const element = document.createElementNS(SVG, name);
  for (const [attribute, value] of Object.entries(attributes)) element.setAttribute(attribute, value);
  return element;
}

function createElement(...extraStyle: string[]): HTMLElement {
  const shade = document.createElement(TAG);
  shade.setAttribute('popover', 'manual');
  shade.setAttribute('aria-hidden', 'true');
  shade.style.cssText = [...STYLE, ...extraStyle].map((declaration) => `${declaration} !important`).join('; ');
  return shade;
}

/** Puts the shades above everything else on the page, dialogs and fullscreen video included, in the given order. */
function raise(shades: HTMLElement[]): void {
  for (const shade of shades) {
    if (!shade.isConnected) document.documentElement.append(shade);
    try {
      if (shade.matches(':popover-open')) shade.hidePopover();
      shade.showPopover();
    } catch {
      shade.removeAttribute('popover');
    }
  }
}

/** Keeps the shades in the page and on top for as long as they are lit; returns a function that stops. */
function guard(shades: () => HTMLElement[]): () => void {
  const stop = new AbortController();
  const listen = { capture: true, signal: stop.signal };
  let secondStarted = 0;
  let raisesThisSecond = 0;
  let waiting: ReturnType<typeof setTimeout> | undefined;

  const raiseAfter = (ms: number) => {
    waiting ??= setTimeout(() => {
      waiting = undefined;
      raiseWithinBudget();
    }, ms);
  };
  const raiseWithinBudget = () => {
    const now = performance.now();
    if (now - secondStarted > 1000) [secondStarted, raisesThisSecond] = [now, 0];
    if (++raisesThisSecond <= RAISES_PER_SECOND) raise(shades());
    else raiseAfter(1000);
  };
  const raiseOnceThePageHasReacted = () => raiseAfter(0);
  const raiseAboveOpened = (event: Event) => {
    const opened = !shades().includes(event.target as HTMLElement) && (event as ToggleEvent).newState === 'open';
    if (opened && !(event.target instanceof HTMLDetailsElement)) raiseWithinBudget();
  };
  const setPrinting = (printing: boolean) => () => {
    for (const shade of shades()) shade.style.setProperty('display', printing ? 'none' : 'block', 'important');
  };

  document.addEventListener('fullscreenchange', raiseWithinBudget, listen);
  document.addEventListener('toggle', raiseAboveOpened, listen);
  window.addEventListener('click', raiseOnceThePageHasReacted, listen);
  window.addEventListener('focusin', raiseOnceThePageHasReacted, listen);
  window.addEventListener('beforeprint', setPrinting(true), listen);
  window.addEventListener('afterprint', setPrinting(false), listen);

  const dialogs = new MutationObserver((records) => {
    if (records.some((record) => record.target instanceof HTMLDialogElement)) raiseWithinBudget();
  });
  dialogs.observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] });

  const presence = new MutationObserver(() => {
    if (shades().every((shade) => shade.isConnected)) return;
    raiseWithinBudget();
    presence.observe(document.documentElement, { childList: true });
  });
  presence.observe(document, { childList: true });
  presence.observe(document.documentElement, { childList: true });

  return () => {
    stop.abort();
    clearTimeout(waiting);
    dialogs.disconnect();
    presence.disconnect();
  };
}
