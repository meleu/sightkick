import { readFileSync } from 'fs';
import { join } from 'path';
import { Page } from '@playwright/test';
import {
  crashChart,
  downloadAndOpen,
  expect,
  openMoreSettings,
  PORTRAIT,
  PUPPETS,
  rowCount,
  test,
  textsOnSheet,
} from './support';

const LYRIC = '.vf-lyric text';
/** Ticks from the start of each of the first Measures. */
const MEASURES = [
  Array.from({ length: 24 }, (_, i) => i * 80),
  // A fully silent Measure.
  [],
  // 64ths, which have the longest stems.
  Array.from({ length: 64 }, (_, i) => i * 30),
  // 8th triplets, with a tuplet number.
  Array.from({ length: 12 }, (_, i) => i * 160),
  ...Array.from({ length: 8 }, () => [0, 480, 960, 1440]),
];
/** Tall letters and ones that hang below the line, in every 8th of a Measure. */
const SYLLABLES = ['Why', '(joy)', 'ply-', 'ing', 'Gypsy', 'you', 'Édgy', 'by'];
const CHART = crashChart(
  MEASURES,
  MEASURES.flatMap((_, i) =>
    SYLLABLES.map(
      (syllable, j) => `${i * 1920 + j * 240} = E "lyric ${syllable}"`,
    ),
  ),
);
const PNEUMA = readFileSync(
  join(__dirname, '../../src/chart-parser/__fixtures__/charts/pneuma.chart'),
  'utf8',
);
const PNEUMA_MEASURES = 323;
/** Its 164 Lyrics, less 12 slides. */
const PNEUMA_LYRICS = 152;

async function expectClearLyrics(page: Page, count: number) {
  const lyrics = await textsOnSheet(page, LYRIC);

  expect(lyrics).toHaveLength(count);
  expect(
    lyrics.filter(({ over, insideRow }) => over.length > 0 || !insideRow),
  ).toEqual([]);

  return lyrics;
}

for (const [name, stemDirection] of [
  ['down', -1],
  ['up', 1],
] as const) {
  test(`shows Lyrics clear of everything else, with stems ${name}`, async ({
    page,
    press,
  }) => {
    await page.addInitScript((direction) => {
      window.localStorage.setItem('settings.aboveNotes', '"lyrics"');
      window.localStorage.setItem('settings.showTempo', 'true');
      window.localStorage.setItem('settings.stemDirection', `${direction}`);
    }, stemDirection);
    await downloadAndOpen(page, press, PUPPETS, CHART);
    await expect(page.locator('.vf-accent')).not.toHaveCount(0);
    expect(await rowCount(page)).toBeLessThan(MEASURES.length);
    await expectClearLyrics(page, MEASURES.length * SYLLABLES.length);

    // Drawn again for the narrow screen, with a Measure in each row.
    await page.setViewportSize(PORTRAIT);
    await expect.poll(() => rowCount(page)).toBe(MEASURES.length);
    await expectClearLyrics(page, MEASURES.length * SYLLABLES.length);
  });
}

test('shows the Lyrics of a real Chart on a narrow screen', async ({
  page,
  press,
}) => {
  await page.setViewportSize(PORTRAIT);
  await page.addInitScript(() => {
    window.localStorage.setItem('settings.aboveNotes', '"lyrics"');
  });
  await downloadAndOpen(page, press, PUPPETS, PNEUMA, PNEUMA_MEASURES);

  const lyrics = await expectClearLyrics(page, PNEUMA_LYRICS);

  // At the size of Counts: none had to shrink to fit.
  await expect(page.locator('.vf-lyric[font-size="11px"]')).toHaveCount(
    PNEUMA_LYRICS,
  );
  expect(lyrics.slice(0, 3).map(({ text }) => text)).toEqual([
    'We',
    'are',
    'spir-',
  ]);
});

test('chooses Lyrics instead of Counts, also after a reload', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS, CHART);
  await openMoreSettings(page, press);
  await press(page.getByTestId('above-notes-counts'));
  await expect(page.locator('.vf-count')).not.toHaveCount(0);
  await press(page.getByTestId('above-notes-lyrics'));
  await expect(page.locator('.vf-lyric')).not.toHaveCount(0);
  await expect(page.locator('.vf-count')).toHaveCount(0);

  await page.reload();
  await expect(page.locator('.vf-lyric')).not.toHaveCount(0);
  await expect(page.locator('.vf-count')).toHaveCount(0);
});
