import { defineConfig } from '@playwright/test';

const ZONE_WITH_A_KNOWN_SUN = 'Europe/Prague';

process.env.TZ = ZONE_WITH_A_KNOWN_SUN;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  timeout: 30_000,
});
