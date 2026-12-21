import { readFileSync } from 'fs';
import path from 'path';
import { test, expect, Page } from '@playwright/test';
import { launchApp, Harness, restartApp } from './support';
import { toAssetUrl } from '../src/main/util';

let harness: Harness;
let page: Page;

// eslint-disable-next-line no-empty-pattern
test.afterEach(async ({}, testInfo) => {
  if (page && testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach('screenshot', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }

  await harness?.app.close();
});

test.describe('first run', () => {
  test('guides the user to select a library folder', async () => {
    harness = await launchApp({ seedLibrary: false });
    page = await harness.app.firstWindow();

    await expect(page.getByText('Pick a folder for your songs.')).toBeVisible();
    await expect(page.getByText('Select folder')).toBeVisible();
  });
});

test.describe('seeded library', () => {
  test('finds a song by normalized album and charter metadata', async () => {
    harness = await launchApp({ seedLibrary: true });
    page = await harness.app.firstWindow();

    await page.getByTestId('settings-trigger').click();
    await page.getByTestId('rescan-folder').click();

    const song = page.getByText('Master of Puppets').first();

    await expect(song).toBeVisible({ timeout: 30_000 });

    for (const query of ['metal masters', 'test charter']) {
      await page.getByTestId('song-search').fill(query);
      await expect(song).toBeVisible();
    }
  });

  test('scans the folder, lists the song, and renders real sheet music', async () => {
    harness = await launchApp({ seedLibrary: true });
    page = await harness.app.firstWindow();

    await expect(page.getByText('No songs in this folder.')).toBeVisible();

    await page.getByTestId('settings-trigger').click();
    await page.getByTestId('rescan-folder').click();

    const song = page.getByText('Master of Puppets').first();

    await expect(song).toBeVisible({ timeout: 30_000 });

    const albumUrl = toAssetUrl(
      path.join(harness.libraryDir, 'test-song', 'album.png'),
    );
    const fetched = await page.evaluate(async (url) => {
      const response = await fetch(url);

      return { ok: response.ok, size: (await response.blob()).size };
    }, albumUrl);

    expect(fetched.ok).toBe(true);
    expect(fetched.size).toBeGreaterThan(0);

    const cover = page.locator('img[src^="sightkick://"]').first();

    await expect(cover).toBeVisible();
    await expect
      .poll(
        async () => cover.evaluate((el: HTMLImageElement) => el.naturalWidth),
        { timeout: 10_000 },
      )
      .toBeGreaterThan(0);

    await song.click();

    await page.getByRole('button', { name: 'perform' }).click();

    const sheet = page.locator('svg').first();

    await expect(sheet).toBeVisible();
    await expect
      .poll(async () => page.locator('svg path').count(), { timeout: 30_000 })
      .toBeGreaterThan(0);
  });
});

test.describe('editing a Drum part', () => {
  test('keeps an edited Measure after a restart, without touching the chart', async () => {
    harness = await launchApp({ seedLibrary: true });
    page = await harness.app.firstWindow();

    const chartFile = path.join(harness.libraryDir, 'test-song', 'notes.chart');
    const chart = readFileSync(chartFile, 'utf8');
    const kicks = () => page.locator('.vf-note-kick');

    await page.getByTestId('settings-trigger').click();
    await page.getByTestId('rescan-folder').click();
    await page
      .getByText('Master of Puppets')
      .first()
      .click({ timeout: 30_000 });
    await page.getByRole('button', { name: 'practice' }).click();

    // The fixture's Expert Drum part has a kick on Beats 1 and 3 of each Measure.
    await expect(kicks()).toHaveCount(4, { timeout: 30_000 });

    await page.getByTestId('edit-toggle').click();
    await page.getByTestId('measure-overlay').first().click();
    await page
      .getByTestId('measure-grid-panel')
      .locator('[data-testid="grid-row"][data-drum="kick"]')
      .getByTestId('grid-step')
      .nth(2)
      .click();

    await expect(kicks()).toHaveCount(5);
    await expect
      .poll(() =>
        readFileSync(path.join(harness.userDataDir, 'config.json'), 'utf8'),
      )
      .toContain('editedDrumParts');

    harness = await restartApp(harness);
    page = await harness.app.firstWindow();

    await page
      .getByText('Master of Puppets')
      .first()
      .click({ timeout: 30_000 });
    await page.getByRole('button', { name: 'perform' }).click();

    await expect(kicks()).toHaveCount(5, { timeout: 30_000 });
    expect(readFileSync(chartFile, 'utf8')).toBe(chart);
  });
});
