import { Page } from '@playwright/test';
import { publishApp } from './publish';
import {
  download,
  expect,
  expectReady,
  fakeEnchor,
  heardTones,
  listenToSpeakers,
  openFromLibrary,
  PUPPETS,
  songRow,
  test,
  TONES,
} from './support';

test.use({ serviceWorkers: 'allow' });

/** The app has stored everything it needs to open without a connection. */
async function expectStoredForOffline(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
}

/** A new version is stored, but not in use yet. */
function isNewVersionStored(page: Page) {
  return page.evaluate(async () => {
    const [registration] = await navigator.serviceWorker.getRegistrations();

    return Boolean(registration.waiting);
  });
}

test('opens and plays a downloaded Song with no internet after one visit', async ({
  page,
  context,
  press,
}) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await expectStoredForOffline(page);
  await page.close();
  await context.setOffline(true);

  const offlinePage = await context.newPage();

  await listenToSpeakers(offlinePage);
  await offlinePage.goto('./');
  await expect(songRow(offlinePage, PUPPETS)).toBeVisible();
  await openFromLibrary(offlinePage, press, PUPPETS);
  await press(offlinePage.getByTestId('play-toggle'));

  await expect
    .poll(() => heardTones(offlinePage))
    .toEqual([TONES.song, TONES.drums]);

  // The address now names the Song.
  await offlinePage.reload();
  await expectReady(offlinePage);
});

test('can be installed with its own name, icon and window', async ({
  playwright,
  baseURL,
}) => {
  // The browser tests usually run in never says why an app can't be installed.
  const browser = await playwright.chromium.launch({ channel: 'chromium' });

  try {
    const page = await browser.newPage();

    await page.goto(baseURL!);

    const devTools = await page.context().newCDPSession(page);
    const { installabilityErrors } = await devTools.send(
      'Page.getInstallabilityErrors',
    );
    const { manifest } = await devTools.send('Page.getAppManifest');

    // Tests run in a private window. Nothing else stops it.
    expect(installabilityErrors.map(({ errorId }) => errorId)).toEqual([
      'in-incognito',
    ]);
    expect(manifest).toMatchObject({
      name: 'SightKick',
      display: 'kStandalone',
      startUrl: baseURL,
      scope: baseURL,
    });

    // An icon that can't be fetched is only noticed when the app is installed.
    for (const icon of manifest.icons!) {
      const response = await page.request.get(icon.url);

      expect(response.headers()['content-type']).toBe('image/png');
    }
  } finally {
    await browser.close();
  }
});

test('uses a new version the next time the app is opened', async ({
  page,
  context,
  press,
}) => {
  const site = await publishApp('First version');

  try {
    await listenToSpeakers(page);
    await fakeEnchor(page);
    await page.goto(site.url);
    await download(page, press, PUPPETS);
    await press(page.getByTestId('mode-local'));
    await press(songRow(page, PUPPETS).getByTestId('like-toggle'));
    await expectStoredForOffline(page);
    await openFromLibrary(page, press, PUPPETS);

    // The app was offline when the version came out, and is still open after.
    await context.setOffline(true);
    site.publish('Second version');
    await context.setOffline(false);
    await expect.poll(() => isNewVersionStored(page)).toBe(true);

    // The Song goes on in the version it was opened in, even after a reload.
    await press(page.getByTestId('play-toggle'));
    await expect
      .poll(() => heardTones(page))
      .toEqual([TONES.song, TONES.drums]);
    await page.reload();
    await expectReady(page);
    await expect(page).toHaveTitle('First version');

    // On the same site but outside the app, so it doesn't keep the app open.
    const nextPage = await context.newPage();

    await nextPage.goto(new URL('/', site.url).href);
    await page.close();
    await expect.poll(() => isNewVersionStored(nextPage)).toBe(false);
    await nextPage.goto(site.url);

    await expect(nextPage).toHaveTitle('Second version');
    await expect(songRow(nextPage, PUPPETS)).toBeVisible();
    await expect(
      songRow(nextPage, PUPPETS).getByTestId('like-toggle'),
    ).toHaveClass(/text-accent/);
  } finally {
    await site.close();
  }
});
