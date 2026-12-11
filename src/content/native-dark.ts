import { luma, over, parseRgb, type Rgba } from '../shared/color';

/** The colours a page paints: behind everything, for its text, and at sampled spots of the viewport. */
export interface PageColors {
  backdrop: Rgba;
  text: Rgba;
  surfaces: Rgba[];
}

const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: Rgba = { r: 0, g: 0, b: 0, a: 1 };
const DARK_CANVAS: Rgba = { r: 18, g: 18, b: 18, a: 1 };
const CLEAR: Rgba = { r: 0, g: 0, b: 0, a: 0 };

const DARK_BELOW = 0.4;
const LIGHT_TEXT_ABOVE = 0.6;
const DARK_SHARE_NEEDED = 0.8;
const FEWEST_SURFACES = 4;
const OPAQUE_FROM = 0.95;
const COLUMNS = 9;
const ROWS = 4;
const PICTURES = 'img, picture, video, canvas, svg, iframe, object, embed';

/** True when a page with these colours already looks dark. */
export function looksDark({ backdrop, text, surfaces }: PageColors): boolean {
  const backdropIsDark = luma(backdrop) < DARK_BELOW;
  if (surfaces.length < FEWEST_SURFACES) return backdropIsDark;
  const darkShare = surfaces.filter((surface) => luma(surface) < DARK_BELOW).length / surfaces.length;
  if (backdropIsDark) return darkShare >= DARK_SHARE_NEEDED;
  return darkShare === 1 && luma(text) > LIGHT_TEXT_ABOVE;
}

/** True when the page in this frame already paints itself dark. */
export function isNativelyDark(): boolean {
  return looksDark(readPageColors());
}

function readPageColors(): PageColors {
  const root = document.documentElement;
  const canvas = usesDarkScheme(root) ? DARK_CANVAS : WHITE;
  const rootBackdrop = over(backgroundOf(root), canvas);
  const backdrop = document.body ? over(backgroundOf(document.body), rootBackdrop) : rootBackdrop;
  const text = readColor(getComputedStyle(document.body ?? root).color) ?? BLACK;
  const surfaces = samplePoints()
    .map(([x, y]) => surfaceAt(x, y, backdrop))
    .filter((surface) => surface !== null);
  return { backdrop, text, surfaces };
}

function usesDarkScheme(root: Element): boolean {
  const declared = getComputedStyle(root).colorScheme;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')?.content ?? '';
  const schemes = (declared === 'normal' ? meta : declared).split(/[\s,]+/);
  if (!schemes.includes('dark')) return false;
  return !schemes.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches;
}

function samplePoints(): [number, number][] {
  const points: [number, number][] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      points.push([(innerWidth * (column + 0.5)) / COLUMNS, (innerHeight * (row + 0.5)) / ROWS]);
    }
  }
  return points;
}

/** The solid colour visible at a point, or null where a picture or gradient makes it unknowable. */
function surfaceAt(x: number, y: number, backdrop: Rgba): Rgba | null {
  const layers: Rgba[] = [];
  for (let element = deepestElementAt(x, y); element; element = parentAcrossShadow(element)) {
    const style = getComputedStyle(element);
    if (element.matches(PICTURES) || style.backgroundImage !== 'none') return null;
    const color = readColor(style.backgroundColor) ?? CLEAR;
    if (color.a > 0) layers.push(color);
    if (color.a >= OPAQUE_FROM) break;
  }
  return layers.reduceRight((below, layer) => over(layer, below), backdrop);
}

function deepestElementAt(x: number, y: number): Element | null {
  let element = document.elementFromPoint(x, y);
  while (element?.shadowRoot) {
    const inner = element.shadowRoot.elementFromPoint(x, y);
    if (!inner || inner === element) break;
    element = inner;
  }
  return element;
}

function parentAcrossShadow(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function backgroundOf(element: Element): Rgba {
  return readColor(getComputedStyle(element).backgroundColor) ?? CLEAR;
}

let brush: OffscreenCanvasRenderingContext2D | null = null;

/** A computed colour in any notation the browser can paint, or null when it cannot be read. */
function readColor(text: string): Rgba | null {
  const simple = parseRgb(text);
  if (simple || !CSS.supports('color', text)) return simple;
  brush ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  if (!brush) return null;
  brush.clearRect(0, 0, 1, 1);
  brush.fillStyle = text;
  brush.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, alpha = 0] = brush.getImageData(0, 0, 1, 1).data;
  return { r, g, b, a: alpha / 255 };
}
