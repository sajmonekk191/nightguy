export type Rgb = readonly [red: number, green: number, blue: number];

const DAYLIGHT_KELVIN = 6500;
const CANDLE_KELVIN = 2000;
const CURVE_STEPS = 32;

/** Channel multipliers (0..1) that warm white light: 0 leaves it alone, 100 turns it to candlelight. */
export function warmTint(warmth: number): Rgb {
  const share = Math.min(100, Math.max(0, warmth)) / 100;
  const mired = toMired(DAYLIGHT_KELVIN) + share * (toMired(CANDLE_KELVIN) - toMired(DAYLIGHT_KELVIN));
  const [, green, blue] = blackBody(1e6 / mired);
  const [, whiteGreen, whiteBlue] = blackBody(DAYLIGHT_KELVIN);
  return [1, Math.min(1, green / whiteGreen), Math.min(1, blue / whiteBlue)];
}

/** Colour the page is multiplied by for a warmth and brightness, or null when that would change nothing. */
export function shadeColor(warmth: number, brightness: number): Rgb | null {
  const level = Math.min(100, Math.max(0, brightness)) / 100;
  const [red, green, blue] = warmTint(warmth).map((channel) => Math.round(255 * level * channel)) as [
    number,
    number,
    number,
  ];
  return red === 255 && green === 255 && blue === 255 ? null : [red, green, blue];
}

/** Output levels, for inputs spread evenly from black to white, of the curve that brightens a page; null at or below normal brightness. */
export function boostCurve(brightness: number): number[] | null {
  if (!(brightness > 100)) return null;
  const gain = brightness / 100;
  return Array.from({ length: CURVE_STEPS + 1 }, (_, step) => 1 - (1 - step / CURVE_STEPS) ** gain);
}

/** CSS notation of a colour. */
export function toCss([red, green, blue]: Rgb): string {
  return `rgb(${red} ${green} ${blue})`;
}

function toMired(kelvin: number): number {
  return 1e6 / kelvin;
}

/** Colour of a glowing black body between 1000 K and 6600 K, after Tanner Helland's curve fit. */
function blackBody(kelvin: number): Rgb {
  const hundreds = kelvin / 100;
  const green = 99.4708025861 * Math.log(hundreds) - 161.1195681661;
  const blue = hundreds <= 19 ? 0 : 138.5177312231 * Math.log(hundreds - 10) - 305.0447927307;
  return [255, Math.min(255, Math.max(0, green)), Math.min(255, Math.max(0, blue))];
}
