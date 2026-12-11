import type { Engine } from '../shared/engine';
import type { FetchReply, WorkerRequest } from '../shared/messages';
import type { SiteFix } from '../shared/site-fixes';

let loading: Promise<Engine | null> | undefined;

/** The dark mode engine, injected into this frame on first use; null when it cannot be loaded here. */
export function loadEngine(): Promise<Engine | null> {
  loading ??= askWorker<SiteFix | null>({ type: 'load-engine' }).then(
    (fix) => globalThis.__nightguyEngineFor?.(fix) ?? null,
    () => null,
  );
  return loading;
}

/** Fetches a stylesheet or image the page may not read itself; an empty response stands in for a failure. */
export async function fetchResource(url: string): Promise<Response> {
  const reply = await askWorker<FetchReply>({ type: 'fetch', url }).catch(() => null);
  if (!reply || 'error' in reply) return new Response('');
  const bytes = Uint8Array.from(atob(reply.base64), (character) => character.charCodeAt(0));
  return new Response(new Blob([bytes], { type: reply.type }));
}

function askWorker<Reply>(request: WorkerRequest): Promise<Reply> {
  return chrome.runtime.sendMessage(request);
}
