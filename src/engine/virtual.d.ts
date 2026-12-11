declare module 'virtual:engine-proxy' {
  /** The vendored engine's page-side helper, lifted out of its source at build time. */
  export function injectProxy(enableStyleSheetsProxy: boolean, enableCustomElementRegistryProxy: boolean): void;
}
