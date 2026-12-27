import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { Page } from '@playwright/test';
import {
  cells,
  download,
  downloadAndOpen,
  editedBadge,
  expect,
  fakeEnchor,
  NOTES_CHART,
  openMeasure,
  Press,
  PUPPETS,
  removeDownload,
  ROXANNE,
  serveSngFiles,
  sngFile,
  songRow,
  test,
} from './support';

/** Exports the Player data from the Library, and reads the one file it saves. */
async function exportPlayerData(page: Page, press: Press) {
  const downloads: string[] = [];

  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await press(page.getByTestId('settings-trigger'));

  const [file] = await Promise.all([
    page.waitForEvent('download'),
    press(page.getByRole('button', { name: 'Export Player data' })),
  ]);
  const content = JSON.parse(readFileSync(await file.path(), 'utf8'));

  expect(downloads).toEqual([
    expect.stringMatching(/^sightkick-player-data-\d{4}-\d{2}-\d{2}\.json$/),
  ]);

  return content;
}

test('exports every like and edit, also of a removed download', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));
  await press(page.getByTestId('back-button'));
  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited');
  await press(songRow(page, PUPPETS).getByTestId('like-toggle'));

  // The same Notes in a chart file that differs, so the edits are outdated.
  await serveSngFiles(page, (chart) => sngFile(chart, `${NOTES_CHART}\n`));
  await removeDownload(page, press, PUPPETS);
  await download(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));
  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited (outdated)');
  await press(songRow(page, ROXANNE).getByTestId('like-toggle'));
  await removeDownload(page, press, PUPPETS);
  await page.reload();
  await expect(songRow(page, ROXANNE)).toBeVisible();

  const note = (tick: number, drum: string) =>
    expect.objectContaining({ tick, drum });

  // Exact, so that it holds nothing else, such as a Chart or audio.
  expect(await exportPlayerData(page, press)).toEqual({
    format: 'sightkick-player-data',
    version: 1,
    songs: {
      [PUPPETS.md5]: {
        name: 'Master of Puppets',
        artist: 'Metallica',
        liked: true,
        editedDrumParts: {
          expert: {
            fingerprint: {
              chartHash: createHash('sha256').update(NOTES_CHART).digest('hex'),
              proDrums: true,
              fiveLaneDrums: false,
            },
            measures: {
              0: [
                note(0, 'kick'),
                note(240, 'kick'),
                note(480, 'snare'),
                note(960, 'kick'),
                note(1440, 'snare'),
              ],
            },
          },
        },
      },
      [ROXANNE.md5]: { name: 'Roxanne', artist: 'The Police', liked: true },
    },
  });
});

test('exports no Song without a like or edits', async ({ page, press }) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));

  // Liked and then not.
  const like = songRow(page, PUPPETS).getByTestId('like-toggle');

  await press(like);
  await press(like);

  expect(await exportPlayerData(page, press)).toEqual({
    format: 'sightkick-player-data',
    version: 1,
    songs: {},
  });
});
