import {
  downloadAndOpen,
  drumChart,
  expect,
  expectClearTexts,
  LOW_KICKS,
  openMoreSettings,
  PORTRAIT,
  presetSettings,
  PUPPETS,
  rowCount,
  test,
} from './support';

const COUNT = '.vf-count text';
/** Ticks from the start of each of the first Measures. */
const CRASHES = [
  // 16th triplets, the closest Counts there are.
  Array.from({ length: 24 }, (_, i) => i * 80),
  // Silent numbers on rests, and under a merged one.
  [0],
  // A fully silent Measure.
  [],
  // 64ths, which have the longest stems.
  Array.from({ length: 64 }, (_, i) => i * 30),
  // 32nds, which are shrunk less on a narrow screen than the 64ths before them.
  Array.from({ length: 32 }, (_, i) => i * 60),
  // 8th triplets, with a tuplet number.
  Array.from({ length: 12 }, (_, i) => i * 160),
  ...Array.from({ length: 7 }, () => [0, 480, 960, 1440]),
];
const CHART = drumChart(CRASHES, [], LOW_KICKS);
const MEASURES = CRASHES.length + LOW_KICKS.length;
/**
 * How many Counts the Measures have: 24 + 4 + 4 + 16 + 16 + 12 + 7 * 4 for the crashes,
 * and 16 + 16 + 6 + 24 + 12 for the kicks.
 */
const COUNTS = 178;

for (const [name, stemDirection, showTempo] of [
  ['down', -1, true],
  ['up', 1, true],
  // Rows are lower then, and stems reach into the one before.
  ['up and no tempo marks', 1, false],
] as const) {
  test(`shows Counts clear of everything else, with stems ${name}`, async ({
    page,
    press,
  }) => {
    await presetSettings(page, {
      belowStaff: 'counts',
      showTempo,
      stemDirection,
    });
    await downloadAndOpen(page, press, PUPPETS, CHART, MEASURES);
    await expect(page.locator('.vf-accent')).not.toHaveCount(0);
    expect(await rowCount(page)).toBeLessThan(MEASURES);
    await expectClearTexts(page, COUNT, COUNTS);

    // Drawn again for the narrow screen, with a Measure in each row.
    await page.setViewportSize(PORTRAIT);
    await expect.poll(() => rowCount(page)).toBe(MEASURES);
    await expectClearTexts(page, COUNT, COUNTS);
  });
}

test('keeps showing Counts after a reload', async ({ page, press }) => {
  await downloadAndOpen(page, press, PUPPETS);
  await expect(page.locator('.vf-count')).toHaveCount(0);
  await openMoreSettings(page, press);
  await press(page.getByTestId('below-staff-counts'));
  await expect(page.locator('.vf-count')).not.toHaveCount(0);

  await page.reload();
  await expect(page.locator('.vf-count')).not.toHaveCount(0);
});
