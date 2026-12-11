import type { FetchReply } from '../shared/messages';

const BYTE_LIMIT = 4 * 1024 * 1024;
const BASE64_CHUNK = 0x8000;
const PRIVATE_SUFFIXES = ['.localhost', '.local', '.internal', '.intranet', '.lan', '.home', '.corp'];
const PRIVATE_IPV4 = /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;

/** True for loopback, private-range and intranet-style hosts. */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (host.startsWith('[') || !host.includes('.')) return true;
  return PRIVATE_IPV4.test(host) || PRIVATE_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** Whether a page may have a resource fetched for it: public web only, unless the page itself is private. */
export function mayFetch(target: URL, pageAddress: string | undefined): boolean {
  return isWeb(target) && (!isPrivateHost(target.hostname) || isPrivatePage(pageAddress));
}

/** Fetches a stylesheet or image for a page, without credentials and only within its limits. */
export async function fetchForPage(address: string, pageAddress: string | undefined): Promise<FetchReply> {
  const target = URL.parse(address);
  if (!target || !mayFetch(target, pageAddress)) return { error: 'not allowed' };
  const redirect = isPrivatePage(pageAddress) ? 'follow' : 'error';
  const response = await fetch(target, { credentials: 'omit', cache: 'force-cache', referrerPolicy: 'no-referrer', redirect });
  if (!response.ok) return { error: `status ${response.status}` };

  const type = (response.headers.get('Content-Type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (type !== 'text/css' && !type.startsWith('image/')) return { error: `unexpected type ${type}` };
  const bytes = await readWithin(response, BYTE_LIMIT);
  return bytes ? { type, base64: toBase64(bytes) } : { error: 'too large' };
}

function isWeb(url: URL): boolean {
  return url.protocol === 'http:' || url.protocol === 'https:';
}

function isPrivatePage(address: string | undefined): boolean {
  const page = URL.parse(address ?? '');
  return page !== null && isWeb(page) && isPrivateHost(page.hostname);
}

/** A response's body, or null as soon as it proves longer than the limit. */
async function readWithin(response: Response, limit: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = Number(response.headers.get('Content-Length')) > limit ? Infinity : 0;
  while (size <= limit) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(chunks).arrayBuffer());
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel();
  return null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + BASE64_CHUNK));
  }
  return btoa(binary);
}
