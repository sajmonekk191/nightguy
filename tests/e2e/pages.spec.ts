import type { BrowserContext, Page, Worker } from '@playwright/test';
import { luma, parseRgb } from '../../src/shared/color';
import { shadeColor, type Rgb } from '../../src/shared/tint';
import { expect, test } from './fixtures';

const lightness = (page: Page, selector: string) =>
  page.evaluate((target) => getComputedStyle(document.querySelector(target)!).backgroundColor, selector).then((color) => luma(parseRgb(color)!));

const near = (expected: Rgb) => (seen: Rgb) => seen.every((channel, index) => Math.abs(channel - (expected[index] ?? 0)) <= 2);

const filterOf = (page: Page, selector: string) =>
  page.evaluate((target) => getComputedStyle(document.querySelector(target)!).filter, selector);

/** Makes a real site's address show the fixture pages, without anything leaving the machine. */
const standIn = (context: BrowserContext, site: string, origin: string) =>
  context.route(`${site}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${origin}${pathname}` }) });
  });

const registeredScripts = (worker: Worker) =>
  worker.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts()).map((script) => script.id));

test.describe('shade', () => {
  test('multiplies the page by the warmth and brightness colour, live', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 100, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);

    await expect(page.locator('nightguy-shade')).toHaveCount(1);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual(shadeColor(100, 50));

    await configure({ warmth: 0, brightness: 60 });
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([153, 153, 153]);

    await configure({ brightness: 100 });
    await expect(page.locator('nightguy-shade')).toHaveCount(0);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([255, 255, 255]);
  });

  test('brightens the page above normal brightness without clipping it, and still warms what stays white', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 200 });
    const page = await context.newPage();
    await page.goto(`${origin}/sheet`);

    await expect(page.locator('nightguy-shade')).toHaveCount(1);
    await expect.poll(async () => near([51, 53, 58])(await pixelAt(page, 5, 5))).toBe(true);
    await expect.poll(() => pixelAt(page, 450, 300)).toEqual([255, 255, 255]);

    await configure({ brightness: 150 });
    await expect.poll(async () => near([39, 41, 45])(await pixelAt(page, 5, 5))).toBe(true);

    await configure({ warmth: 100 });
    await expect(page.locator('nightguy-shade')).toHaveCount(2);
    await expect.poll(async () => near(shadeColor(100, 100)!)(await pixelAt(page, 450, 300))).toBe(true);

    await configure({ warmth: 0, brightness: 100 });
    await expect(page.locator('nightguy-shade')).toHaveCount(0);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([27, 28, 31]);
  });

  test('brightens a page under a strict content security policy without tripping it', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 200 });
    const page = await context.newPage();
    await page.addInitScript(() => {
      const seen: string[] = ((window as unknown as { violations: string[] }).violations = []);
      document.addEventListener('securitypolicyviolation', (event) => seen.push(event.violatedDirective));
    });
    await page.goto(`${origin}/strict`);

    await expect.poll(async () => Math.min(...(await pixelAt(page, 450, 300)))).toBeGreaterThan(250);
    expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
  });

  test('leaves out a level that is switched off', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 100, brightness: 50, warmthOn: false });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([128, 128, 128]);

    await configure({ warmthOn: true, brightnessOn: false });
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual(shadeColor(100, 100));

    await configure({ warmthOn: false });
    await expect(page.locator('nightguy-shade')).toHaveCount(0);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([255, 255, 255]);
  });

  test('never shows an undimmed frame while a page loads', async ({ context, worker, origin, configure, frameBrightness }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 50 });
    await expect.poll(() => registeredScripts(worker)).toEqual(['nightguy-hint']);
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    const frames = await frameBrightness(page, async () => {
      await page.goto(`${origin}/dialog`);
      await expect(page.locator('nightguy-shade')).toHaveCount(1);
      await page.waitForTimeout(400);
    });

    expect(frames.length).toBeGreaterThan(0);
    expect(Math.max(...frames)).toBeLessThanOrEqual(128);
  });

  test('stays above a dialog the page opens later', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/dialog`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    await page.evaluate(() => (document.getElementById('dialog') as HTMLDialogElement).showModal());
    await expect.poll(() => pixelAt(page, 450, 300)).toEqual([128, 128, 128]);
  });

  test('stays above a dialog that opens inside a shadow root', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/shadow-dialog`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    await page.locator('#open').click();
    await expect.poll(() => pixelAt(page, 450, 300)).toEqual([128, 128, 128]);

    await page.keyboard.press('Escape');
    await page.evaluate(() => setTimeout((window as unknown as { openDialog: () => void }).openDialog, 50));
    await page.waitForTimeout(300);
    expect(await pixelAt(page, 450, 300)).toEqual([128, 128, 128]);
  });

  test('never lets the page through while it re-raises itself', async ({ context, origin, configure, frameBrightness, pixelAt }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([128, 128, 128]);

    const frames = await frameBrightness(page, async () => {
      for (let click = 0; click < 6; click++) {
        await page.mouse.click(450, 300);
        await page.locator('h1').evaluate((heading, big) => (heading.style.fontSize = big ? '48px' : ''), click % 2 === 0);
        await page.waitForTimeout(60);
      }
    });

    expect(frames.length).toBeGreaterThan(1);
    expect(Math.max(...frames)).toBeLessThanOrEqual(128);
  });

  test('lets clicks through and comes back when the page removes it', async ({ context, origin, configure }) => {
    await configure({ darkMode: false, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    await page.evaluate(() => document.querySelector('h1')!.addEventListener('click', () => (document.title = 'clicked')));
    await page.locator('h1').click();
    await expect(page).toHaveTitle('clicked');

    await page.evaluate(() => document.querySelector('nightguy-shade')!.remove());
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
  });

  test('comes back even after the page has kept it busy', async ({ context, origin, configure }) => {
    await configure({ darkMode: false, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/dialog`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    await page.evaluate(async () => {
      const dialog = document.getElementById('dialog')!;
      for (let flips = 0; flips < 80; flips++) {
        dialog.toggleAttribute('open');
        await Promise.resolve();
      }
      document.querySelector('nightguy-shade')!.remove();
    });
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
  });

  test('disappears with the master switch', async ({ context, origin, configure }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

    await configure({ enabled: false });
    await expect(page.locator('nightguy-shade')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'off');
    await expect(page.locator('style.darkreader')).toHaveCount(0);
    expect(await lightness(page, 'body')).toBeCloseTo(1);
  });
});

test.describe('dark mode', () => {
  test('darkens a light page', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/light`);

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => lightness(page, 'body')).toBeLessThan(0.15);
    await expect.poll(() => lightness(page, '#card')).toBeLessThan(0.2);
  });

  test('leaves a page that is already dark exactly as it is', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/dark`);

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'native');
    await expect(page.locator('style.darkreader')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(15, 17, 21)');
    expect(await page.evaluate(() => getComputedStyle(document.getElementById('card')!).backgroundColor)).toBe('rgb(24, 27, 33)');
  });

  test('leaves the engine out of a page that is already dark', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/dark`);

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'native');
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => Symbol.for('nightguy.proxy') in document)).toBe(false);
  });

  test('is not fooled by colours that are still in transition', async ({ context, origin, frameBrightness }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/transition`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await page.waitForTimeout(600);

    const frames = await frameBrightness(page, async () => {
      await page.evaluate(() => document.body.classList.add('menu-open'));
      await page.waitForTimeout(1200);
    });

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    expect(await lightness(page, 'body')).toBeLessThan(0.15);
    expect(Math.max(...frames)).toBeLessThan(90);
  });

  test('darkens a white sheet that lies on a dark desk', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/sheet`);

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => lightness(page, '#sheet')).toBeLessThan(0.2);
  });

  test('keeps following the page however often it restyles itself', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

    for (let change = 0; change < 8; change++) {
      await page.evaluate((open) => document.body.classList.toggle('menu-open', open), change % 2 === 0);
      await page.waitForTimeout(350);
    }
    await page.evaluate(() => document.documentElement.classList.add('night'));
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'native', { timeout: 8000 });
  });

  test('obeys the choice made for a site, also while the page is open', async ({ context, origin, configure }) => {
    await configure({ sites: { localhost: 'off' } });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'off');
    expect(await lightness(page, 'body')).toBeCloseTo(1);

    await configure({ sites: { localhost: 'on' } });
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => lightness(page, 'body')).toBeLessThan(0.15);

    await page.goto(`${origin}/dark`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect(page.locator('style.darkreader').first()).toBeAttached();
  });

  test('follows a page that switches its own theme', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

    await page.evaluate(() => document.documentElement.classList.add('night'));
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'native');
    await expect(page.locator('style.darkreader')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(16, 17, 20)');

    await page.evaluate(() => document.documentElement.classList.remove('night'));
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => lightness(page, 'body')).toBeLessThan(0.15);
  });

  test('darkens styles the page adds from script afterwards', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

    await page.evaluate(() => {
      const style = document.head.appendChild(document.createElement('style'));
      style.sheet!.insertRule('.late { background: #ffffff; color: #000000; }');
      document.body.insertAdjacentHTML('beforeend', '<div class="late">Added later</div>');
    });
    await expect.poll(() => lightness(page, '.late')).toBeLessThan(0.2);
  });

  test('works under a strict content security policy without tripping it', async ({ context, origin }) => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      const seen: string[] = ((window as unknown as { violations: string[] }).violations = []);
      document.addEventListener('securitypolicyviolation', (event) => seen.push(event.violatedDirective));
    });
    await page.goto(`${origin}/strict`);

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => lightness(page, '#card')).toBeLessThan(0.2);
    expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
    expect(await page.evaluate(() => String(CSSStyleSheet.prototype.insertRule).includes('[native code]'))).toBe(false);
    expect(errors).toEqual([]);
  });

  test('stays quiet about an inline logo it cannot read as an image', async ({ context, origin }) => {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/logo`);

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });

  for (const path of ['/light', '/slow']) {
    test(`never shows a bright frame while ${path} loads`, async ({ context, worker, origin, frameBrightness }) => {
      await expect.poll(() => registeredScripts(worker)).toContain('nightguy-prepaint');
      const page = await context.newPage();
      await page.goto(`${origin}/dark`);
      await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'native');

      const frames = await frameBrightness(page, async () => {
        await page.goto(`${origin}${path}`);
        await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
        await page.waitForTimeout(400);
      });

      expect(frames.length).toBeGreaterThan(1);
      expect(Math.max(...frames)).toBeLessThan(90);
    });
  }

  test('darkens frames inside the page, whatever site they come from', async ({ context, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/frames`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

    for (const frame of ['#same', '#other']) {
      const inner = page.frameLocator(frame);
      await expect(inner.locator('html')).toHaveAttribute('data-nightguy', 'dark');
      await expect(inner.locator('nightguy-shade')).toHaveCount(0);
    }
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
  });

  test('mends a darkened page the way the list of site fixes says for that site', async ({ context, origin }) => {
    await standIn(context, 'https://news.ycombinator.com', origin);
    const page = await context.newPage();
    await page.goto('https://news.ycombinator.com/listed');

    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => filterOf(page, '.votearrow')).toContain('invert');
    await expect.poll(() => filterOf(page, '.Wirisformula')).toContain('invert');

    await page.goto(`${origin}/listed`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect.poll(() => filterOf(page, '.Wirisformula')).toContain('invert');
    expect(await filterOf(page, '.votearrow')).toBe('none');
  });

  test('keeps the scripts pages get before their first paint in step with the settings', async ({ worker, configure }) => {
    const registered = async () => {
      const scripts = await worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());
      return Object.fromEntries(scripts.map((script) => [script.id, script]));
    };

    await configure({ warmth: 30, brightness: 70, sites: { 'example.com': 'off', 'forced.org': 'on' } });
    await expect.poll(async () => (await registered())['nightguy-hint']?.js).toEqual(['hints/warmth-30.js', 'hints/brightness-70.js']);
    await expect.poll(async () => (await registered())['nightguy-prepaint']?.excludeMatches).toEqual(['*://example.com/*', '*://www.example.com/*']);

    await configure({ darkMode: false, warmth: 0, brightness: 100 });
    await expect.poll(registered).toEqual({});

    await configure({ darkMode: true, brightness: 60, enabled: false });
    await expect.poll(registered).toEqual({});

    await configure({ enabled: true });
    await expect.poll(async () => Object.keys(await registered()).sort()).toEqual(['nightguy-hint', 'nightguy-prepaint']);
  });
});

