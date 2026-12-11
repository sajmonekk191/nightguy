<p align="center">
  <img src="src/icons/on.svg" width="112" height="112" alt="NightGuy logo: a moon on a night-blue tile">
</p>

<h1 align="center">NightGuy</h1>

<p align="center">
  <b>Easy on the eyes after dark.</b><br>
  A blue light filter, a dimmer and dark mode for every website, all in one small popup.
</p>

<p align="center">
  <img src="docs/images/hero.png" alt="A web page shown half as it is and half with NightGuy on, dark, warm and dimmed, with the NightGuy popup open">
</p>

## What it does

- **Blue light filter.** Warms the colours of any page, from untouched to candlelight.
- **Brightness.** Dims pages, pictures and video, or brightens them up to 200 %.
- **Dark mode.** Darkens light websites and leaves the ones that are already dark alone.
- **Presets.** Evening, Reading and Film, each remembering its own levels.
- **Schedule.** Turns on for the night, at your hours or from sunset to sunrise, and eases in and out.
- **Pause.** Off for half an hour, an hour or two, then back on by itself.

<p align="center">
  <img src="docs/images/popup.png" alt="Three views of the popup: the main controls, the schedule with its night bar, and NightGuy paused for an hour">
</p>

## Install

NightGuy is not in the Chrome Web Store yet. Until it is, install it from this repository. You need Chrome 126 or
newer and a recent [Node.js](https://nodejs.org).

1. Get the code and build it:

   ```sh
   git clone https://github.com/sajmonekk191/nightguy.git
   cd nightguy
   npm install
   npm run build
   ```

2. Open `chrome://extensions` and switch on **Developer mode** in the top right corner.
3. Click **Load unpacked** and choose the `dist` folder.
4. Pin NightGuy to the toolbar from the puzzle piece menu.

To update later, run `git pull` and `npm run build`, then click the reload arrow on NightGuy's card in
`chrome://extensions`.

## Use

- Click the moon in the toolbar to open NightGuy.
- Press `Alt+Shift+N` (`Option+Shift+N` on a Mac) to switch it on or off anywhere. You can change the keys at
  `chrome://extensions/shortcuts`.
- Under Dark mode, the card with the site's name lets you darken the current site or leave it as it is.

## Privacy

NightGuy has no servers, collects no data and needs no account. Your settings stay in your browser. Sunset and
sunrise are worked out from your computer's time zone, without looking anything up online.

Chrome says NightGuy can read and change the websites you visit. That is how it recolours them, right inside your
browser.

The full policy is in [PRIVACY.md](PRIVACY.md).

## Good to know

- Chrome does not let extensions change its own pages: `chrome://` pages, the Web Store and the new tab page.
- Brightness changes web pages, not your screen, so other apps stay as bright as they were.
- Pages drawn on a canvas, such as Google Docs, keep their own colours in dark mode.

## For developers

`npm run check` runs the type check, unit tests and browser tests. How NightGuy works inside, and every known limit,
is in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Credits

Dark mode colours come from the [Dark Reader](https://github.com/darkreader/darkreader) engine (MIT licence). Time
zone locations come from the [IANA time zone database](https://www.iana.org/time-zones).
