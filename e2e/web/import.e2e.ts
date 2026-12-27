import { createHash } from 'crypto';
import { Page } from '@playwright/test';
import {
  answerDialog,
  cells,
  download,
  downloadAndOpen,
  EnchorChart,
  editedBadge,
  expect,
  exportPlayerData,
  fakeEnchor,
  importPlayerData,
  kicks,
  NOTES_CHART,
  openFromLibrary,
  openMeasure,
  ORIGINAL_KICKS,
  Press,
  PUPPETS,
  ROXANNE,
  songRow,
  test,
} from './support';

const note = (tick: number, drum: string) => ({
  tick,
  drum,
  accent: false,
  ghost: false,
  doubleKick: false,
  flam: false,
});
/** Edits that leave the first Measure with one kick, so one fewer than before. */
const ONE_KICK = {
  fingerprint: {
    chartHash: createHash('sha256').update(NOTES_CHART).digest('hex'),
    proDrums: true,
    fiveLaneDrums: false,
  },
  measures: { 0: [note(0, 'kick')] },
};
const exported = ({ name, artist }: EnchorChart, playerData: object) => ({
  name,
  artist,
  ...playerData,
});
const fileOf = (songs: Record<string, unknown>) => ({
  format: 'sightkick-player-data',
  version: 1,
  songs,
});
const isLiked = (page: Page, chart: EnchorChart) =>
  songRow(page, chart).getByTestId('like-toggle').locator('[data-prefix=fas]');

/** Adds a kick to the first Measure of a Song, and returns to the Library. */
async function addKick(page: Page, press: Press, chart: EnchorChart) {
  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);
  await press(page.getByTestId('back-button'));
  await expect(editedBadge(page, chart)).toHaveText('Edited');
}

const imported = (page: Page) => page.getByText('Player data imported');

test('warns before replacing edits, and changes nothing if cancelled', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await addKick(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));
  await press(songRow(page, ROXANNE).getByTestId('like-toggle'));

  const before = await exportPlayerData(page, press);
  const file = fileOf({
    [PUPPETS.md5]: exported(PUPPETS, {
      liked: true,
      editedDrumParts: { expert: ONE_KICK, hard: ONE_KICK },
    }),
  });
  const dialog = page.getByRole('dialog');

  await importPlayerData(page, press, file);
  // Its hard Drum part isn't edited yet, so nothing of it is replaced.
  await expect(dialog).toContainText('Replace 1 Edited Drum part?');
  await answerDialog(page, press, 'Cancel');
  expect(await exportPlayerData(page, press)).toEqual(before);

  await importPlayerData(page, press, file);
  await answerDialog(page, press, 'Replace');
  await expect(imported(page)).toBeVisible();
  await expect(isLiked(page, PUPPETS)).toBeVisible();

  // What the file doesn't cover is as it was.
  expect(await exportPlayerData(page, press)).toEqual(
    fileOf({ ...before.songs, ...file.songs }),
  );

  await press(page.getByTestId('settings-trigger'));
  await openFromLibrary(page, press, PUPPETS);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS - 1);
});

test('leaves the likes and Difficulties that the file has nothing on', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await addKick(page, press, PUPPETS);
  await press(songRow(page, PUPPETS).getByTestId('like-toggle'));

  const { songs } = await exportPlayerData(page, press);
  const before = songs[PUPPETS.md5];

  await importPlayerData(
    page,
    press,
    fileOf({
      [PUPPETS.md5]: exported(PUPPETS, { editedDrumParts: { easy: ONE_KICK } }),
    }),
  );
  // Nothing is replaced, so there is no warning.
  await expect(imported(page)).toBeVisible();
  expect(await exportPlayerData(page, press)).toEqual(
    fileOf({
      [PUPPETS.md5]: {
        ...before,
        editedDrumParts: { ...before.editedDrumParts, easy: ONE_KICK },
      },
    }),
  );
});