test('keeps its registrations working when a switched-off site is a bare address', async ({ worker, configure }) => {
  await configure({ sites: { '192.168.1.1': 'off' }, warmth: 10, brightness: 60 });
  const registered = () => worker.evaluate(() => chrome.scripting.getRegisteredContentScripts());

  await expect.poll(async () => (await registered()).find((script) => script.id === 'nightguy-hint')?.js).toEqual(['hints/warmth-10.js', 'hints/brightness-60.js']);
  await expect.poll(async () => (await registered()).find((script) => script.id === 'nightguy-prepaint')?.excludeMatches).toEqual(['*://192.168.1.1/*']);
});

test.describe('life cycle', () => {
  test('stays above an element the page shows fullscreen', async ({ context, origin, configure, pixelAt }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    await page.evaluate(() => {
      const card = document.getElementById('card')!;
      card.addEventListener('click', () => void card.requestFullscreen());
    });
    await page.locator('#card').click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement?.id)).toBe('card');
    await expect.poll(() => pixelAt(page, 450, 300)).toEqual([122, 122, 122]);
  });

  test('stays a single instance when it is started in a page again', async ({ context, worker, origin, configure, pixelAt }) => {
    await configure({ warmth: 0, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');

    await worker.evaluate(async (url) => {
      const [tab] = await chrome.tabs.query({ url });
      const start = () => chrome.scripting.executeScript({ target: { tabId: tab!.id!, allFrames: true }, files: ['content.js'] });
      await Promise.all([start(), start()]);
    }, page.url());

    await page.waitForTimeout(400);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
    await page.evaluate(() => document.querySelector('nightguy-shade')!.remove());
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
    await expect(page.locator('meta[name="darkreader"]')).toHaveCount(1);
    await expect.poll(() => lightness(page, '#card')).toBeLessThan(0.2);

    await configure({ darkMode: false, brightness: 100 });
    await expect(page.locator('nightguy-shade')).toHaveCount(0);
    await expect(page.locator('style.darkreader')).toHaveCount(0);
    await expect.poll(() => pixelAt(page, 5, 5)).toEqual([255, 255, 255]);
  });

  test('returns to open pages when the extension is switched off and on again', async ({ context, worker, origin, configure }) => {
    await configure({ darkMode: false, warmth: 0, brightness: 50 });
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    const extensions = await context.newPage();
    await extensions.goto('chrome://extensions');
    const setEnabled = (enabled: boolean) =>
      extensions.evaluate(([id, on]) => chrome.management.setEnabled(id, on), [new URL(worker.url()).host, enabled] as const);

    await setEnabled(false);
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(page.locator('nightguy-shade')).toHaveCount(0);

    await setEnabled(true);
    await expect(page.locator('nightguy-shade')).toHaveCount(1);
  });

  test('cleans up open pages once the extension is gone', async ({ context, worker, origin }) => {
    const page = await context.newPage();
    await page.goto(`${origin}/light`);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'dark');
    await expect(page.locator('nightguy-shade')).toHaveCount(1);

    await worker.evaluate(() => chrome.management.uninstallSelf()).catch(() => undefined);
    await expect.poll(() => context.serviceWorkers().length).toBe(0);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));

    await expect(page.locator('nightguy-shade')).toHaveCount(0);
    await expect(page.locator('style.darkreader')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-nightguy', 'off');
    expect(await lightness(page, 'body')).toBeCloseTo(1);
  });
});
