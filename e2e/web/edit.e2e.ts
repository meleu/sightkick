import { Page } from '@playwright/test';
import {
  cells,
  download,
  downloadAndOpen,
  dragFinger,
  editedBadge,
  expect,
  expectReady,
  kicks,
  longPress,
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

test('writes Articulations and switches the kick pedal by long-pressing', async ({
  page,
  press,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'Long-pressing takes a finger');
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);

  const kick = cells(page, 'kick').first();
  const snare = cells(page, 'snare');
  const menu = page.getByRole('menu', { name: 'Articulation' });
  const snareNotes = snare.getByTestId('grid-note');
  const originalSnares = await snareNotes.count();

  // One long press switches the pedal once and keeps the Note.
  await longPress(page, kick);
  await expect(kick.locator('[data-double-kick]')).toHaveCount(1);
  await expect(menu).toHaveCount(0);

  // The menu stays open once the finger is lifted, and nothing was added.
  await longPress(page, snare.nth(5));
  await expect(menu).toBeVisible();

  const cellBox = (await snare.nth(5).boundingBox())!;
  const menuBox = (await menu.boundingBox())!;

  // It opens at the finger, moved up only as far as it takes to fit.
  expect(menuBox.x).toBeCloseTo(cellBox.x + cellBox.width / 2, 0);
  expect(menuBox.y).toBeLessThanOrEqual(cellBox.y + cellBox.height / 2 + 1);
  await expect(snareNotes).toHaveCount(originalSnares);
  await press(page.getByRole('menuitemradio', { name: 'Ghost' }));
  await expect(snare.nth(5).locator('[data-ghost]')).toHaveCount(1);

  // Tapping another Cell only closes the menu; the next tap adds a Note.
  await longPress(page, snare.nth(5));
  await expect(menu).toBeVisible();
  await press(snare.nth(7));
  await expect(menu).toHaveCount(0);
  await expect(snareNotes).toHaveCount(originalSnares + 1);
  await press(snare.nth(7));
  await expect(snareNotes).toHaveCount(originalSnares + 2);

  await press(page.getByTestId('back-button'));
  await reloadAndOpen(page, press);
  await openMeasure(page, press, 0);
  await expect(kick.locator('[data-double-kick]')).toHaveCount(1);
  await expect(snare.nth(5).locator('[data-ghost]')).toHaveCount(1);
});

test('scrolls the Grid with a finger without editing the Measure', async ({
  page,
  press,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'Scrolling by dragging takes a finger');
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);

  const panel = page.getByTestId('measure-grid-panel');
  const scrollTop = () => panel.evaluate((element) => element.scrollTop);
  const cell = cells(page, 'snare').nth(5);

  await cell.scrollIntoViewIfNeeded();

  const before = await scrollTop();

  await dragFinger(page, cell, -60, 1000);
  expect(await scrollTop()).toBeGreaterThan(before);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(cell.getByTestId('grid-note')).toHaveCount(0);
});

test('draws Cells and Off-grid Notes big enough for a finger', async ({
  page,
  press,
  hasTouch,
}) => {
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 0);

  const cell = cells(page, 'kick').nth(1);
  const height = (await cell.boundingBox())!.height;

  if (!hasTouch) {
    expect(height).toBe(24);

    return;
  }

  expect(height).toBeGreaterThanOrEqual(44);

  // The second of four Steps is on none of three, so its Note goes Off-grid.
  await press(cell);
  await page.getByLabel('Beat 1 Subdivision').selectOption('3');

  const offGrid = page.getByTestId('grid-off-grid-note');

  // Beside the dot, but close enough for a finger.
  await press(offGrid, { position: { x: 8, y: -10 } });
  await expect(offGrid).toHaveCount(0);
  await expect(kicks(page)).toHaveCount(ORIGINAL_KICKS);

  // Among the narrowest Cells, those beside an Off-grid Note can be tapped.
  await press(grid(page, 'undo'));

  const picker = page.getByLabel('Beat 1 Subdivision');
  const narrowest = await picker.locator('option').evaluateAll(
    (options) =>
      (options as HTMLOptionElement[])
        .map(({ value }) => Number(value))
        .filter((subdivision) => subdivision % 4 !== 0)
        .sort((a, b) => b - a)[0],
  );

  await picker.selectOption(String(narrowest));
  await expect(offGrid).toHaveCount(1);

  const dot = (await offGrid.boundingBox())!;
  const dotX = dot.x + dot.width / 2;
  const boxes = await Promise.all(
    (await cells(page, 'kick').all()).map((each) => each.boundingBox()),
  );
  const right = boxes.findIndex((box) => box!.x + box!.width / 2 > dotX);

  for (const [index, x] of [
    [right - 1, 1],
    [right, boxes[right]!.width - 1],
  ]) {
    await press(cells(page, 'kick').nth(index), { position: { x, y: 22 } });
    await expect(
      cells(page, 'kick').nth(index).getByTestId('grid-note'),
    ).toHaveCount(1);
  }

  await expect(offGrid).toHaveCount(1);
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
