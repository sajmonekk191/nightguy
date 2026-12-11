import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchForPage, isPrivateHost, mayFetch } from '../../src/background/fetch-bridge';

const PUBLIC_PAGE = 'https://news.example.com/story';

function respondWith(body: BodyInit, headers: Record<string, string>, init: { status?: number; url?: string } = {}) {
  const response = new Response(body, { status: init.status ?? 200, headers });
  Object.defineProperty(response, 'url', { value: init.url ?? 'https://cdn.example.com/site.css' });
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
}

afterEach(() => vi.restoreAllMocks());

describe('isPrivateHost', () => {
  it.each(['localhost', 'printer', 'app.localhost', 'nas.local', 'wiki.corp', '127.0.0.1', '10.1.2.3', '192.168.0.10', '172.20.0.1', '169.254.1.1', '100.64.0.1', '100.127.255.254', '[::1]'])(
    'treats %s as private',
    (host) => expect(isPrivateHost(host)).toBe(true),
  );

  it.each(['example.com', 'cdn.example.co.uk', '8.8.8.8', '172.32.0.1', '11.0.0.1', '100.63.0.1', '100.128.0.1'])('treats %s as public', (host) =>
    expect(isPrivateHost(host)).toBe(false),
  );
});

describe('mayFetch', () => {
  it('allows the public web for any page', () => {
    expect(mayFetch(new URL('https://cdn.example.com/a.css'), PUBLIC_PAGE)).toBe(true);
  });

  it('keeps public pages away from private hosts', () => {
    expect(mayFetch(new URL('http://192.168.0.1/admin.css'), PUBLIC_PAGE)).toBe(false);
    expect(mayFetch(new URL('http://localhost:3000/a.css'), PUBLIC_PAGE)).toBe(false);
    expect(mayFetch(new URL('http://localhost:3000/a.css'), undefined)).toBe(false);
  });

  it('lets private pages reach private hosts', () => {
    expect(mayFetch(new URL('http://localhost:3001/a.css'), 'http://localhost:3000/')).toBe(true);
  });

  it.each(['about:srcdoc', 'about:blank', 'null', 'data:text/html,hello', 'blob:https://news.example.com/1234', 'file:///Users/me/page.html'])(
    'does not take a page at %s for a private one',
    (page) => expect(mayFetch(new URL('http://192.168.0.1/admin.css'), page)).toBe(false),
  );

  it('refuses anything that is not http', () => {
    expect(mayFetch(new URL('file:///etc/passwd'), PUBLIC_PAGE)).toBe(false);
    expect(mayFetch(new URL('chrome-extension://abc/secret.css'), PUBLIC_PAGE)).toBe(false);
  });
});

describe('fetchForPage', () => {
  it('returns a stylesheet as base64 and never sends credentials', async () => {
    const fetched = respondWith('body{color:red}', { 'Content-Type': 'text/css; charset=utf-8' });
    const reply = await fetchForPage('https://cdn.example.com/site.css', PUBLIC_PAGE);
    expect(reply).toEqual({ type: 'text/css', base64: btoa('body{color:red}') });
    expect(fetched.mock.calls[0]?.[1]).toMatchObject({ credentials: 'omit' });
  });

  it('returns images byte for byte', async () => {
    const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => index % 256);
    respondWith(bytes, { 'Content-Type': 'image/png' });
    const reply = await fetchForPage('https://cdn.example.com/a.png', PUBLIC_PAGE);
    expect('base64' in reply && Uint8Array.from(atob(reply.base64), (c) => c.charCodeAt(0))).toEqual(bytes);
  });

  it('refuses anything that is neither a stylesheet nor an image', async () => {
    respondWith('{"token":"secret"}', { 'Content-Type': 'application/json' });
    expect(await fetchForPage('https://api.example.com/me', PUBLIC_PAGE)).toHaveProperty('error');
  });

  it('refuses addresses it may not fetch without touching the network', async () => {
    const fetched = respondWith('', { 'Content-Type': 'text/css' });
    expect(await fetchForPage('http://192.168.0.1/a.css', PUBLIC_PAGE)).toHaveProperty('error');
    expect(await fetchForPage('nonsense', PUBLIC_PAGE)).toHaveProperty('error');
    expect(fetched).not.toHaveBeenCalled();
  });

  it('follows no redirect for a public page, which could lead into a private network', async () => {
    const forPublicPage = respondWith('a{}', { 'Content-Type': 'text/css' });
    await fetchForPage('https://cdn.example.com/site.css', PUBLIC_PAGE);
    expect(forPublicPage.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
    vi.restoreAllMocks();
    const forPrivatePage = respondWith('a{}', { 'Content-Type': 'text/css' });
    await fetchForPage('http://localhost:3001/site.css', 'http://localhost:3000/');
    expect(forPrivatePage.mock.calls[0]?.[1]).toMatchObject({ redirect: 'follow' });
  });

  it('stops reading a body that keeps growing past the limit', async () => {
    let chunks = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunks++;
        controller.enqueue(new Uint8Array(1024 * 1024));
      },
    });
    respondWith(endless, { 'Content-Type': 'text/css' });
    expect(await fetchForPage('https://cdn.example.com/site.css', PUBLIC_PAGE)).toEqual({ error: 'too large' });
    expect(chunks).toBeLessThan(10);
  });

  it('refuses failed and oversized responses', async () => {
    respondWith('gone', { 'Content-Type': 'text/css' }, { status: 404 });
    expect(await fetchForPage('https://cdn.example.com/site.css', PUBLIC_PAGE)).toHaveProperty('error');
    vi.restoreAllMocks();
    respondWith('a{}', { 'Content-Type': 'text/css', 'Content-Length': String(50 * 1024 * 1024) });
    expect(await fetchForPage('https://cdn.example.com/site.css', PUBLIC_PAGE)).toHaveProperty('error');
  });
});
