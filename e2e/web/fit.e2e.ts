import { Page } from '@playwright/test';
import {
  ALLOW_ANY_ORIGIN,
  download,
  expect,
  expectReady,
  fakeEnchor,
  Press,
  PUPPETS,
  SNG_URLS,
  sngFile,
  songRow,
  test,
} from './support';

const PORTRAIT = { width: 412, height: 839 };
const LANDSCAPE = { width: 863, height: 360 };
const COMPUTER = { width: 1440, height: 900 };
/** Twelve Measures of 4/4, where the third is too dense for a narrow row. */
const DENSE_CHART = `[Song]
{
  Resolution = 480
}
[SyncTrack]
{
  0 = TS 4
  0 = B 120000
}
[ExpertDrums]
{
${Array.from({ length: 12 }, (_, measure) => {
  const notes = measure === 2 ? 64 : 4;

  return Array.from(
    { length: notes },
    (__, i) => `  ${measure * 1920 + (i * 1920) / notes} = N ${i % 2} 0`,
  ).join('\n');
}).join('\n')}
}
`;

async function openDenseSong(page: Page, press: Press) {
  await fakeEnchor(page);
  await page.route(SNG_URLS, (route) =>
    route.fulfill({
      headers: ALLOW_ANY_ORIGIN,
      body: sngFile(PUPPETS, DENSE_CHART),
    }),
  );
  await page.goto('./');
  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));
  await press(songRow(page, PUPPETS));
  await expectReady(page);
}

/** What the drummer sees of the sheet music, in px of the screen. */
function sheetLayout(page: Page) {
  return page.evaluate(() => {
    const boxes = [
      ...document.querySelectorAll('[data-testid=measure-overlay]'),
    ].map((overlay) => overlay.getBoundingClientRect());
    const sheet = document
      .querySelector('[data-testid=measure-overlay]')!
      .closest('.overflow-auto')!;
    const heads = [...sheet.querySelectorAll('.vf-notehead')].map((head) =>
      head.getBoundingClientRect(),
    );
    const cursor = document
      .querySelector('[data-testid=playhead-cursor]')!
      .getBoundingClientRect();

    return {
      screenWidth: window.innerWidth,
      sideways: sheet.scrollWidth - sheet.clientWidth,
      rowsOfTwo: boxes.filter(({ top }, i) => top === boxes[i - 1]?.top).length,
      left: boxes[0].left,
      right: Math.max(...boxes.map(({ right }) => right)),
      /** How many note heads are drawn inside each Measure's highlight. */
      headsIn: boxes.map(
        (box) =>
          heads.filter((head) => {
            const x = head.x + head.width / 2;
            const y = head.y + head.height / 2;

            return (
              x > box.left && x < box.right && y > box.top && y < box.bottom
            );
          }).length,
      ),
      cursorToFirstNote: Math.abs(cursor.x + cursor.width / 2 - heads[0].x),
    };
  });
}

/** Notes in each Measure of the Song. */
const NOTES = [4, 4, 64, 4, 4, 4, 4, 4, 4, 4, 4, 4];

test('fits the sheet music to every screen size, lined up with its Notes', async ({
  page,
  press,
}) => {
  await openDenseSong(page, press);

  // The dense Measure always has a row of its own.
  for (const { size, rowsOfTwo } of [
    { size: LANDSCAPE, rowsOfTwo: 5 },
    { size: PORTRAIT, rowsOfTwo: 0 },
    { size: COMPUTER, rowsOfTwo: 5 },
  ]) {
    await page.setViewportSize(size);
    await expect
      .poll(async () => (await sheetLayout(page)).rowsOfTwo)
      .toBe(rowsOfTwo);
    await expect.poll(async () => (await sheetLayout(page)).sideways).toBe(0);

    const layout = await sheetLayout(page);

    // The page itself isn't wider than the screen either.
    expect(layout.screenWidth).toBe(size.width);
    expect(layout.left).toBeGreaterThan(0);
    expect(layout.right).toBeLessThan(size.width);
    expect(layout.headsIn).toEqual(NOTES);
    expect(layout.cursorToFirstNote).toBeLessThan(10);
  }
});

test('reaches both ends of the sheet music when zoomed in', async ({
  page,
  press,
}) => {
  await page.addInitScript(() =>
    window.localStorage.setItem('settings.zoom', '2'),
  );
  await openDenseSong(page, press);

  const { left, sideways } = await sheetLayout(page);

  expect(sideways).toBeGreaterThan(100);
  expect(left).toBeGreaterThan(0);
});

test('keeps playing the Loop when the device rotates', async ({
  page,
  press,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await openDenseSong(page, press);

  const measures = page.getByTestId('measure-overlay');

  await press(measures.nth(1));
  await expect(page.locator('[data-selected=true]')).toHaveCount(1);
  await press(page.getByTestId('play-toggle'));
  // The Loop is from 2 to 4 seconds.
  await expect(page.getByText('00:03')).toBeVisible();

  await page.setViewportSize(PORTRAIT);
  await expect.poll(async () => (await sheetLayout(page)).rowsOfTwo).toBe(0);
  await expect(page.locator('[data-selected=true]')).toHaveCount(1);
  await expect(measures.nth(1)).toHaveAttribute('data-selected', 'true');
  await expect(page.getByText('00:02')).toBeVisible();
  await expect(page.getByText('00:03')).toBeVisible();
});