test('keeps edits waiting until their Song is downloaded', async ({
  page,
  press,
}) => {
  await fakeEnchor(page);
  await page.goto('./');

  const file = fileOf({
    [PUPPETS.md5]: exported(PUPPETS, {
      liked: true,
      editedDrumParts: { expert: ONE_KICK, hard: ONE_KICK },
    }),
    [ROXANNE.md5]: exported(ROXANNE, { editedDrumParts: { expert: ONE_KICK } }),
  });
  const waiting = page.getByTestId('waiting-edits');

  await importPlayerData(page, press, file);
  await expect(waiting).toContainText('3 Edited Drum parts are waiting');

  await page.reload();
  // Also with the Songs' names, though they were never in the Library.
  expect(await exportPlayerData(page, press)).toEqual(file);
  await expect(waiting).toContainText('3 Edited Drum parts are waiting');
  await press(page.getByTestId('settings-trigger'));

  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));
  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited');
  await expect(isLiked(page, PUPPETS)).toBeVisible();
  await press(page.getByTestId('settings-trigger'));
  await expect(waiting).toContainText('1 Edited Drum part is waiting');
  await press(page.getByTestId('settings-trigger'));

  await openFromLibrary(page, press, PUPPETS);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS - 1);
  await press(page.getByTestId('back-button'));

  await download(page, press, ROXANNE);
  await press(page.getByTestId('settings-trigger'));
  await expect(page.getByRole('button', { name: 'Discord' })).toBeVisible();
  await expect(waiting).toHaveCount(0);
});

test('treats edits made for another Chart as outdated', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await press(page.getByTestId('back-button'));

  const outdated = {
    ...ONE_KICK,
    fingerprint: { ...ONE_KICK.fingerprint, chartHash: '0'.repeat(64) },
  };

  await importPlayerData(
    page,
    press,
    fileOf({
      [PUPPETS.md5]: exported(PUPPETS, {
        editedDrumParts: { expert: outdated },
      }),
    }),
  );
  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited (outdated)');
  await press(page.getByTestId('settings-trigger'));
  await openFromLibrary(page, press, PUPPETS);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS);
  await press(page.getByTestId('back-button'));

  // The file also wins over edits that are outdated.
  await importPlayerData(
    page,
    press,
    fileOf({
      [PUPPETS.md5]: exported(PUPPETS, {
        editedDrumParts: { expert: ONE_KICK },
      }),
    }),
  );
  await answerDialog(page, press, 'Replace');
  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited');
});

const damagedPart = (part: object) =>
  fileOf({
    // Valid, and still not imported.
    [PUPPETS.md5]: exported(PUPPETS, { liked: true }),
    [ROXANNE.md5]: exported(ROXANNE, {
      editedDrumParts: { expert: { ...ONE_KICK, ...part } },
    }),
  });
const damagedNote = (change: object) =>
  damagedPart({ measures: { 0: [{ ...note(0, 'snare'), ...change }] } });
const damagedSong = (song: unknown) => fileOf({ [ROXANNE.md5]: song });
const NOT_OURS = "This isn't a SightKick Player data file";
const DAMAGED = 'This file is damaged';
const REJECTED: Record<string, [content: unknown, message: string][]> = {
  'that is something else or of an unknown version': [
    ['not JSON', NOT_OURS],
    ['null', NOT_OURS],
    [{ songs: {} }, NOT_OURS],
    [{ ...fileOf({}), version: 2 }, 'another version of SightKick'],
  ],
  'with an invalid Song': [
    [{ ...fileOf({}), songs: [] }, DAMAGED],
    [damagedSong(null), DAMAGED],
    [damagedSong({ liked: true }), DAMAGED],
    [damagedSong(exported(ROXANNE, { liked: 'yes' })), DAMAGED],
    [
      damagedSong(exported(ROXANNE, { editedDrumParts: { brutal: ONE_KICK } })),
      DAMAGED,
    ],
  ],
  'with invalid edits': [
    [damagedPart({ fingerprint: { chartHash: 'abc' } }), DAMAGED],
    [damagedPart({ measures: {} }), DAMAGED],
    [damagedPart({ measures: { first: [] } }), DAMAGED],
    [damagedPart({ measures: { 0: 'kick' } }), DAMAGED],
    [damagedNote({ tick: -1 }), DAMAGED],
    [damagedNote({ drum: 'cowbell' }), DAMAGED],
    [damagedNote({ accent: undefined }), DAMAGED],
    [damagedNote({ doubleKick: true }), DAMAGED],
  ],
};

for (const [kind, files] of Object.entries(REJECTED)) {
  test(`rejects a file ${kind}, changing nothing`, async ({ page, press }) => {
    await downloadAndOpen(page, press, PUPPETS);
    await addKick(page, press, PUPPETS);

    const before = await exportPlayerData(page, press);
    const notice = page.locator('.ant-notification-notice');

    for (const [content, message] of files) {
      await importPlayerData(page, press, content);
      await expect(notice).toContainText(message);
      await expect(notice).toContainText('Nothing was changed');
      await notice.locator('.ant-notification-notice-close').click();
      await expect(notice).toHaveCount(0);
      // Dismissing it also closes the settings, as any press outside them does.
      await expect(page.getByRole('button', { name: 'Discord' })).toBeHidden();
    }

    expect(await exportPlayerData(page, press)).toEqual(before);
  });
}
