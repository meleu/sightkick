import { Locator, Page } from '@playwright/test';
import {
  answerDialog,
  askToRemove,
  cells,
  downloadAndOpen,
  editedBadge,
  expect,
  exportPlayerData,
  importPlayerData,
  longPress,
  openMeasure,
  PUPPETS,
  songRow,
  test,
} from './support';

const LANDSCAPE = { width: 667, height: 375 };
const PORTRAIT = { width: 360, height: 640 };
const SIZES = {
  'a small smartphone in landscape': LANDSCAPE,
  'a smartphone in landscape': { width: 863, height: 360 },
  'a smartphone in portrait': PORTRAIT,
  'a tablet in portrait': { width: 768, height: 1024 },
  'a tablet in landscape': { width: 1024, height: 768 },
  'a computer': { width: 1440, height: 900 },
};
const songView = (page: Page) => page.locator('.ant-layout');
const popover = (page: Page) =>
  page.locator('.ant-popover:not(.ant-popover-hidden)');

/**
 * The controls inside `root` that the drummer can't get to: off the screen,
 * under something else, or shown only by scrolling sideways. Scrolling up and
 * down is fine.
 */
function outOfReach(root: Locator) {
  return root.evaluate((element) => {
    const controls = [
      ...element.querySelectorAll<HTMLElement>(
        'button, input, select, [role=button], [role=slider], [role=spinbutton]',
      ),
    ].filter((control) => control.getClientRects().length > 0);

    return controls
      .filter((control) => {
        control.scrollIntoView({ block: 'center', behavior: 'instant' });

        for (
          let parent = control.parentElement;
          parent;
          parent = parent.parentElement
        ) {
          const scrolls = getComputedStyle(parent).overflowY !== 'hidden';

          if (parent.scrollLeft > 0 || (parent.scrollTop > 0 && !scrolls)) {
            return true;
          }
        }

        const { left, right, top, bottom } = control.getBoundingClientRect();
        const hit = document.elementFromPoint(
          (left + right) / 2,
          (top + bottom) / 2,
        );

        return (
          left < 0 ||
          right > window.innerWidth ||
          top < 0 ||
          bottom > window.innerHeight ||
          !control.contains(hit)
        );
      })
      .map(
        (control) =>
          control.dataset.testid ??
          control.getAttribute('aria-label') ??
          control.outerHTML.slice(0, 120),
      );
  });
}

async function expectAllReachable(root: Locator, testIds: string[] = []) {
  for (const testId of testIds) {
    await expect(root.getByTestId(testId).first()).toBeVisible();
  }

  await expect.poll(() => outOfReach(root)).toEqual([]);
}

/** Which Measures can be seen whole, with nothing over them. */
function measuresInSight(page: Page) {
  return page.getByTestId('measure-overlay').evaluateAll((overlays) =>
    overlays.flatMap((overlay, index) => {
      const { left, right, top, bottom } = overlay.getBoundingClientRect();
      const inset = 3;
      const isShown = [left + inset, (left + right) / 2, right - inset].every(
        (x) =>
          [top + inset, (top + bottom) / 2, bottom - inset].every((y) => {
            const hit = document.elementFromPoint(x, y);

            // Neighbours overlap by a few px.
            return Boolean(hit?.closest('[data-testid=measure-overlay]'));
          }),
      );

      return isShown ? [index] : [];
    }),
  );
}

