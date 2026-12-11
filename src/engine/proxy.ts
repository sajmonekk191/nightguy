import { injectProxy } from 'virtual:engine-proxy';
import { PROXY_EVENT } from '../shared/engine';

const INSTALLED = Symbol.for('nightguy.proxy');
const BLOB_CHECK_REQUEST = '__darkreader__blobURLCheckRequest';
const BLOB_CHECK_RESPONSE = '__darkreader__blobURLCheckResponse';

const page = document as Document & { [INSTALLED]?: true };

/** Answers the engine that blob: images are off limits, so it never tries one against the page's CSP. */
function declineBlobImages(request: Event): void {
  request.stopImmediatePropagation();
  document.dispatchEvent(new CustomEvent(BLOB_CHECK_RESPONSE, { detail: { blobURLAllowed: false } }));
}

if (!page[INSTALLED]) {
  page[INSTALLED] = true;
  document.addEventListener(BLOB_CHECK_REQUEST, declineBlobImages);
  document.addEventListener(PROXY_EVENT, () => injectProxy(true, true));
}
