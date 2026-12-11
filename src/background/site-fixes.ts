import { fixFor, type ListedFix, type SiteFix } from '../shared/site-fixes';

let listed: Promise<ListedFix[]> | undefined;

/** What the list of site fixes that ships with the extension says about darkening the page at an address. */
export async function siteFixFor(address: string): Promise<SiteFix | null> {
  listed ??= fetch(chrome.runtime.getURL('site-fixes.json')).then((response) => response.json());
  return fixFor(address, await listed);
}
