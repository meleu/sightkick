import { Locator, Page } from '@playwright/test';
import {
  downloadAndOpen,
  expect,
  expectReady,
  Press,
  PUPPETS,
  songRow,
  test,
  TONES,
} from './support';

declare global {
  interface Window {
    /** Hears everything the app sends to the speakers. */
    speakers?: AnalyserNode;
  }
}

async function listenToSpeakers(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (
      this: AudioNode,
      target: AudioNode,
    ) => AudioNode;

    AudioNode.prototype.connect = function connectAndListen(
      this: AudioNode,
      target: AudioNode,
    ) {
      if (target === this.context.destination) {
        if (window.speakers?.context !== this.context) {
          window.speakers = this.context.createAnalyser();
          window.speakers.fftSize = 8192;
        }

        connect.call(this, window.speakers);
      }

      return connect.call(this, target);
    } as typeof AudioNode.prototype.connect;
  });
}

/** The tones heard now, in Hz, out of every pitch a Song could be shifted to. */
function heardTones(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const { speakers } = window;

    if (!speakers || speakers.context.state !== 'running') {
      return [];
    }

    const levels = new Float32Array(speakers.frequencyBinCount);
    const hzPerBin = speakers.context.sampleRate / speakers.fftSize;

    speakers.getFloatFrequencyData(levels);

    return [220, 440, 880, 1760].filter((tone) => {
      const bin = Math.round(tone / hzPerBin);

      return Math.max(...levels.subarray(bin - 2, bin + 3)) > -50;
    });
  });
}

/** Where the playhead is, from the time shown beside the slider. */
async function songSeconds(page: Page): Promise<number> {
  const shown = await page
    .getByText(/^\d+:\d\d$/)
    .first()
    .innerText();
  const [minutes, seconds] = shown.split(':').map(Number);

  return minutes * 60 + seconds;
}

/** How far the slider gets in about `ms`, in seconds of the Song. */
function measureProgress(page: Page, ms: number) {
  return page.evaluate(async (duration) => {
    const handle = document.querySelector('.ant-slider-handle')!;
    const position = () =>
      (parseFloat((handle as HTMLElement).style.left) / 100) * 24;
    const from = position();
    const start = performance.now();

    await new Promise((resolve) => {
      setTimeout(resolve, duration);
    });

    return {
      progress: position() - from,
      seconds: (performance.now() - start) / 1000,
    };
  }, ms);
}

/** Drags a finger up or down by `distance`, starting on `target`. */
async function dragFinger(page: Page, target: Locator, distance: number) {
  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const steps = 10;
  // Playwright can only tap, so the finger is moved through the browser itself.
  const browser = await page.context().newCDPSession(page);

  await browser.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });

  for (let step = 1; step <= steps; step++) {
    await browser.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + (distance * step) / steps }],
    });
  }

  await browser.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await browser.detach();
}

async function openSong(page: Page, press: Press) {
  await listenToSpeakers(page);
  await downloadAndOpen(page, press, PUPPETS);
}

test('opens a Song in Practice mode and plays its audio', async ({
  page,
  press,
}) => {
  await openSong(page, press);

  await expect(page.getByTestId('loop-toggle')).toBeVisible();
  await expect(page.getByTestId('edit-toggle')).toBeVisible();

  await press(page.getByTestId('play-toggle'));

  await expect.poll(() => heardTones(page)).toEqual([TONES.song, TONES.drums]);

  await press(page.getByTestId('play-toggle'));

  await expect.poll(() => heardTones(page)).toEqual([]);
});

test('returns to the Library with the Back button', async ({ page, press }) => {
  await openSong(page, press);
  await page.goBack();

  await expect(page.getByTestId('back-button')).toHaveCount(0);
  await expect(songRow(page, PUPPETS)).toBeVisible();

  // The app's own button goes back too, so the Song is ahead, not behind.
  await press(songRow(page, PUPPETS));
  await press(page.getByTestId('back-button'));
  await expect(page.getByTestId('back-button')).toHaveCount(0);
  await page.goForward();
  await expect(page.getByTestId('back-button')).toBeVisible();
});

