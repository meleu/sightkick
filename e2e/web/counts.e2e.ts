import { Page } from '@playwright/test';
import {
  downloadAndOpen,
  expect,
  openMoreSettings,
  PORTRAIT,
  PUPPETS,
  test,
} from './support';

/** Ticks from the start of each of the first Measures, all on the crash. */
const MEASURES = [
  // 16th triplets, the closest Counts there are.
  Array.from({ length: 24 }, (_, i) => i * 80),
  // Silent numbers on rests, and under a merged one.
  [0],
  // A fully silent Measure.
  [],
  // 64ths, which have the longest stems.
  Array.from({ length: 64 }, (_, i) => i * 30),
  // 8th triplets, with a tuplet number.
  Array.from({ length: 12 }, (_, i) => i * 160),
  ...Array.from({ length: 7 }, () => [0, 480, 960, 1440]),
];
const CHART = `[Song]
{
  Resolution = 480
}
[SyncTrack]
{
  0 = TS 4
${MEASURES.map((_, i) => `  ${i * 1920} = B ${120000 + i * 1000}`).join('\n')}
}
[ExpertDrums]
{
${MEASURES.flatMap((ticks, i) =>
  ticks.flatMap((tick) => [
    `  ${i * 1920 + tick} = N 4 0`,
    `  ${i * 1920 + tick} = N 68 0`,
  ]),
).join('\n')}
}
`;

/** Every Count, with whatever is drawn over it. */
function countsOnScreen(page: Page) {
  return page.evaluate(() => {
    const counts = [...document.querySelectorAll('.vf-count text')];
    const svgs = new Set(counts.map((count) => count.closest('svg')!));
    const title = document.querySelector('h1')!;
    const credits = title.nextElementSibling!;
    const drawn = [
      title,
      ...credits.children,
      ...[...svgs].flatMap((svg) => [
        ...svg.querySelectorAll('path, rect, text'),
      ]),
    ]
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 || box.height > 0);

    return counts.map((count) => {
      const box = count.getBoundingClientRect();

      return {
        text: count.textContent,
        over: drawn
          .filter(
            (other) =>
              other.element !== count &&
              other.box.left < box.right &&
              other.box.right > box.left &&
              other.box.top < box.bottom &&
              other.box.bottom > box.top,
          )
          .map(({ element }) => element.outerHTML),
      };
    });
  });
}

/** How many Counts the Measures have: 24 + 4 + 4 + 16 + 12 + 7 * 4. */
const COUNTS = 88;

async function expectNothingOverCounts(page: Page) {
  const counts = await countsOnScreen(page);

  expect(counts).toHaveLength(COUNTS);
  expect(counts.filter(({ over }) => over.length > 0)).toEqual([]);
}

/** How many rows the sheet music has. */
function rowCount(page: Page) {
  return page.evaluate(
    () =>
      new Set(
        [...document.querySelectorAll('.vf-count')].map((count) =>
          count.closest('svg'),
        ),
      ).size,
  );
}

for (const [name, stemDirection] of [
  ['down', -1],
  ['up', 1],
] as const) {
  test(`shows Counts clear of everything else, with stems ${name}`, async ({
    page,
    press,
  }) => {
    await page.addInitScript((direction) => {
      window.localStorage.setItem('settings.showCounts', 'true');
      window.localStorage.setItem('settings.showTempo', 'true');
      window.localStorage.setItem('settings.stemDirection', `${direction}`);
    }, stemDirection);
    await downloadAndOpen(page, press, PUPPETS, CHART);
    expect(await rowCount(page)).toBeLessThan(MEASURES.length);
    await expectNothingOverCounts(page);

    // Drawn again for the narrow screen, with a Measure in each row.
    await page.setViewportSize(PORTRAIT);
    await expect.poll(() => rowCount(page)).toBe(MEASURES.length);
    await expectNothingOverCounts(page);
  });
}

test('keeps showing Counts after a reload', async ({ page, press }) => {
  await downloadAndOpen(page, press, PUPPETS);
  await expect(page.locator('.vf-count')).toHaveCount(0);
  await openMoreSettings(page, press);
  await press(page.getByTestId('setting-counts'));
  await expect(page.locator('.vf-count')).not.toHaveCount(0);

  await page.reload();
  await expect(page.locator('.vf-count')).not.toHaveCount(0);
});
