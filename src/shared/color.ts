export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const RGB_NOTATION = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/;

/** A colour written as rgb() or rgba(), or null for any other notation. */
export function parseRgb(text: string): Rgba | null {
  const match = RGB_NOTATION.exec(text.trim());
  if (!match) return null;
  const [, r, g, b, alpha] = match;
  return { r: Number(r), g: Number(g), b: Number(b), a: parseAlpha(alpha) };
}

/** The colour seen when one colour is painted over another. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const a = top.a + bottom.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (above: number, below: number) => (above * top.a + below * bottom.a * (1 - top.a)) / a;
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a };
}

/** Perceived lightness of a colour from 0 (black) to 1 (white), ignoring its alpha. */
export function luma({ r, g, b }: Rgba): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function parseAlpha(text: string | undefined): number {
  if (text === undefined) return 1;
  return text.endsWith('%') ? Number(text.slice(0, -1)) / 100 : Number(text);
}