for (const [device, size] of Object.entries(SIZES)) {
  test.describe(`on ${device}`, () => {
    test.use({ viewport: size });

    test('reaches the conversions and their dialogs', async ({
      page,
      press,
    }) => {
      await page.goto('./');
      await downloadAndOpen(page, press, PUPPETS);
      await openMeasure(page, press, 6);

      const conversions = [
        'grid-convert-to-flams',
        'grid-convert-tom2-to-tom3',
      ];

      // With nothing to convert, the menu is at its largest: each item shows why.
      await press(page.getByTestId('grid-convert'));

      for (const conversion of conversions) {
        await expect(page.getByTestId(conversion)).toBeDisabled();
      }

      await expectAllReachable(page.getByRole('menu'), conversions);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);

      for (const drum of ['tom1', 'snare', 'tom2']) {
        const step = cells(page, drum).first();

        if ((await step.getAttribute('data-note')) === null) {
          await press(step);
        }
      }

      for (const conversion of conversions) {
        await press(page.getByTestId('grid-convert'));
        await expectAllReachable(page.getByRole('menu'), conversions);
        await press(page.getByTestId(conversion));
        await expectAllReachable(page.getByRole('dialog'));
        await press(page.getByRole('dialog').getByRole('button').first());
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
    });

    test('reaches every control', async ({ page, press, hasTouch }) => {
      await page.goto('./');
      await expect(
        page.getByRole('button', { name: 'Search Enchor' }),
      ).toBeVisible();
      await expectAllReachable(page.locator('#root'));

      await downloadAndOpen(page, press, PUPPETS);

      const header = [
        'back-button',
        'play-toggle',
        'loop-toggle',
        'edit-toggle',
        'settings-trigger',
      ];

      await expectAllReachable(songView(page), header);

      // Looping shows a card with a control of its own.
      await press(page.getByTestId('measure-overlay').nth(4));
      await expectAllReachable(songView(page), [...header, 'clear-loop']);
      await press(page.getByTestId('clear-loop'));
      await expect(page.getByTestId('clear-loop')).toHaveCount(0);

      await press(songView(page).getByTestId('settings-trigger'));
      await press(page.getByTestId('more-settings'));
      await expect(page.getByTestId('stem-direction-down')).toBeVisible();
      await expectAllReachable(popover(page), ['mute-Master', 'mute-Volume']);
      await press(songView(page).getByTestId('settings-trigger'));
      await expect(popover(page)).toHaveCount(0);

      await openMeasure(page, press, 6);
      await expectAllReachable(songView(page), [
        ...header,
        'grid-previous-measure',
        'grid-next-measure',
        'grid-copy-measure',
        'grid-paste-measure',
        'grid-undo',
        'grid-redo',
        'grid-revert-measure',
        'grid-convert',
        'grid-revert-drum-part',
        'grid-close',
        'grid-step',
      ]);

      const cell = page.getByTestId('grid-step').first();

      await (hasTouch
        ? longPress(page, cell)
        : cell.click({ button: 'right' }));
      await expectAllReachable(page.getByRole('menu'));
      await press(page.getByRole('menuitemradio', { name: 'Ghost' }));
      await press(page.getByTestId('grid-revert-drum-part'));
      await expectAllReachable(page.getByRole('dialog'));
      await press(page.getByRole('dialog').getByRole('button').first());
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await press(page.getByTestId('back-button'));
      await expect(songView(page)).toHaveCount(0);

      const library = page.locator('#root');
      const libraryControls = [
        'song-search',
        'difficulty-expert',
        'mode-local',
        'mode-online',
        'sort-trigger',
        'settings-trigger',
        'artist-link',
        'charter-link',
      ];

      await expectAllReachable(library, [
        ...libraryControls,
        'song-menu-trigger',
        'like-toggle',
      ]);

      for (const trigger of ['sort-trigger', 'settings-trigger']) {
        await press(page.getByTestId(trigger));
        await expect(popover(page)).toBeVisible();
        await expectAllReachable(popover(page));

        if (trigger === 'settings-trigger') {
          const confirmation = page.locator('.ant-popconfirm');

          await press(page.getByRole('button', { name: 'Already supported' }));
          await expectAllReachable(confirmation);
          await press(confirmation.getByRole('button', { name: 'Cancel' }));
        }

        await press(page.getByTestId(trigger));
        await expect(popover(page)).toHaveCount(0);
      }

      const dialog = await askToRemove(page, press, PUPPETS);

      await expectAllReachable(dialog);
      await press(dialog.getByRole('button', { name: 'Cancel' }));

      await press(page.getByTestId('mode-online'));
      await expect(page.getByTestId('download-button')).toHaveCount(1);
      await expectAllReachable(library, [
        ...libraryControls,
        'download-button',
      ]);

      // The page would be shown zoomed out if it were wider than the screen.
      expect(await page.evaluate(() => window.innerWidth)).toBe(size.width);
    });

    test('reaches the answers to the import warning', async ({
      page,
      press,
    }) => {
      await downloadAndOpen(page, press, PUPPETS);
      await openMeasure(page, press, 0);
      await press(cells(page, 'kick').nth(2));
      await press(page.getByTestId('back-button'));
      await expect(editedBadge(page, PUPPETS)).toHaveText('Edited');

      await importPlayerData(page, press, await exportPlayerData(page, press));

      const dialog = page.getByRole('dialog');

      await expect(dialog).toBeVisible();
      await expectAllReachable(dialog);
      await answerDialog(page, press, 'Cancel');
      await expectAllReachable(popover(page));
    });

    test('keeps the sheet music in sight', async ({ page, press }) => {
      test.skip(
        device === 'a computer',
        'There the Loop card and the reference float over the sheet music',
      );
      await downloadAndOpen(page, press, PUPPETS);

      // Enough to read ahead: two whole Measures, even with the Loop card.
      await press(page.getByTestId('measure-overlay').nth(6));
      await expect(page.getByTestId('clear-loop')).toBeVisible();
      await expect
        .poll(async () => (await measuresInSight(page)).length)
        .toBeGreaterThanOrEqual(2);

      await openMeasure(page, press, 6);
      await expect.poll(() => measuresInSight(page)).toContain(6);

      for (const index of [7, 8, 9]) {
        await press(page.getByTestId('grid-next-measure'));
        await expect.poll(() => measuresInSight(page)).toContain(index);
      }
    });
  });
}

test('keeps the Measure being edited in sight when the device rotates', async ({
  page,
  press,
}) => {
  await page.setViewportSize(PORTRAIT);
  await downloadAndOpen(page, press, PUPPETS);
  await openMeasure(page, press, 8);
  await expect.poll(() => measuresInSight(page)).toContain(8);

  for (const size of [LANDSCAPE, PORTRAIT]) {
    await page.setViewportSize(size);
    // Longer than the sheet music takes to be fitted again.
    await page.waitForTimeout(1000);
    await expect.poll(() => measuresInSight(page)).toContain(8);
  }
});

test('lays the screen out by its size, not by the kind of device', async ({
  page,
  press,
}) => {
  await page.setViewportSize(LANDSCAPE);
  await downloadAndOpen(page, press, PUPPETS);
  await expect(songRow(page, PUPPETS)).toHaveCount(1);

  const boxOf = async (testId: string) =>
    (await songView(page).getByTestId(testId).boundingBox())!;

  // Whichever input the project has, the header is the same.
  expect((await boxOf('settings-trigger')).y).toBeLessThan(20);
  expect((await boxOf('edit-toggle')).y).toBeLessThan(30);
});
