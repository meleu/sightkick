import { Page } from '@playwright/test';
import {
  drumChart,
  downloadAndOpen,
  expect,
  openFromLibrary,
  openMoreSettings,
  presetSettings,
  PUPPETS,
  test,
} from './support';

const CHART = drumChart(
  Array.from({ length: 12 }, () => [0, 480, 960, 1440]),
  ['0 = E "lyric We"'],
);

/**
 * Has the page note, for every frame until the sheet music is replaced, whether
 * `control` shows its new state in it.
 */
function watchFrames(page: Page, control: string) {
  return page.evaluateHandle((testId) => {
    const isOn = () => {
      const element = document.querySelector(`[data-testid="${testId}"]`)!;

      return (
        element.getAttribute('aria-checked') === 'true' ||
        element.classList.contains('ant-btn-primary')
      );
    };
    const drawing = document.querySelector('.vf-stavenote')!;
    const before = isOn();
    const watched = { framesWithNewState: 0, isRedrawn: false };
    // Resizes are reported after every animation frame callback and right before
    // the paint, so what the page has then is what the frame shows.
    const probe = document.createElement('div');

    probe.style.cssText = 'position: fixed; width: 1px; height: 1px';
    document.body.append(probe);

    const observer = new ResizeObserver(() => {
      if (!drawing.isConnected) {
        watched.isRedrawn = true;
        observer.disconnect();
        probe.remove();

        return;
      }

      if (isOn() !== before) {
        watched.framesWithNewState++;
      }

      requestAnimationFrame(() => {
        probe.style.width = probe.style.width === '1px' ? '2px' : '1px';
      });
    });

    observer.observe(probe);

    return watched;
  }, control);
}

/** Has the page list what antd animates, from now on. */
function watchAnimations(page: Page) {
  return page.evaluateHandle(() => {
    const animated: string[] = [];
    const note = (event: Event) => {
      const target = event.target as Element;
      const classes = target.getAttribute('class') ?? '';

      if (/\bant(-|icon)/.test(classes)) {
        const { animationName, propertyName } = event as AnimationEvent &
          TransitionEvent;

        animated.push(`${animationName ?? propertyName} of ${classes}`);
      }
    };

    document.addEventListener('transitionrun', note, true);
    document.addEventListener('animationstart', note, true);

    // The ripple of a pressed button is an element of its own.
    new MutationObserver((mutations) => {
      mutations.forEach(({ addedNodes }) =>
        addedNodes.forEach((node) => {
          if (node instanceof Element && node.matches('.ant-wave')) {
            animated.push('ripple');
          }
        }),
      );
    }).observe(document.body, { childList: true, subtree: true });

    return animated;
  });
}

/** Where the playhead is on the sheet music, and where the Song's time puts it. */
function playheadOnSheet(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element) => element.getBoundingClientRect();
    const overlays = [
      ...document.querySelectorAll('[data-testid=measure-overlay]'),
    ];
    const sheet = overlays[0].closest('.overflow-auto')!;
    const cursor = box(
      document.querySelector('[data-testid=playhead-cursor]')!,
    );
    const x = (cursor.left + cursor.right) / 2;
    const y = (cursor.top + cursor.bottom) / 2;
    const slider = document.querySelector<HTMLElement>('.ant-slider-handle')!;
    const seconds = (parseFloat(slider.style.left) / 100) * 24;
    // Each Measure of the chart is a beat per minute faster than the last.
    const ends = overlays.map((_, i) =>
      Array.from({ length: i + 1 }, (__, j) => 240 / (120 + j)).reduce(
        (sum, length) => sum + length,
      ),
    );

    return {
      measure: overlays.findIndex((overlay) => {
        const { left, right, top, bottom } = box(overlay);

        return x >= left && x < right && y >= top && y < bottom;
      }),
      playedMeasure: ends.findIndex((end) => seconds < end),
      scrollTop: sheet.scrollTop,
      isInView:
        cursor.top < box(sheet).bottom && cursor.bottom > box(sheet).top,
    };
  });
}

/** The playhead is in view, in the Measure being played. */
async function expectPlayheadInPlace(page: Page) {
  // Between two Measures, the slider and the playhead can be a frame apart.
  await expect(async () => {
    const { measure, playedMeasure, isInView } = await playheadOnSheet(page);

    expect({ measure, isInView }).toEqual({
      measure: playedMeasure,
      isInView: true,
    });
  }).toPass({ timeout: 1000 });
}

