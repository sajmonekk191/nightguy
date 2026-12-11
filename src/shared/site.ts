import type { Settings, SiteChoice } from './settings';

/** What dark mode should do on a page: follow the page's own look, always darken, or stay away. */
export type DarkDemand = 'auto' | 'forced' | 'off';

const PATTERN_SAFE_HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

/** Name a site's choice is stored under, or null when the address has no usable host. */
export function siteKey(address: string | null | undefined): string | null {
  const url = URL.parse(address ?? '');
  if (url?.protocol !== 'http:' && url?.protocol !== 'https:') return null;
  return url.hostname.replace(/^www\./, '') || null;
}

/** What dark mode should do on a site under the given settings. */
export function darkDemand(settings: Settings, site: string | null): DarkDemand {
  if (!settings.enabled || !settings.darkMode) return 'off';
  const choice = site ? settings.sites[site] : undefined;
  if (choice === 'on') return 'forced';
  return choice === 'off' ? 'off' : 'auto';
}

/** Whether a site ends up darkened, given whether it is dark on its own (null when unknown). */
export function isDarkened(settings: Settings, site: string | null, nativelyDark: boolean | null): boolean {
  const demand = darkDemand(settings, site);
  return demand === 'forced' || (demand === 'auto' && nativelyDark !== true);
}

/** The site choices after the user asks for one site to be darkened or left alone. */
export function withSiteChoice(
  sites: Record<string, SiteChoice>,
  site: string,
  darken: boolean,
  nativelyDark: boolean | null,
): Record<string, SiteChoice> {
  const { [site]: _previous, ...others } = sites;
  const automatic = nativelyDark === null ? null : !nativelyDark;
  return automatic === darken ? others : { ...others, [site]: darken ? 'on' : 'off' };
}

/** Match patterns for every site the user wants left alone. */
export function untouchedSitePatterns(sites: Record<string, SiteChoice>): string[] {
  return Object.entries(sites)
    .filter(([host, choice]) => choice === 'off' && PATTERN_SAFE_HOST.test(host))
    .flatMap(([host]) => [host, `www.${host}`])
    .filter((host) => URL.canParse(`http://${host}/`))
    .map((host) => `*://${host}/*`);
}
