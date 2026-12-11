const PATIENCE_MS = 3000;
const POLL_MS = 100;

const failedLinks = new WeakSet<EventTarget>();

/** Starts noting stylesheets that fail to load, so nobody waits for them. */
export function trackFailedStylesheets(signal: AbortSignal): void {
  const note = (event: Event) => {
    if (event.target instanceof HTMLLinkElement) failedLinks.add(event.target);
  };
  document.addEventListener('error', note, { capture: true, signal });
}

/** Resolves once the page's own styles are in effect, or after a few seconds at the latest. */
export async function stylesSettled(): Promise<void> {
  const deadline = performance.now() + PATIENCE_MS;
  while (!hasSettled() && performance.now() < deadline) await nextLook();
}

function hasSettled(): boolean {
  if (!document.body) return false;
  return document.readyState === 'complete' || !hasPendingStylesheet();
}

function hasPendingStylesheet(): boolean {
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet" i]');
  return [...links].some(
    (link) =>
      !link.sheet &&
      !link.disabled &&
      !link.relList.contains('alternate') &&
      !failedLinks.has(link) &&
      matchMedia(link.media || 'all').matches,
  );
}

function nextLook(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, POLL_MS);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
