import { chromium, test as base, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Settings } from '../../src/shared/settings';
import type { Rgb } from '../../src/shared/tint';
import { serveSite } from './site';

const EXTENSION = resolve('dist');

interface Fixtures {
  context: BrowserContext;
  worker: Worker;
  origin: string;
  /** Changes NightGuy's settings the way the popup would. */
  configure: (patch: Partial<Settings>) => Promise<void>;
  /** The colour of the pixel at a point of the page, as the screen shows it. */
  pixelAt: (page: Page, x: number, y: number) => Promise<Rgb>;
  /** The brightest colour channel at the centre of every frame the page renders during an action. */
  frameBrightness: (page: Page, action: () => Promise<void>) => Promise<number[]>;
  /** Reads one pixel out of a PNG; without a point, the one in the middle. */
  readPixel: (png: string, at?: { x: number; y: number }) => Promise<Rgb>;
}

export const test = base.extend<Fixtures>({
  context: async ({}, use) => {
    const profile = await mkdtemp(join(tmpdir(), 'nightguy-'));
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      viewport: { width: 900, height: 600 },
      args: [`--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`],
    });
    await use(context);
    await context.close();
    await rm(profile, { recursive: true, force: true });
  },

  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },

  origin: async ({}, use) => {
    const { server, origin } = await serveSite();
    await use(origin);
    server.close();
  },

  configure: async ({ worker }, use) => {
    await use(async (patch) => {
      await worker.evaluate((settings) => chrome.storage.local.set(settings), patch);
    });
  },

  readPixel: async ({ context }, use) => {
    const decoder = await context.newPage();
    await use((png, at) =>
      decoder.evaluate(
        async ([base64, point]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${base64}`;
          await image.decode();
          const { x, y } = point ?? { x: Math.floor(image.width / 2), y: Math.floor(image.height / 2) };
          const canvas = new OffscreenCanvas(1, 1).getContext('2d')!;
          canvas.drawImage(image, -x, -y);
          const [red = 0, green = 0, blue = 0] = canvas.getImageData(0, 0, 1, 1).data;
          return [red, green, blue] as [number, number, number];
        },
        [png, at] as const,
      ),
    );
  },

  pixelAt: async ({ readPixel }, use) => {
    await use(async (page, x, y) => {
      const shot = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
      return readPixel(shot.toString('base64'), { x: 0, y: 0 });
    });
  },

  frameBrightness: async ({ context, readPixel }, use) => {
    await use(async (page, action) => {
      const session = await context.newCDPSession(page);
      const frames: string[] = [];
      session.on('Page.screencastFrame', ({ data, sessionId }) => {
        frames.push(data);
        void session.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined);
      });
      await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
      await action();
      await session.send('Page.stopScreencast');
      await session.detach();
      const pixels = await Promise.all(frames.map((frame) => readPixel(frame)));
      return pixels.map((pixel) => Math.max(...pixel));
    });
  },
});

export { expect } from '@playwright/test';
