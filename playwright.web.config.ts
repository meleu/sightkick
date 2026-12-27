import { defineConfig, devices } from '@playwright/test';

const PORT = 4180;
// The browser version is published under a project path, not at the root.
const SUB_PATH = '/sightkick/';

export default defineConfig({
  testDir: './e2e/web',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}${SUB_PATH}`,
    screenshot: 'only-on-failure',
    // Only the tests of installing and updating need the offline copy of the app.
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'computer',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    { name: 'smartphone', use: { ...devices['Pixel 7 landscape'] } },
  ],
  webServer: {
    command: `yarn vite preview --config web.vite.config.mts --base ${SUB_PATH} --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${SUB_PATH}`,
  },
});
