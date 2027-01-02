import { Page } from '@playwright/test';
import {
  drumChart,
  drumChartMeasureAt,
  downloadAndOpen,
  expect,
  PORTRAIT,
  openFromLibrary,
  openMoreSettings,
  presetSettings,
  PUPPETS,
  sliderSeconds,
  test,
} from './support';

const CHART = drumChart(
  Array.from({ length: 12 }, () => [0, 480, 960, 1440]),
  ['0 = E "lyric We"'],
);

/**
 * Has the page count the frames that show the new state of `control` before the
 * sheet music is replaced, and note when it is.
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

type Frames = Awaited<ReturnType<typeof watchFrames>>;

const expectRedrawn = (frames: Frames) =>
  expect.poll(() => frames.evaluate(({ isRedrawn }) => isRedrawn)).toBe(true);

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

/** Which Measure the playhead is in on the sheet music, and whether it can be seen. */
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

    return {
      measure: overlays.findIndex((overlay) => {
        const { left, right, top, bottom } = box(overlay);

        return x >= left && x < right && y >= top && y < bottom;
      }),
      isInView: y > box(sheet).top && y < box(sheet).bottom,
    };
  });
}

/** The playhead is in view, in the Measure being played. */
async function expectPlayheadInPlace(page: Page) {
  // Between two Measures, the slider and the playhead can be a frame apart.
  await expect(async () => {
    const playhead = await playheadOnSheet(page);

    expect(playhead).toEqual({
      measure: drumChartMeasureAt(await sliderSeconds(page)),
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
      await expectRedrawn(frames);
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
  // A row for each Measure and only a few rows in view, so that the playhead leaves
  // the screen when the rows above it change height.
  await page.setViewportSize({ ...PORTRAIT, height: 500 });
  // With tempos shown, rows are taller with stems up than with stems down.
  await presetSettings(page, { countIn: false, showTempo: true });
  await downloadAndOpen(page, press, PUPPETS, CHART);
  await press(page.getByTestId('play-toggle'));
  await expect.poll(() => sliderSeconds(page)).toBeGreaterThan(0);

  const slider = page.locator('.ant-slider').first();
  const { width, height } = (await slider.boundingBox())!;

  await press(slider, { position: { x: width * 0.7, y: height / 2 } });
  await expect.poll(() => sliderSeconds(page)).toBeGreaterThan(12);
  await openMoreSettings(page, press);
  await expectPlayheadInPlace(page);

  const frames = await watchFrames(page, 'stem-direction-up');

  await press(page.getByTestId('stem-direction-up'));
  await expectRedrawn(frames);

  const after = await playheadOnSheet(page);

  // At once, since the next Measure brings the playhead back into view anyway.
  expect(after.isInView).toBe(true);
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
