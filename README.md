# NightGuy

A Chrome extension for browsing at night. It does three things on every website:

- **Blue light filter** – warms the page's colours, from untouched to candlelight.
- **Brightness** – dims the whole page, pictures and video included, or brightens it up to 200 %.
- **Dark mode** – darkens sites that are not dark already and leaves dark ones exactly as they are.

One popup controls all of it: the filter and the brightness each have a switch of their own, and three presets
(Evening, Reading, Film) each remember their own levels. A schedule can turn NightGuy on for the night and off in the
morning, at set hours or with the sun, easing the levels in and out. Switched off by hand, it offers to come back on
by itself after a while. `Alt+Shift+N` turns it on or off.

## Install

```sh
npm install
npm run build
```

Then open `chrome://extensions`, switch on **Developer mode**, choose **Load unpacked** and pick the `dist` folder.
Chrome 126 or newer is required.

## Commands

| Command            | What it does                                                   |
| ------------------ | -------------------------------------------------------------- |
| `npm run build`    | Builds the extension into `dist/`.                             |
| `npm run dev`      | Rebuilds on every change; reload the extension to pick it up.  |
| `npm run check`    | Type check, unit tests and browser tests.                      |
| `npm run test:e2e` | Browser tests only (first run: `npx playwright install chromium`). |
| `npm run package`  | Builds and zips `dist/` into `nightguy.zip` for the Web Store. |

## How it works

**Settings** live in `chrome.storage.local`. The popup writes them, every page listens for changes, so a slider
moves all open tabs at once and no messages are needed for it. After an install, an update or switching the extension
back on, the service worker also starts NightGuy in the tabs that are already open, so nothing needs a reload.

**Filter and brightness** are one element laid over the page (`src/content/shade.ts`). It blends with the page by
multiplying, the way a coloured gel in front of a lamp would: its colour is the warm tint times the brightness
(`src/shared/tint.ts`), black stays black, and pictures and video are affected too. The element sits in the browser's
top layer and re-raises itself above dialogs, popovers and fullscreen video. Above 100 % brightness a second such
element lies under it and redraws the page along a tone curve (an SVG filter used as a backdrop filter, kept in a
closed shadow root): dark tones are scaled by the brightness, light ones ease towards white instead of clipping, and
the warm tint still covers the result. A level whose switch is off counts as 0 % warmth or 100 % brightness.

**Presets** (`src/shared/presets.ts`) are three named looks: warmth, brightness, their switches and dark mode. The
levels in use are always the ones of the current preset; switching stores them under its name and brings in the
other's, so each preset comes back the way it was left.

**The schedule** (`src/shared/schedule.ts`, `src/background/schedule.ts`) switches the same setting the popup's main
switch does, at the two times of day it is given. The service worker sets an alarm for the next switch and, whenever
it starts, makes the last one that is due and not made yet. So a switch that fell while Chrome was closed or the
computer slept is made afterwards, and a switch made by hand stands until the next scheduled one.

Told to follow the sun, it switches on at sunset and off at sunrise instead (`src/shared/sun.ts`). The place is the
main city of the browser's time zone (`src/shared/zone-places.ts`, from the IANA time zone database), so nothing has
to be entered and nothing is looked up online. With a fade, the levels do not jump: after a switch-on the schedule
made itself, and before every switch-off, the worker wakes once a minute and stores how much of them to let through
(`strength`), which pages and the pre-paint hints apply. Dark mode has no in-between and switches at once.

**A pause** is a time to switch back on (`resumeAt`), kept by the same alarm. It outlasts a scheduled switch-on and
ends early with a scheduled switch-off or when NightGuy is switched on by hand.

