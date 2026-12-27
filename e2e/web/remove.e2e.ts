import {
  askToRemove,
  cells,
  download,
  downloadAndOpen,
  editedBadge,
  expect,
  expectReady,
  fakeEnchor,
  kicks,
  openMeasure,
  ORIGINAL_KICKS,
  PUPPETS,
  removeDownload,
  ROXANNE,
  songRow,
  test,
} from './support';

test('removes a download once confirmed, and can download it again', async ({
  page,
  press,
}) => {
  await fakeEnchor(page);
  await page.goto('./');
  await download(page, press, PUPPETS);
  await download(page, press, ROXANNE);
  await press(page.getByTestId('mode-local'));

  const dialog = await askToRemove(page, press, PUPPETS);

  await expect(dialog).toContainText(PUPPETS.name);
  await press(dialog.getByRole('button', { name: 'Cancel' }));
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(songRow(page, PUPPETS)).toBeVisible();

  await removeDownload(page, press, PUPPETS);
  await page.reload();
  await expect(songRow(page, ROXANNE)).toBeVisible();
  await expect(songRow(page, PUPPETS)).toHaveCount(0);

  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));
  await press(songRow(page, PUPPETS));
  await expectReady(page);
});

test('brings back the like and edits of a Song downloaded again', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);

  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);
  await press(page.getByTestId('back-button'));

  const row = songRow(page, PUPPETS);

  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited');
  await press(row.getByTestId('like-toggle'));
  await removeDownload(page, press, PUPPETS);
  await page.reload();
  await expect(page.getByText('Your Library is empty.')).toBeVisible();

  // Downloaded last, so only the like puts it first.
  await download(page, press, ROXANNE);
  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));
  await expect(editedBadge(page, PUPPETS)).toHaveText('Edited');
  await press(page.getByTestId('sort-trigger'));
  await press(page.getByTestId('sort-option-favorite'));
  await expect(page.getByTestId(/^song-item-/)).toContainText([
    PUPPETS.name,
    ROXANNE.name,
  ]);
  await page.keyboard.press('Escape');

  await press(row);
  await expectReady(page);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);
});
