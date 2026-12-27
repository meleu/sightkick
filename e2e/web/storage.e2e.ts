import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  ALLOW_ANY_ORIGIN,
  download,
  expect,
  fakeEnchor,
  PUPPETS,
  removeDownload,
  ROXANNE,
  SNG_URLS,
  sngFile,
  songRow,
  startDownload,
  test as base,
} from './support';

const SONG_SIZE = 8_000_000;
/** Room for one Song, but not for two. */
const QUOTA = 12_000_000;
/**
 * Keeps the browser's storage on disk, as a drummer's browser does. The
 * in-memory storage tests usually get never frees the space of deleted files.
 */
const test = base.extend({
  context: async (
    {
      playwright,
      baseURL,
      viewport,
      hasTouch,
      isMobile,
      deviceScaleFactor,
      userAgent,
    },
    provide,
  ) => {
    const profile = await mkdtemp(join(tmpdir(), 'sightkick-e2e-'));
    const context = await playwright.chromium.launchPersistentContext(profile, {
      baseURL,
      viewport,
      hasTouch,
      isMobile,
      deviceScaleFactor,
      userAgent,
    });

    await provide(context);
    await context.close();
    await rm(profile, { recursive: true, force: true });
  },
});

test('stops a download that does not fit, until another is removed', async ({
  page,
  press,
  baseURL,
}) => {
  const devTools = await page.context().newCDPSession(page);

  // Before anything is stored, as the browser remembers how much room is left.
  await devTools.send('Storage.overrideQuotaForOrigin', {
    origin: new URL(baseURL!).origin,
    quotaSize: QUOTA,
  });
  await fakeEnchor(page);
  await page.route(SNG_URLS, (route) =>
    route.fulfill({
      headers: ALLOW_ANY_ORIGIN,
      body: sngFile(
        route.request().url().includes(PUPPETS.md5) ? PUPPETS : ROXANNE,
        undefined,
        { 'video.webm': Buffer.alloc(SONG_SIZE) },
      ),
    }),
  );
  await page.goto('./');
  await download(page, press, PUPPETS);
  await startDownload(page, press, ROXANNE);

  await expect(page.getByText('Download failed')).toBeVisible();
  await expect(page.getByText(/Remove download/)).toBeVisible();
  await expect(
    songRow(page, ROXANNE).getByTestId('download-button'),
  ).toBeVisible();

  // Nothing of it is left, and no Song was deleted to make room.
  await page.reload();
  await expect(songRow(page, PUPPETS)).toBeVisible();
  await expect(songRow(page, ROXANNE)).toHaveCount(0);

  await removeDownload(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));
  await expect(songRow(page, ROXANNE)).toBeVisible();
});