**Dark mode** (`src/content/dark-mode.ts`) first decides whether the page is already dark, by reading the colours it
paints across the viewport (`src/content/native-dark.ts`). Dark pages are left alone. Light pages are recoloured by
the [Dark Reader](https://github.com/darkreader/darkreader) engine, which is injected only into pages that need it.
With it the page gets what Dark Reader's list of site fixes says about that site (`src/shared/site-fixes.ts`): logos
and icons to invert, extra style rules, parts to leave alone. The list covers about three thousand sites. Dark
Reader's other list, hints for spotting a site's own dark theme, is left out: tried on 66 well-known sites, it was
wrong where it disagreed with the measurement.
The decision is revisited when the page switches its own theme or navigates. A choice made for a site in the popup
overrides the automatic decision.

To avoid a white flash, a small stylesheet (`src/content/prepaint.css`) keeps pages dark from the first frame until
that decision is made. The service worker registers it only while dark mode is on, and excludes sites the user
switched off.

The shade has the same problem: a page cannot read its settings before it paints. So the service worker also
registers two one-line scripts from `dist/hints/` (one per warmth level, one per brightness level, generated by the
build) that hand the current levels to the page at `document_start`, and the shade is up in the first frame.

## Layout

```
src/
  background/   service worker: toolbar icon, pre-paint registrations, schedule, engine loading, site fixes, fetches for the engine
  content/      runs in every page: the shade, dark mode, dark-page detection
  engine/       the Dark Reader engine wrapped for NightGuy, built as a separate bundle
  popup/        the popup
  shared/       settings, colour maths and rules used by more than one part
  _locales/     English and Czech texts
tests/
  unit/         pure logic (Vitest)
  e2e/          the built extension in Chromium (Playwright)
vendor/
  darkreader/   Dark Reader's list of site fixes, from the same release as the engine
build.mjs       esbuild bundling, icons, vendored-engine patches, the list of site fixes as JSON
```

## The vendored engine

`build.mjs` changes the Dark Reader source in three places, and fails the build if any no longer fits:

1. Its page-side helper is loaded by the service worker instead of an inline `<script>`, which strict content
   security policies would block and report.
2. A rule rebuild that arrives after its rule is gone is skipped instead of throwing.
3. An inline SVG logo that cannot be read as an image is left as it is, instead of an unhandled rejection in the
   page's console.

The engine also gets a stand-in for the `chrome` API, so it cannot rewire the extension's own messaging. Stylesheets
and images the page may not read itself are fetched by the service worker (`src/background/fetch-bridge.ts`):
without credentials, stylesheets and images only, up to 4 MB. For a public page it refuses addresses that name a
private network and follows no redirects, which could lead into one.

Upgrading the engine means bumping the pinned `darkreader` version, replacing
`vendor/darkreader/dynamic-theme-fixes.config` with `src/config/dynamic-theme-fixes.config` from the same tag of the
Dark Reader repository, and running `npm run check`.

## Limits

- Chrome does not let extensions touch its own pages (`chrome://…`, the Web Store, the new tab page) or its toolbar.
- Brightness changes web pages, not the monitor: other apps and windows keep their brightness, and above 100 % it
  lifts dark and middle tones but cannot make white any whiter than the screen shows it.
- A site that offers a dark theme only through the system setting shows it when the system is in dark mode; NightGuy
  cannot switch that setting for it and darkens the light version instead.
- Sunset and sunrise are those of the time zone's main city: within a quarter of an hour anywhere in Czechia, but up
  to an hour off at the far end of a large zone. A time zone that names no place, such as UTC, keeps to set hours.
- A tab that shows a bare SVG or XML file instead of a web page gets neither the shade nor dark mode.
- Dark mode recolours styles, not drawings: a page painted on a canvas, such as a Google Docs sheet, stays as it is.
- The fix for a site is picked when the engine loads. A part of the site with an entry of its own gets it after a
  reload, not when the page moves there without one.
- The fetch guard goes by the address: a public host name that resolves to a private address is not recognised.

## Credits

Dark mode colours are generated by [Dark Reader](https://github.com/darkreader/darkreader) (MIT), helped by its
list of site fixes. Its licence ships in `dist/THIRD-PARTY-NOTICES.txt`. The coordinates of time zones come from
`zone.tab` of the [IANA time zone database](https://www.iana.org/time-zones), which is in the public domain.
