import { Page } from '@playwright/test';
import {
  cells,
  download,
  downloadAndOpen,
  editedBadge,
  expect,
  expectReady,
  kicks,
  NOTES_CHART,
  openMeasure,
  ORIGINAL_KICKS,
  Press,
  PUPPETS,
  removeDownload,
  serveSngFiles,
  sngFile,
  songRow,
  test,
} from './support';

const badge = (page: Page) => editedBadge(page, PUPPETS);
const grid = (page: Page, button: string) => page.getByTestId(`grid-${button}`);

/** Reloads the app in the Library and opens the Song again. */
async function reloadAndOpen(page: Page, press: Press) {
  await page.reload();
  await press(songRow(page, PUPPETS));
  await expectReady(page);
}

test('keeps an edited Measure after a reload', async ({ page, press }) => {
  await downloadAndOpen(page, press, PUPPETS);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS);

  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);

  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveText('Edited');

  await page.reload();
  await expect(badge(page)).toHaveText('Edited');

  await press(songRow(page, PUPPETS));
  await expectReady(page);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);

  // Removing the Note leaves the Measure as the Chart has it.
  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS);
  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveCount(0);
});

test('writes Articulations and switches the kick pedal by right-clicking', async ({
  page,
  press,
  hasTouch,
}) => {
  test.skip(hasTouch, 'Right-clicking takes a mouse');
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);

  const kick = cells(page, 'kick').first();
  const snare = cells(page, 'snare');

  await kick.click({ button: 'right' });
  await snare.nth(4).click({ button: 'right' });
  await page.getByRole('menuitemradio', { name: 'Accent' }).click();
  await snare.nth(5).click({ button: 'right' });
  await page.getByRole('menuitemradio', { name: 'Ghost' }).click();

  const expectWritten = async () => {
    await expect(kick.locator('[data-double-kick]')).toHaveCount(1);
    await expect(snare.nth(4).locator('[data-accent]')).toHaveCount(1);
    await expect(snare.nth(5).locator('[data-ghost]')).toHaveCount(1);
  };

  await expectWritten();
  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveText('Edited');
  await reloadAndOpen(page, press);
  await openMeasure(page, press, 0);
  await expectWritten();
});

test('changes the Subdivision, copies, pastes, undoes, redoes and reverts', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);

  await expect(cells(page, 'kick')).toHaveCount(16);
  await page.getByLabel('Beat 1 Subdivision').selectOption('6');
  await expect(cells(page, 'kick')).toHaveCount(18);
  await press(cells(page, 'kick').nth(1));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);

  await press(grid(page, 'copy-measure'));
  await press(grid(page, 'next-measure'));
  await press(grid(page, 'paste-measure'));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 2);

  await press(grid(page, 'undo'));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);
  await press(grid(page, 'redo'));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 2);

  await press(grid(page, 'revert-measure'));
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);

  await press(grid(page, 'revert-drum-part'));
  await press(
    page.getByRole('dialog').getByRole('button', { name: /revert/i }),
  );
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS);

  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveCount(0);
});

test('keeps Outdated edits without playing them until they are discarded', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));
  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveText('Edited');

  // The same Notes in a chart file that differs.
  await serveSngFiles(page, (chart) => sngFile(chart, `${NOTES_CHART}\n`));
  await removeDownload(page, press, PUPPETS);
  await download(page, press, PUPPETS);
  await press(page.getByTestId('mode-local'));
  await expect(badge(page)).toHaveText('Edited (outdated)');

  await press(songRow(page, PUPPETS));
  await expectReady(page);
  await expect(page.getByText('Your edits are outdated')).toBeVisible();
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS);

  // Opening the Song didn't drop them.
  await page.reload();
  await expectReady(page);
  await press(page.getByRole('button', { name: 'Discard edits' }));
  await expect(page.getByText('Your edits are outdated')).toHaveCount(0);

  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveCount(0);
  await page.reload();
  await expect(songRow(page, PUPPETS)).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
});

test('reports a failed save, and saves every edit with the next one', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  // Undone after it was accepted, as when the browser's storage is full.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;

    IDBObjectStore.prototype.put = function failOnce(value, key) {
      IDBObjectStore.prototype.put = put;

      const request = put.call(this, value, key);

      request.addEventListener('success', () => this.transaction.abort());

      return request;
    };
  });
  await openMeasure(page, press, 0);
  await press(cells(page, 'kick').nth(2));

  await expect(page.getByText("Couldn't save your edit")).toBeVisible();
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 1);

  await press(cells(page, 'kick').nth(3));
  await press(page.getByTestId('back-button'));
  await expect(badge(page)).toHaveText('Edited');
  await reloadAndOpen(page, press);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS + 2);
});
