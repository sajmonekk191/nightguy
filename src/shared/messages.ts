/** Requests a page sends to the service worker. */
export type WorkerRequest = { type: 'load-engine' } | { type: 'fetch'; url: string };

/** Requests the popup sends to a page. */
export type PageRequest = { type: 'page-state' };

/** What a page tells the popup about itself. */
export interface PageState {
  nativelyDark: boolean;
}

/** A stylesheet or image fetched on a page's behalf, or the reason it could not be. */
export type FetchReply = { type: string; base64: string } | { error: string };
