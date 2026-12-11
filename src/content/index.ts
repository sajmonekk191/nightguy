import '../shared/hint';
import type { PageRequest, PageState } from '../shared/messages';
import { followSettings, levelsInUse } from '../shared/settings';
import { darkDemand, siteKey } from '../shared/site';
import { boostCurve, shadeColor } from '../shared/tint';
import { createDarkMode } from './dark-mode';
import { fetchResource, loadEngine } from './engine-loader';
import { createShade } from './shade';
import { trackFailedStylesheets } from './styles-settled';

const START_EVENT = 'nightguy:start';

if (document.documentElement instanceof HTMLElement && !isRunningAlready()) start();

/** Announces a start to the page: an instance left behind by an older NightGuy steps down, a live one says so. */
function isRunningAlready(): boolean {
  return !document.dispatchEvent(new Event(START_EVENT, { cancelable: true }));
}

function start(): void {
  const life = new AbortController();
  const isTopFrame = window.top === window;
  const site = siteKey(isTopFrame ? location.href : location.ancestorOrigins[location.ancestorOrigins.length - 1]);
  const shade = isTopFrame ? createShade() : null;
  const dark = createDarkMode(loadEngine, fetchResource);
  trackFailedStylesheets(life.signal);

  const showHintedShade = () => {
    const { warmth, brightness } = globalThis.__nightguyHint ?? {};
    if (warmth !== undefined && brightness !== undefined) shade?.show(shadeColor(warmth, brightness), boostCurve(brightness));
  };
  globalThis.__nightguyOnHint = showHintedShade;
  showHintedShade();

  const following = followSettings((settings) => {
    if (life.signal.aborted) return;
    globalThis.__nightguyOnHint = globalThis.__nightguyHint = undefined;
    const { warmth, brightness } = levelsInUse(settings);
    if (settings.enabled) shade?.show(shadeColor(warmth, brightness), boostCurve(brightness));
    else shade?.show(null, null);
    dark.demand(darkDemand(settings, site));
  });

  const answerPopup = (request: PageRequest, _sender: unknown, respond: (state: PageState) => void) => {
    if (request.type === 'page-state') respond({ nativelyDark: dark.nativelyDark() });
  };
  if (isTopFrame) chrome.runtime.onMessage.addListener(answerPopup);

  const retire = () => {
    life.abort();
    shade?.show(null, null);
    dark.retire();
    following
      .then((stopFollowing) => {
        stopFollowing();
        chrome.runtime.onMessage.removeListener(answerPopup);
      })
      .catch(() => undefined);
  };
  const retireIfOrphaned = () => {
    if (!chrome.runtime?.id) retire();
  };
  const stayOrStepDown = (starting: Event) => {
    if (chrome.runtime?.id) starting.preventDefault();
    else retire();
  };

  following.catch(retire);
  document.addEventListener(START_EVENT, stayOrStepDown, { signal: life.signal });
  window.addEventListener('focus', retireIfOrphaned, { signal: life.signal });
  document.addEventListener('visibilitychange', retireIfOrphaned, { signal: life.signal });
}
