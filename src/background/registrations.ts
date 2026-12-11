import { hintFile } from '../shared/hint';
import { levelsInUse, type Settings } from '../shared/settings';
import { untouchedSitePatterns } from '../shared/site';
import { boostCurve, shadeColor } from '../shared/tint';

type Script = chrome.scripting.RegisteredContentScript;

const PREPAINT = 'nightguy-prepaint';
const HINT = 'nightguy-hint';

let wanted: Settings | undefined;
let syncing: Promise<void> | undefined;

/** Brings the scripts pages get before their first paint in line with the settings; the latest call wins. */
export function syncRegistrations(settings: Settings): Promise<void> {
  wanted = settings;
  syncing ??= applyUntilCurrent().finally(() => (syncing = undefined));
  return syncing;
}

/** The scripts the settings call for: a dark cover until dark mode decides, and the shade's levels. */
export function scriptsFor(settings: Settings): Script[] {
  if (!settings.enabled) return [];
  const everyPage: Omit<Script, 'id'> = { matches: ['<all_urls>'], runAt: 'document_start', matchOriginAsFallback: true };
  const prepaint: Script = {
    ...everyPage,
    id: PREPAINT,
    css: ['prepaint.css'],
    excludeMatches: untouchedSitePatterns(settings.sites),
    allFrames: true,
  };
  const { warmth, brightness } = levelsInUse(settings);
  const hint: Script = {
    ...everyPage,
    id: HINT,
    js: [hintFile('warmth', warmth), hintFile('brightness', brightness)],
    allFrames: false,
  };
  const shaded = shadeColor(warmth, brightness) !== null || boostCurve(brightness) !== null;
  return [...(settings.darkMode ? [prepaint] : []), ...(shaded ? [hint] : [])];
}

async function applyUntilCurrent(): Promise<void> {
  while (wanted) {
    const settings = wanted;
    wanted = undefined;
    await apply(scriptsFor(settings)).catch(() => undefined);
  }
}

async function apply(scripts: Script[]): Promise<void> {
  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [PREPAINT, HINT] });
  const known = new Set(registered.map((script) => script.id));
  const keep = new Set(scripts.map((script) => script.id));
  const obsolete = registered.map((script) => script.id).filter((id) => !keep.has(id));
  if (obsolete.length) await chrome.scripting.unregisterContentScripts({ ids: obsolete });
  await chrome.scripting.updateContentScripts(scripts.filter((script) => known.has(script.id)));
  await chrome.scripting.registerContentScripts(scripts.filter((script) => !known.has(script.id)));
}
