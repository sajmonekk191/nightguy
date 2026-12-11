export type HintedLevel = 'warmth' | 'brightness';

/** Levels handed to a page before it has had time to read its settings. */
export type Hint = Partial<Record<HintedLevel, number>>;

declare global {
  var __nightguyHint: Hint | undefined;
  var __nightguyOnHint: (() => void) | undefined;
}

/** Where the script that hints one level at one value lives inside the extension. */
export function hintFile(level: HintedLevel, value: number): string {
  return `hints/${level}-${value}.js`;
}

/** Source of that script: it leaves the value for the page's content script and tells it if it is waiting. */
export function hintSource(level: HintedLevel, value: number): string {
  return `globalThis.__nightguyHint = { ...globalThis.__nightguyHint, ${level}: ${value} };\nglobalThis.__nightguyOnHint?.();\n`;
}