test('shows a changed setting before it redraws the sheet music', async ({
  page,
  press,
}) => {
  await downloadAndOpen(page, press, PUPPETS, CHART);
  await openMoreSettings(page, press);

  for (const control of [
    'setting-colors',
    'setting-tempo',
    'below-staff-counts',
    'stem-direction-up',
  ]) {
    await test.step(control, async () => {
      const frames = await watchFrames(page, control);

      await press(page.getByTestId(control));
      await expect
        .poll(() => frames.evaluate(({ isRedrawn }) => isRedrawn))
        .toBe(true);
      expect(
        await frames.evaluate(({ framesWithNewState }) => framesWithNewState),
      ).toBeGreaterThan(0);
    });
  }
});

test('draws a Song once when it opens, with the stored settings', async ({
  page,
  press,
}) => {
  await presetSettings(page, { belowStaff: 'counts', enableColors: false });
  await downloadAndOpen(page, press, PUPPETS, CHART);
  await page.goBack();
  await expect(page.locator('.vf-stavenote')).toHaveCount(0);

  const drawings = await page.evaluateHandle(() => {
    const firstNotes = new Set<Element>();

    new MutationObserver(() => {
      const firstNote = document.querySelector('.vf-stavenote');

      if (firstNote) {
        firstNotes.add(firstNote);
      }
    }).observe(document.body, { childList: true, subtree: true });

    return firstNotes;
  });

  await openFromLibrary(page, press, PUPPETS);
  // Longer than a redraw waits, and than the width of the screen takes to settle.
  await page.waitForTimeout(500);

  expect(await drawings.evaluate(({ size }) => size)).toBe(1);
  await expect(page.locator('.vf-count')).not.toHaveCount(0);
  await expect(page.locator('.vf-note-uncolored')).not.toHaveCount(0);
});

test('keeps playing at the playhead when a setting changes', async ({
  page,
  press,
}) => {
  // Low enough that the sheet music scrolls as it is played.
  await page.setViewportSize({ width: 863, height: 360 });
  await presetSettings(page, { countIn: false });
  await downloadAndOpen(page, press, PUPPETS, CHART);
  await press(page.getByTestId('play-toggle'));
  await expect
    .poll(async () => (await playheadOnSheet(page)).scrollTop, {
      timeout: 20_000,
    })
    .toBeGreaterThan(0);
  await openMoreSettings(page, press);

  const before = await playheadOnSheet(page);
  const frames = await watchFrames(page, 'setting-tempo');

  await press(page.getByTestId('setting-tempo'));
  await expect
    .poll(() => frames.evaluate(({ isRedrawn }) => isRedrawn))
    .toBe(true);

  const after = await playheadOnSheet(page);

  expect(after.scrollTop).toBeGreaterThanOrEqual(before.scrollTop);
  await expectPlayheadInPlace(page);
  await expect
    .poll(async () => (await playheadOnSheet(page)).measure, {
      timeout: 10_000,
    })
    .toBeGreaterThan(after.measure);
  await expectPlayheadInPlace(page);
});

test('animates no menu, switch or button', async ({ page, press }) => {
  await downloadAndOpen(page, press, PUPPETS, CHART);

  const animated = await watchAnimations(page);
  const settings = page.getByTestId('settings-trigger').last();

  await openMoreSettings(page, press);
  await press(page.getByTestId('setting-tempo'));
  await press(page.getByTestId('below-staff-counts'));
  await expect(page.locator('.vf-count')).not.toHaveCount(0);
  await press(settings);
  await expect(page.getByTestId('setting-tempo')).toBeHidden();

  expect(await animated.jsonValue()).toEqual([]);
});

test('still spins while something loads', async ({ page, press }) => {
  // Enchor never answers.
  await page.route('https://api.enchor.us/search', () => {});
  await page.goto('./');
  await press(page.getByTestId('mode-online'));

  const spinner = page.locator('.ant-spin');

  await expect(spinner).toBeVisible();

  const turns = await spinner.evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .map((animation) => animation.effect!.getComputedTiming())
      .filter(
        ({ duration, iterations }) =>
          Number(duration) >= 1000 && iterations === Infinity,
      ),
  );

  expect(turns).not.toEqual([]);
});
