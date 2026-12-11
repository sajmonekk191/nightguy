import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const LIGHT_CSS = `
  body { margin: 0; background: #ffffff; color: #111111; font: 16px sans-serif; }
  .card { margin: 40px; padding: 40px; background: #f4f4f4; border: 1px solid #cccccc; min-height: 300px; }
  html.night body { background: #101114; color: #eeeeee; }
  html.night .card { background: #1a1c20; border-color: #333333; }
`;

const DARK_CSS = `
  body { margin: 0; background: #0f1115; color: #e8e8e8; font: 16px sans-serif; }
  .card { margin: 40px; padding: 40px; background: #181b21; min-height: 300px; }
`;

const page = (css: string, body = '') => `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Fixture</title><link rel="stylesheet" href="${css}"></head>
  <body><div class="card" id="card"><h1>Fixture</h1><p>Some text to read at night.</p>${body}</div></body>
</html>`;

const SHEET_ON_DESK = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Fixture</title><style>
    body { margin: 0; background: #1b1c1f; color: #111111; }
    main { width: 36%; min-height: 100vh; margin: 0 auto; padding: 24px; box-sizing: border-box; background: #ffffff; }
  </style></head>
  <body><main id="sheet"><h1>Fixture</h1><p>Some text to read at night.</p></main></body>
</html>`;

const SHADOW_DIALOG = `<button id="open">Open</button><div id="host"></div><script>
  const root = document.getElementById('host').attachShadow({ mode: 'closed' });
  root.innerHTML = '<dialog style="width:60vw;height:60vh;background:#fff;border:0">Hello</dialog>';
  window.openDialog = () => root.querySelector('dialog').showModal();
  document.getElementById('open').addEventListener('click', window.openDialog);
</script>`;

const PAGES: Record<string, { body: string; type?: string; headers?: Record<string, string>; delayMs?: number }> = {
  '/light': { body: page('/light.css') },
  '/dark': { body: page('/dark.css') },
  '/strict': { body: page('/light.css'), headers: { 'Content-Security-Policy': "default-src 'self'" } },
  '/slow': { body: page('/slow.css') },
  '/frames': {
    body: page('/light.css', '<iframe id="same" src="/light"></iframe><iframe id="other" src="http://127.0.0.1:PORT/light"></iframe>'),
  },
  '/dialog': { body: page('/light.css', '<dialog id="dialog" style="width:60vw;height:60vh;background:#fff;border:0">Hello</dialog>') },
  '/logo': { body: page('/light.css', '<a class="logo"><svg viewBox="0 0 10 10" width="40" height="40"><path fill="#000" d="M0 0h10v10H0z"/></svg></a>') },
  '/transition': { body: page('/light.css', '<style>* { transition: background-color 0.3s, color 0.3s; }</style>') },
  '/listed': { body: page('/light.css', '<div class="votearrow" style="width:10px;height:10px"></div><img class="Wirisformula" alt="">') },
  '/sheet': { body: SHEET_ON_DESK },
  '/shadow-dialog': { body: page('/light.css', SHADOW_DIALOG) },
  '/favicon.ico': { body: '', type: 'image/x-icon' },
  '/light.css': { body: LIGHT_CSS, type: 'text/css' },
  '/dark.css': { body: DARK_CSS, type: 'text/css' },
  '/slow.css': { body: LIGHT_CSS, type: 'text/css', delayMs: 700 },
};

/** Serves the fixture pages on a free local port; resolves to the server and its address. */
export async function serveSite(): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    const found = PAGES[new URL(request.url ?? '/', 'http://localhost').pathname];
    if (!found) return void response.writeHead(404).end();
    const send = () => {
      response.writeHead(200, { 'Content-Type': found.type ?? 'text/html', ...found.headers });
      response.end(found.body.replaceAll('PORT', String(request.socket.localPort)));
    };
    setTimeout(send, found.delayMs ?? 0);
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  return { server, origin: `http://localhost:${(server.address() as AddressInfo).port}` };
}
