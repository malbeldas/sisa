// Tests de Playwright (tests/e2e/). El sitio se sirve desde web/ interceptando
// las pedidos del navegador, sin servidor ni red: ver tests/e2e/sitio.js.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests/e2e',
  reporter: process.env.CI ? 'github' : 'list',
  use: { browserName: 'chromium', trace: 'off' },
  projects: [
    { name: 'celular', use: { viewport: { width: 375, height: 812 } } },
    { name: 'escritorio', use: { viewport: { width: 1280, height: 900 } } },
  ],
});
