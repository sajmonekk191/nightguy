# Chrome Web Store submission

Everything the [developer dashboard](https://chrome.google.com/webstore/devconsole) asks for, ready to paste.

## Package

Run `npm run package` and upload `nightguy.zip`. The name, the short description and the version come from the
package itself (`src/_locales/*/messages.json`, `package.json`).

## Store listing

**Description (English):**

```
NightGuy makes the web easier on your eyes in the evening and at night.

• Blue light filter – warms the colours of every website, from untouched to candlelight.
• Brightness – dims pages, pictures and video, or brightens them up to 200%.
• Dark mode – darkens light websites and leaves sites that are dark already exactly as they are. You can choose for each site.
• Presets – Evening, Reading and Film, each remembering its own levels.
• Schedule – switches on for the night at your hours or from sunset to sunrise, and fades in and out gently.
• Pause – switch it off for half an hour, an hour or two, and it comes back on by itself.
• Shortcut – Alt+Shift+N (Option+Shift+N on a Mac) turns it on or off anywhere.

Private by design: no account, no servers, no tracking. Your settings stay in your browser, and sunset and sunrise are worked out from your computer's time zone without looking anything up online.

Dark mode is powered by the open-source Dark Reader engine (MIT licence).

Chrome does not let extensions change its own pages, such as the new tab page or the Chrome Web Store.
```

**Description (Czech, for the Czech listing):**

```
NightGuy šetří oči, když jste večer a v noci na internetu.

• Filtr modrého světla – zahřeje barvy každého webu, od beze změny až po světlo svíčky.
• Jas – ztlumí stránky včetně obrázků a videí, nebo je naopak zesvětlí až na 200 %.
• Tmavý režim – ztmaví světlé weby a ty, které jsou tmavé samy, nechá být. U každého webu si můžete vybrat.
• Předvolby – Večer, Čtení a Film, každá si pamatuje vlastní nastavení.
• Časový plán – zapne se na noc ve vašich hodinách nebo od západu do východu slunce a náběh i doběh jsou plynulé.
• Pauza – vypněte ho na půl hodiny, hodinu nebo dvě a zapne se zase sám.
• Zkratka – Alt+Shift+N (na Macu Option+Shift+N) ho kdekoli zapne nebo vypne.

Soukromí na prvním místě: žádný účet, žádné servery, žádné sledování. Nastavení zůstává ve vašem prohlížeči a východ i západ slunce se počítá z časového pásma počítače, bez hledání na internetu.

Tmavý režim pohání open-source engine Dark Reader (licence MIT).

Chrome nedovoluje rozšířením měnit své vlastní stránky, například stránku nové karty nebo Chrome Web Store.
```

**Category:** Accessibility, if the list offers it; otherwise the closest to eye comfort.

**Language:** English, then add Czech with the description above.

**Graphic assets:**

| Field                | File                                        |
| -------------------- | ------------------------------------------- |
| Store icon           | `store/icon-128.png`                        |
| Screenshots (1–5)    | `store/screenshots/1-before-after.png` … `5-pause.png` |
| Small promo tile     | `store/promo-small-440x280.png`             |

**Homepage URL and support URL:** https://github.com/sajmonekk191/nightguy (only once the repository is public).

## Privacy practices

**Single purpose:**

```
Makes websites easier on the eyes at night by warming, dimming and darkening the pages the user visits.
```

**storage:**

```
Saves the user's settings on their device: filter and brightness levels, dark mode, presets, the schedule, a pause and the sites they chose to darken or leave as they are.
```

**scripting:**

```
Registers a small stylesheet and two one-line scripts that apply the current levels before a page first paints, so pages do not flash white. Starts NightGuy in tabs that were already open when it is installed or switched on, and injects the bundled dark mode engine only into pages that need dark mode.
```

**alarms:**

```
Wakes the extension when the user's schedule switches it on or off, once a minute while it fades the levels in or out, and when a pause ends.
```

**Host permission (`<all_urls>`):**

```
NightGuy works on every website the user visits: its content script warms, dims and darkens each page. It also downloads stylesheets and images that a page uses but the dark mode engine cannot read directly, from the page's own addresses and without credentials, only to recolour them. Nothing is sent anywhere else.
```

**Remote code:** No, I am not using remote code. Everything, the dark mode engine included, is in the package.

**Data usage:** tick none of the data types, since nothing is collected or leaves the device. Tick all three
certifications.

**Privacy policy URL:** https://github.com/sajmonekk191/nightguy/blob/main/PRIVACY.md (only once the repository is
public).

## Distribution

Free, **Public**, **All regions**.
