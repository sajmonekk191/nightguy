import { Resvg } from '@resvg/resvg-js';
import { context } from 'esbuild';
import { watch } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { PROXY_EVENT } from './src/shared/engine.ts';
import { hintFile, hintSource } from './src/shared/hint.ts';
import { BRIGHTNESS_RANGE, WARMTH_RANGE } from './src/shared/settings.ts';
import { parseFixes } from './src/shared/site-fixes.ts';

const OUT = 'dist';
const ENGINE = 'node_modules/darkreader';
const SITE_FIXES = 'vendor/darkreader/dynamic-theme-fixes.config';
const ICON_SIZES = [16, 32, 48, 128];
const PROXY_FUNCTION = /^function injectProxy\([\s\S]*?^\}/m;

const ENGINE_PATCHES = [
  {
    what: 'ask for the page-side helper by event instead of injecting an inline script',
    find: /\{\s*const proxyScript = createOrUpdateScript\("darkreader--proxy"\);[\s\S]*?proxyScript\.remove\(\);\s*\}/g,
    replace: `document.dispatchEvent(new CustomEvent(${JSON.stringify(PROXY_EVENT)}));`,
    places: 1,
  },
  {
    what: 'skip a rule whose rebuild arrives when the rule is not there, instead of throwing',
    find: /const \{rule, target, index\} = (asyncDeclarations|varDeclarations)\.get\(key\);/g,
    replace: 'if (!$1.has(key)) return;\n$&',
    places: 2,
  },
  {
    what: 'leave an inline SVG as it is when it cannot be read as an image, instead of an unhandled rejection',
    find: /getImageDetails\(dataURL\)\.then\(\(details\) => \{/g,
    replace: 'getImageDetails(dataURL).catch(() => null).then((details) => {\nif (!details) return;',
    places: 1,
  },
];

const release = process.argv.includes('--release');
const watching = process.argv.includes('--watch');

/** The engine's source with NightGuy's changes; fails when a change no longer fits the source. */
function patchEngine(source) {
  return ENGINE_PATCHES.reduce((patched, { what, find, replace, places }) => {
    const found = patched.match(find)?.length ?? 0;
    if (found !== places) throw new Error(`Cannot ${what}: expected ${places} place(s) in the engine, found ${found}.`);
    return patched.replace(find, replace);
  }, source);
}

/** Loads the vendored engine patched, and serves its page-side helper as a module of its own. */
const engineSource = {
  name: 'engine-source',
  setup(build) {
    build.onLoad({ filter: /darkreader\.mjs$/ }, async ({ path }) => ({
      contents: patchEngine(await readFile(path, 'utf8')),
      loader: 'js',
    }));
    build.onResolve({ filter: /^virtual:engine-proxy$/ }, ({ path }) => ({ path, namespace: 'engine-proxy' }));
    build.onLoad({ filter: /.*/, namespace: 'engine-proxy' }, async () => {
      const source = await readFile(`${ENGINE}/darkreader.mjs`, 'utf8');
      const [proxy] = PROXY_FUNCTION.exec(source) ?? [];
      if (!proxy) throw new Error('The engine no longer has the proxy function build.mjs expects.');
      return { contents: `export ${proxy}`, loader: 'js' };
    });
  },
};

const common = {
  bundle: true,
  outdir: OUT,
  target: 'chrome126',
  minify: release,
  legalComments: 'none',
  logLevel: 'info',
};

const bundles = [
  { entryPoints: { background: 'src/background/index.ts', 'popup/popup': 'src/popup/popup.ts' }, format: 'esm' },
  { entryPoints: { content: 'src/content/index.ts' }, format: 'iife' },
  { entryPoints: { 'engine-proxy': 'src/engine/proxy.ts' }, format: 'iife', plugins: [engineSource] },
  {
    entryPoints: { engine: 'src/engine/index.ts' },
    format: 'iife',
    plugins: [engineSource],
    inject: ['src/engine/chrome-stub.ts'],
    define: { chrome: 'engineChrome', 'window.chrome': 'engineChrome' },
  },
];

async function copyStatic() {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const manifest = JSON.parse(await readFile('src/manifest.json', 'utf8'));
  await mkdir(`${OUT}/popup`, { recursive: true });
  await Promise.all([
    writeFile(`${OUT}/manifest.json`, JSON.stringify({ ...manifest, version }, null, 2)),
    cp('src/_locales', `${OUT}/_locales`, { recursive: true }),
    cp('src/popup/popup.html', `${OUT}/popup/popup.html`),
    cp('src/popup/popup.css', `${OUT}/popup/popup.css`),
    cp('src/content/prepaint.css', `${OUT}/prepaint.css`),
  ]);
}

async function renderIcons() {
  await mkdir(`${OUT}/icons`, { recursive: true });
  for (const state of ['on', 'off']) {
    const svg = await readFile(`src/icons/${state}.svg`);
    for (const size of ICON_SIZES) {
      const png = new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();
      await writeFile(`${OUT}/icons/${state}-${size}.png`, png);
    }
  }
}

async function writeHints() {
  await mkdir(`${OUT}/hints`, { recursive: true });
  for (const [level, { min, max }] of Object.entries({ warmth: WARMTH_RANGE, brightness: BRIGHTNESS_RANGE })) {
    for (let value = min; value <= max; value++) {
      await writeFile(`${OUT}/${hintFile(level, value)}`, hintSource(level, value));
    }
  }
}

async function writeSiteFixes() {
  await mkdir(OUT, { recursive: true });
  await writeFile(`${OUT}/site-fixes.json`, JSON.stringify(parseFixes(await readFile(SITE_FIXES, 'utf8'))));
}

async function writeNotices() {
  const notices = [['Dark Reader (dark mode engine and site fixes)', `${ENGINE}/LICENSE`]];
  const sections = await Promise.all(
    notices.map(async ([title, file]) => `${title}\n${'='.repeat(title.length)}\n\n${await readFile(file, 'utf8')}`),
  );
  await writeFile(`${OUT}/THIRD-PARTY-NOTICES.txt`, sections.join('\n\n'));
}

await rm(OUT, { recursive: true, force: true });
await Promise.all([copyStatic(), renderIcons(), writeHints(), writeSiteFixes(), writeNotices()]);
const contexts = await Promise.all(bundles.map((bundle) => context({ ...common, ...bundle })));

if (watching) {
  await Promise.all(contexts.map((bundle) => bundle.watch()));
  watch('src', { recursive: true }, () => void copyStatic().then(renderIcons));
} else {
  await Promise.all(contexts.map((bundle) => bundle.rebuild()));
  await Promise.all(contexts.map((bundle) => bundle.dispose()));
}