test('opens the same Song after a reload', async ({ page, press }) => {
  await openSong(page, press);
  await page.reload();
  await expectReady(page);

  await press(page.getByTestId('back-button'));

  await expect(page.getByTestId('back-button')).toHaveCount(0);
  await expect(songRow(page, PUPPETS)).toBeVisible();
});

test('changes the speed while playing without changing the pitch', async ({
  page,
  press,
}) => {
  await openSong(page, press);
  await press(page.getByTestId('play-toggle'));
  await expect.poll(() => heardTones(page)).toEqual([TONES.song, TONES.drums]);

  const speed = page.getByRole('spinbutton');

  await speed.fill('0.5');
  await speed.press('Enter');
  await expect(speed).toHaveValue('0.5');
  // Past the audio scheduled at the old speed.
  await page.waitForTimeout(1000);

  const { progress, seconds } = await measureProgress(page, 3000);

  expect(progress / seconds).toBeGreaterThan(0.35);
  expect(progress / seconds).toBeLessThan(0.65);
  expect(await heardTones(page)).toEqual([TONES.song, TONES.drums]);
});

test('seeks while playing', async ({ page, press }) => {
  await openSong(page, press);
  await press(page.getByTestId('play-toggle'));
  await expect.poll(() => heardTones(page)).toEqual([TONES.song, TONES.drums]);

  const slider = page.locator('.ant-slider').first();
  const { width, height } = (await slider.boundingBox())!;

  // Wide enough to pick a passage with a finger.
  expect(width).toBeGreaterThan(200);

  const position = { x: width * 0.75, y: height / 2 };

  await press(slider, { position });

  await expect.poll(() => songSeconds(page)).toBeGreaterThanOrEqual(17);
  expect(await songSeconds(page)).toBeLessThan(22);
  await expect.poll(() => heardTones(page)).toEqual([TONES.song, TONES.drums]);
});

