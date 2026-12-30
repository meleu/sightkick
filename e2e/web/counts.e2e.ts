import { Page } from '@playwright/test';
import { downloadAndOpen, expect, PUPPETS, test } from './support';

const PORTRAIT = { width: 412, height: 839 };
/** Ticks from the start of each of the first Measures, all on the crash. */
const MEASURES = [
  // 16th triplets, the closest Counts there are.
  Array.from({ length: 24 }, (_, i) => i * 80),
  // Silent numbers on rests, and under a merged one.
  [0],
  // A fully silent Measure.
  [],
  // 32nds, which have the longest stems.
  Array.from({ length: 32 }, (_, i) => i * 60),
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
    const drawn = [...svgs]
      .flatMap((svg) => [...svg.querySelectorAll('path, rect, text')])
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

for (const [name, stemDirection] of [
  ['down', -1],
  ['up', 1],
] as const) {
  test(`shows Counts clear of everything else, with stems ${name}`, async ({
    page,
    press,
  }) => {
    await page.addInitScript((direction) => {
      window.localStorage.setItem('settings.showTempo', 'true');
      window.localStorage.setItem('settings.stemDirection', `${direction}`);
    }, stemDirection);
    await downloadAndOpen(page, press, PUPPETS, CHART);
    await expect(page.locator('.vf-count')).toHaveCount(0);

    await press(page.getByTestId('settings-trigger').last());
    await press(page.getByTestId('more-settings'));
    await press(page.getByTestId('setting-counts'));

    // 24 + 4 + 4 + 16 + 12 + 7 * 4
    await expect(page.locator('.vf-count')).toHaveCount(88);

    const { width, height } = page.viewportSize()!;

    for (const size of [{ width, height }, PORTRAIT]) {
      await page.setViewportSize(size);
      await expect
        .poll(async () =>
          (await countsOnScreen(page)).filter(({ over }) => over.length > 0),
        )
        .toEqual([]);
    }

    await page.reload();
    await expect(page.locator('.vf-count')).toHaveCount(88);
  });
}
