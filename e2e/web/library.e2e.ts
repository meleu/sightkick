import { Page, Route } from '@playwright/test';
import {
  ALLOW_ANY_ORIGIN,
  EnchorChart,
  expect,
  fakeEnchor,
  Press,
  PUPPETS,
  ROXANNE,
  SNG_URLS,
  sngFile,
  songRow,
  test,
} from './support';

async function startDownload(page: Page, press: Press, chart: EnchorChart) {
  await press(page.getByTestId('mode-online'));
  await press(songRow(page, chart).getByTestId('download-button'));
}

async function download(page: Page, press: Press, chart: EnchorChart) {
  await startDownload(page, press, chart);
  await expect(
    songRow(page, chart).getByTestId('downloaded-indicator'),
  ).toBeVisible();
}

test('downloads a Song into a Library that survives a reload', async ({
  page,
  press,
}) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));

  const row = songRow(page, PUPPETS);

  await expect(row.getByText('Master of Puppets')).toBeVisible();
  await expect(row.getByText('Metallica')).toBeVisible();

  await page.reload();

  await expect(row.getByText('Master of Puppets')).toBeVisible();

  await press(page.getByTestId('mode-online'));

  await expect(row.getByTestId('downloaded-indicator')).toBeVisible();
});

test('shows the album cover and Tier of a downloaded Song', async ({
  page,
  press,
}) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));

  const row = songRow(page, PUPPETS);
  const cover = row.getByTestId('album-cover');

  await expect(row.getByText('4', { exact: true })).toBeVisible();
  await expect(cover).toHaveAttribute('src', /^blob:/);
  // The cover's own size, not the app icon's.
  await expect(cover).toHaveJSProperty('naturalWidth', 1);

  const url = await cover.getAttribute('src');

  await press(page.getByTestId('mode-online'));
  await expect(row.getByTestId('downloaded-indicator')).toBeVisible();

  // Released once the Library no longer shows it.
  expect(
    await page.evaluate(
      (src) =>
        fetch(src).then(
          () => 'served',
          () => 'released',
        ),
      url!,
    ),
  ).toBe('released');
});

test('lists a Song whose name song.ini does not read as text', async ({
  page,
  press,
}) => {
  await fakeEnchor(page);
  await page.route(SNG_URLS, (route) =>
    route.fulfill({
      headers: ALLOW_ANY_ORIGIN,
      body: sngFile({ ...PUPPETS, name: 'true' }),
    }),
  );
  await page.goto('./');
  await download(page, press, PUPPETS);
  await page.reload();

  await expect(songRow(page, PUPPETS).getByText('true')).toBeVisible();
});

test('keeps likes after a reload', async ({ page, press }) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));
  await press(songRow(page, PUPPETS).getByTestId('like-toggle'));
  await page.reload();
  await press(page.getByTestId('sort-trigger'));
  await press(page.getByTestId('sort-option-favorite'));

  // Roxanne was downloaded last, so only the like puts Puppets first.
  await expect(page.getByTestId(/^song-item-/)).toContainText([
    PUPPETS.name,
    ROXANNE.name,
  ]);
});

test('searches and sorts the Library', async ({ page, press }) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));

  const rows = page.getByTestId(/^song-item-/);

  await expect(rows).toContainText([ROXANNE.name, PUPPETS.name]);

  await press(page.getByTestId('sort-trigger'));
  await press(page.getByTestId('sort-option-name'));

  await expect(rows).toContainText([PUPPETS.name, ROXANNE.name]);

  await page.getByTestId('song-search').fill('police');

  await expect(rows).toContainText([ROXANNE.name]);
});

test('shows a download in progress, and drops it if the app is closed', async ({
  page,
  press,
}) => {
  await fakeEnchor(page);
  // Never answered.
  await page.route(SNG_URLS, () => {});
  await page.goto('./');
  await startDownload(page, press, PUPPETS);

  await expect(
    songRow(page, PUPPETS).getByTestId('downloading-indicator'),
  ).toBeVisible();

  await page.reload();

  await expect(page.getByText('Your Library is empty.')).toBeVisible();
});

const FAILURES = [
  {
    name: 'the connection is lost',
    respond: (route: Route) => route.abort(),
    message: /Check your internet connection and try again/,
  },
  {
    name: 'Enchor answers with an error',
    respond: (route: Route) =>
      route.fulfill({
        status: 503,
        headers: ALLOW_ANY_ORIGIN,
      }),
    message: /Enchor couldn't send the Song \(error 503\)/,
  },
  {
    name: 'the file is cut short',
    respond: (route: Route) =>
      route.fulfill({
        headers: ALLOW_ANY_ORIGIN,
        body: sngFile(PUPPETS).subarray(0, -10),
      }),
    message: /The file from Enchor is damaged/,
  },
  {
    name: 'the chart has no Drum part',
    respond: (route: Route) =>
      route.fulfill({
        headers: ALLOW_ANY_ORIGIN,
        body: sngFile(PUPPETS, 'not a chart'),
      }),
    message: /The file from Enchor is damaged/,
  },
];

FAILURES.forEach(({ name, respond, message }) => {
  test(`can try a download again after ${name}`, async ({ page, press }) => {
    await fakeEnchor(page);
    await page.route(SNG_URLS, respond, { times: 1 });
    await page.goto('./');
    await startDownload(page, press, PUPPETS);

    await expect(page.getByText('Download failed')).toBeVisible();
    await expect(page.getByText(message)).toBeVisible();

    await press(page.getByTestId('mode-local'));
    await expect(page.getByText('Your Library is empty.')).toBeVisible();

    await download(page, press, PUPPETS);
    await press(page.getByTestId('mode-local'));

    await expect(songRow(page, PUPPETS)).toBeVisible();
  });
});

test('asks the browser to protect what it stores', async ({ page, press }) => {
  await page.addInitScript(() => {
    navigator.storage.persist = async () => {
      document.documentElement.dataset.askedToPersist = 'true';

      return true;
    };
  });
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);

  await expect(page.locator('html')).toHaveAttribute(
    'data-asked-to-persist',
    'true',
  );
});
