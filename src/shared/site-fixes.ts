/** What Dark Reader's list of fixes changes about darkening one site. */
export interface SiteFix {
  invert: string[];
  css: string;
  ignoreInlineStyle: string[];
  ignoreImageAnalysis: string[];
  ignoreCSSUrl: string[];
}

/** One entry of the list: a fix and the address patterns of the sites it is for. */
export interface ListedFix {
  sites: string[];
  fix: Partial<SiteFix>;
}

interface Place {
  address: string;
  protocol: string;
  port: string;
  host: string[];
  path: string[];
}

const ENTRY_BREAK = /^\s*={2,}\s*$/m;
const HEADING = /^[A-Z]+(\s[A-Z]+){0,2}$/;
const EVERY_SITE = '*';

const SECTIONS: Record<string, (body: string) => Partial<SiteFix>> = {
  INVERT: (body) => ({ invert: linesOf(body) }),
  CSS: (body) => ({ css: body.trim() }),
  'IGNORE INLINE STYLE': (body) => ({ ignoreInlineStyle: linesOf(body) }),
  'IGNORE IMAGE ANALYSIS': (body) => ({ ignoreImageAnalysis: linesOf(body) }),
  'IGNORE CSS URL': (body) => ({ ignoreCSSUrl: linesOf(body) }),
};

/** Reads Dark Reader's list of fixes: entries of site patterns, each followed by headed sections. */
export function parseFixes(list: string): ListedFix[] {
  return list
    .replace(/\r/g, '')
    .split(ENTRY_BREAK)
    .flatMap((entry) => {
      const lines = entry.split('\n');
      const headings = lines.flatMap((line, index) => (HEADING.test(line) ? [index] : []));
      if (headings[0] === undefined) return [];
      const fix = headings.reduce<Partial<SiteFix>>((read, at, nth) => {
        const body = lines.slice(at + 1, headings[nth + 1]).join('\n');
        return { ...read, ...SECTIONS[lines[at] ?? '']?.(body) };
      }, {});
      return [{ sites: linesOf(lines.slice(0, headings[0]).join('\n')), fix }];
    });
}

/** True when a page address is one that a Dark Reader site pattern stands for. */
export function matchesSite(address: string, pattern: string): boolean {
  const place = placeOf(address);
  return place !== null && covers(pattern, place);
}

/** All the list says about darkening a page: the fix for every site plus the entry that names the page most precisely. */
export function fixFor(address: string, list: ListedFix[]): SiteFix | null {
  const place = placeOf(address);
  const general = list.find(({ sites }) => sites[0] === EVERY_SITE);
  let precise: ListedFix | undefined;
  for (const entry of list) {
    if (entry === general || !place || !entry.sites.some((pattern) => covers(pattern, place))) continue;
    if (!precise || precision(entry) > precision(precise)) precise = entry;
  }
  const fixes = [general, precise].flatMap((entry) => (entry ? [entry.fix] : []));
  if (fixes.length === 0) return null;
  return {
    invert: fixes.flatMap((fix) => fix.invert ?? []),
    css: fixes.flatMap((fix) => fix.css || []).join('\n'),
    ignoreInlineStyle: fixes.flatMap((fix) => fix.ignoreInlineStyle ?? []),
    ignoreImageAnalysis: fixes.flatMap((fix) => fix.ignoreImageAnalysis ?? []),
    ignoreCSSUrl: fixes.flatMap((fix) => fix.ignoreCSSUrl ?? []),
  };
}

function linesOf(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/** How precisely an entry names its sites, the way Dark Reader ranks entries. */
function precision(entry: ListedFix): number {
  return entry.sites[0]?.length ?? 0;
}

/** A page address in the parts site patterns are compared with, or null when it is no address. */
function placeOf(address: string): Place | null {
  const url = URL.parse(address);
  if (!url) return null;
  return {
    address,
    protocol: url.protocol,
    port: url.port,
    host: url.hostname.split('.').reverse(),
    path: segments(url.pathname.slice(1)),
  };
}

function segments(path: string): string[] {
  const parts = path.split('/');
  if (!parts.at(-1)) parts.pop();
  return parts;
}

/** True when the pattern stands for the place, by Dark Reader's rules for site patterns. */
function covers(pattern: string, place: Place): boolean {
  if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) return passes(pattern.slice(1, -1), place.address);
  const wholeHost = pattern.startsWith('^');
  const wholePath = pattern.endsWith('$');
  let rest = pattern.slice(wholeHost ? 1 : 0, wholePath ? -1 : undefined);
  const protocolEnd = rest.indexOf('://');
  const protocol = protocolEnd > 0 ? rest.slice(0, protocolEnd + 1) : '';
  if (protocol) rest = rest.slice(protocolEnd + 3);
  const slash = rest.indexOf('/');
  const authority = slash < 0 ? rest : rest.slice(0, slash);
  const colon = authority.lastIndexOf(':');
  const port = colon < 0 ? '' : authority.slice(colon + 1);
  const host = (colon < 0 ? authority : authority.slice(0, colon)).split('.').reverse();
  const path = slash < 0 ? [] : segments(rest.slice(slash + 1));
  const deeper = place.host.length - host.length;

  if (deeper < 0 || (wholeHost && deeper !== 0)) return false;
  if (wholePath && path.length !== place.path.length) return false;
  if ((port && port !== '*' && port !== place.port) || (protocol && protocol !== place.protocol)) return false;
  if (!host.every((label, at) => label === '*' || label === place.host[at])) return false;
  if (host.length >= 2 && host.at(-1) !== '*' && (deeper > 1 || (deeper === 1 && place.host.at(-1) !== 'www'))) return false;
  return path.length <= place.path.length && path.every((part, at) => part === '*' || part === place.path[at]);
}

function passes(source: string, text: string): boolean {
  try {
    return new RegExp(source).test(text);
  } catch {
    return false;
  }
}
