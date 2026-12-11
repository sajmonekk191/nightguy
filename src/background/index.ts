import type { WorkerRequest } from '../shared/messages';
import { DEFAULTS, loadSettings, saveSettings, type Settings } from '../shared/settings';
import type { SiteFix } from '../shared/site-fixes';
import { fetchForPage } from './fetch-bridge';
import { syncRegistrations } from './registrations';
import { changesSchedule, concernsSchedule, keepSchedule } from './schedule';
import { siteFixFor } from './site-fixes';

const ICON_SIZES = [16, 32, 48, 128];
const READY = 'ready';

let preparing: Promise<void> | undefined;

chrome.runtime.onInstalled.addListener(beReady);
chrome.runtime.onStartup.addListener(beReady);
void beReady();
void keepSchedule();

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === 'local' && concernsSchedule(changes)) await keepSchedule(changesSchedule(changes));
  if (area === 'local' && Object.keys(changes).some((key) => key in DEFAULTS)) await reflect(await loadSettings());
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle') return;
  const { enabled } = await loadSettings();
  await saveSettings({ enabled: !enabled });
});

chrome.runtime.onMessage.addListener((request: WorkerRequest, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.tab?.id === undefined) return;
  if (request.type === 'load-engine') {
    loadEngine(sender.tab.id, sender).then(respond, () => respond(null));
    return true;
  }
  if (request.type === 'fetch') {
    fetchForPage(request.url, sender.origin ?? sender.url).then(respond, (error) => respond({ error: String(error) }));
    return true;
  }
});

/** Prepares a fresh run of the extension once, however it began: install, update, switching on or browser start. */
function beReady(): Promise<void> {
  return (preparing ??= prepare());
}

async function prepare(): Promise<void> {
  const { [READY]: ready } = await chrome.storage.session.get(READY);
  if (ready) return;
  await reflect(await loadSettings());
  await startInOpenTabs();
  await chrome.storage.session.set({ [READY]: true });
}

/** Makes the toolbar icon and the scripts pages get before their first paint match the settings. */
async function reflect(settings: Settings): Promise<void> {
  const folder = settings.enabled ? 'icons/on' : 'icons/off';
  const path = Object.fromEntries(ICON_SIZES.map((size) => [size, `${folder}-${size}.png`]));
  await Promise.all([syncRegistrations(settings), chrome.action.setIcon({ path })]);
}

/** Loads the dark mode engine and its page-side helper into the frame that asked; resolves to the fix its site needs. */
async function loadEngine(tabId: number, sender: chrome.runtime.MessageSender): Promise<SiteFix | null> {
  const fix = siteFixFor(sender.url ?? '').catch(() => null);
  const target = sender.documentId ? { tabId, documentIds: [sender.documentId] } : { tabId, frameIds: [sender.frameId ?? 0] };
  await chrome.scripting.executeScript({ target, world: 'MAIN', files: ['engine-proxy.js'], injectImmediately: true });
  await chrome.scripting.executeScript({ target, files: ['engine.js'], injectImmediately: true });
  return fix;
}

/** Starts NightGuy in pages that were already open when it was installed or updated. */
async function startInOpenTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'], discarded: false });
  const starts = tabs.map(({ id }) =>
    id === undefined
      ? undefined
      : chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: ['content.js'] }),
  );
  await Promise.allSettled(starts);
}
