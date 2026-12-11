import type { SiteFix } from './site-fixes';

/** Fetches a resource the page itself is not allowed to read. */
export type ResourceFetcher = (url: string) => Promise<Response>;

/** The dark mode engine, loaded into a page only when that page needs darkening. */
export interface Engine {
  enable(fetchResource: ResourceFetcher): void;
  disable(): void;
  /** Runs a reader while the engine's styles are switched off, so it sees the page's own colours. */
  withOriginalStyles<T>(read: () => T): T;
}

/** Event that tells the engine's page-side helper to hook into the page. */
export const PROXY_EVENT = '__nightguy__proxy';

export const PAGE_BACKGROUND = '#16171a';
export const PAGE_TEXT = '#dedcd7';

declare global {
  var __nightguyEngineFor: ((fix: SiteFix | null) => Engine) | undefined;
}