test('mutes one audio track, and remembers settings after a reload', async ({
  page,
  press,
}) => {
  await openSong(page, press);

  const settings = page.getByTestId('settings-trigger').last();

  await press(settings);
  await press(page.getByTestId('mute-drums'));
  await press(page.getByTestId('more-settings'));
  await press(page.getByTestId('setting-count-in'));
  await expect(page.getByTestId('setting-count-in')).not.toBeChecked();

  await page.reload();
  await expectReady(page);
  await press(page.getByTestId('play-toggle'));

  await expect.poll(() => heardTones(page)).toEqual([TONES.song]);

  await press(settings);
  await expect(page.getByTestId('mute-drums')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await press(page.getByTestId('more-settings'));
  await expect(page.getByTestId('setting-count-in')).not.toBeChecked();
});

test('chooses a Loop by dragging the mouse across Measures', async ({
  page,
  press,
  hasTouch,
}) => {
  test.skip(hasTouch, 'Loops are dragged with a mouse');
  await openSong(page, press);

  const measures = page.getByTestId('measure-overlay');

  await measures.nth(1).hover();
  await page.mouse.down();
  await measures.nth(2).hover();
  await page.mouse.up();

  await expect(page.locator('[data-selected=true]')).toHaveCount(2);

  await press(page.getByTestId('play-toggle'));

  // Measures are two seconds long, so the Loop is from 2 to 6 seconds.
  const poll = { intervals: [200], timeout: 10_000 };

  await expect.poll(() => songSeconds(page), poll).toBe(5);
  await expect.poll(() => songSeconds(page), poll).toBe(2);
});

test('chooses a Loop by tapping Measures, and scrolls by dragging a finger', async ({
  page,
  press,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'Loops are tapped with a finger');
  await openSong(page, press);

  const measures = page.getByTestId('measure-overlay');
  const loop = page.locator('[data-selected=true]');
  const loopedMeasures = () =>
    loop.evaluateAll((overlays) =>
      overlays.map((overlay) => Number(overlay.dataset.measureIndex) + 1),
    );

  await press(measures.nth(2));
  await expect.poll(loopedMeasures).toEqual([3]);

  const top = () =>
    measures.nth(2).evaluate((el) => el.getBoundingClientRect().top);
  const scrollByFinger = async () => {
    // Brings the Measure out from under anything that covers it.
    await measures.nth(2).tap({ trial: true });

    const before = await top();

    await dragFinger(page, measures.nth(2), -100);
    await expect.poll(top).toBeLessThan(before - 50);
  };

  await scrollByFinger();
  expect(await loopedMeasures()).toEqual([3]);

  await press(measures.nth(1));
  await expect.poll(loopedMeasures).toEqual([2, 3]);

  await scrollByFinger();
  expect(await loopedMeasures()).toEqual([2, 3]);

  await press(measures.nth(3));
  await expect.poll(loopedMeasures).toEqual([4]);
});

test('keeps the screen on while a Song is open', async ({ page, press }) => {
  await page.addInitScript(() => {
    const held = new Set<EventTarget>();
    const show = () => {
      document.documentElement.dataset.screenLocks = String(held.size);
    };

    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          const lock = Object.assign(new EventTarget(), {
            release: async () => {
              held.delete(lock);
              show();
              lock.dispatchEvent(new Event('release'));
            },
          });

          held.add(lock);
          show();

          return lock;
        },
      },
    });
    // What the browser does when the drummer leaves the app or returns to it.
    window.addEventListener('test-visibility', (event) => {
      const state = (event as CustomEvent<string>).detail;

      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: state,
      });

      if (state === 'hidden') {
        [...held].forEach((lock) =>
          (lock as unknown as WakeLockSentinel).release(),
        );
      }

      document.dispatchEvent(new Event('visibilitychange'));
    });
  });

  const setVisibility = (state: string) =>
    page.evaluate(
      (detail) =>
        window.dispatchEvent(new CustomEvent('test-visibility', { detail })),
      state,
    );
  const html = page.locator('html');

  await openSong(page, press);
  await press(page.getByTestId('play-toggle'));
  await expect(html).toHaveAttribute('data-screen-locks', '1');

  await setVisibility('hidden');
  await expect(html).toHaveAttribute('data-screen-locks', '0');
  await setVisibility('visible');
  await expect(html).toHaveAttribute('data-screen-locks', '1');

  await press(page.getByTestId('back-button'));
  await expect(html).toHaveAttribute('data-screen-locks', '0');
  await setVisibility('hidden');
  await setVisibility('visible');
  await expect(html).toHaveAttribute('data-screen-locks', '0');
});

test('releases the audio when the Song is closed', async ({ page, press }) => {
  await page.addInitScript(() => {
    const live = new Map<string, Blob>();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    const show = () => {
      // Album covers are the only other files served, and are 68 bytes or so.
      document.documentElement.dataset.servedAudio = String(
        [...live.values()].filter(({ size }) => size > 10_000).length,
      );
    };

    URL.createObjectURL = (file: Blob) => {
      const url = create(file);

      live.set(url, file);
      show();

      return url;
    };
    URL.revokeObjectURL = (url: string) => {
      revoke(url);
      live.delete(url);
      show();
    };
  });
  await openSong(page, press);
  await press(page.getByTestId('play-toggle'));
  await expect.poll(() => heardTones(page)).toEqual([TONES.song, TONES.drums]);

  const html = page.locator('html');

  await expect(html).toHaveAttribute('data-served-audio', '2');
  // The speed worker, which holds a copy of the audio.
  expect(page.workers()).toHaveLength(1);

  await press(page.getByTestId('back-button'));
  await expect(html).toHaveAttribute('data-served-audio', '0');
  await expect
    .poll(() => page.evaluate(() => window.speakers?.context.state))
    .toBe('closed');
  await expect.poll(() => page.workers().length).toBe(0);
});

test('goes to the Library when the Song at an address is not in it', async ({
  page,
}) => {
  await page.goto('./#/unknown?gameMode=practice');

  await expect(page.getByText("Couldn't open this song")).toBeVisible();
  await expect(page.getByText('Your Library is empty.')).toBeVisible();
  await expect(page.getByTestId('back-button')).toHaveCount(0);
});
