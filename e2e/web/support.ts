import { readFileSync } from 'fs';
import { join } from 'path';
import { expect, Locator, Page, test as base } from '@playwright/test';
import { makeSng } from './sng';

export interface EnchorChart {
  md5: string;
  name: string;
  artist: string;
  charter: string;
  diff_drums: number;
}

export const PUPPETS: EnchorChart = {
  md5: 'a'.repeat(32),
  name: 'Master of Puppets',
  artist: 'Metallica',
  charter: 'Test Charter',
  diff_drums: 4,
};

export const ROXANNE: EnchorChart = {
  md5: 'b'.repeat(32),
  name: 'Roxanne',
  artist: 'The Police',
  charter: 'Test Charter',
  diff_drums: 2,
};

const ENCHOR_CHARTS = [PUPPETS, ROXANNE];

/** Where Enchor serves the `.sng` file of every Song. */
export const SNG_URLS = 'https://files.enchor.us/*.sng';

export const ALLOW_ANY_ORIGIN = { 'access-control-allow-origin': '*' };

const ALBUM_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const readFixture = (name: string) =>
  readFileSync(join(__dirname, 'fixtures', name));

/** Twelve Measures of 4/4 at 120 BPM, as long as the audio: 24 seconds. */
export const NOTES_CHART = `[Song]
{
  Resolution = 480
}
[SyncTrack]
{
  0 = TS 4
  0 = B 120000
}
[ExpertDrums]
{
${Array.from(
  { length: 48 },
  (_, beat) => `  ${beat * 480} = N ${beat % 2} 0`,
).join('\n')}
}
`;

/** The green pad, its cymbal mark and its accent. */
const ACCENTED_CRASH = [4, 68, 37];
const KICK = [0];

/**
 * Rhythms that reach low when played on the kick, with stems down, as the ticks
 * from the start of each Measure.
 */
export const LOW_KICKS = [
  // 64ths and 32nds, which have the longest stems.
  Array.from({ length: 64 }, (_, i) => i * 30),
  Array.from({ length: 32 }, (_, i) => i * 60),
  // Triplets of 32nds, 16ths and 8ths, with a tuplet number under the stems.
  [0, 40, 80, 480, 520, 560, 960, 1440],
  Array.from({ length: 24 }, (_, i) => i * 80),
  Array.from({ length: 12 }, (_, i) => i * 160),
];

/** The tempo of each Measure of a `drumChart`, in beats per minute. */
const drumChartTempo = (measure: number) => 120 + measure;

/** The Measure of a `drumChart` that is played `seconds` into the Song. */
export function drumChartMeasureAt(seconds: number) {
  let measure = 0;
  let end = 240 / drumChartTempo(0);

  while (end <= seconds) {
    measure++;
    end += 240 / drumChartTempo(measure);
  }

  return measure;
}

/**
 * A chart of 4/4 Measures with a new tempo in each, given the ticks from the start
 * of each one that have a Note. Every Note of `crashes` is an accented crash, which
 * reaches higher than anything else. Those of `kicks`, the Measures after them, are
 * kicks, which reach lower. `events` are lines such as `0 = E "lyric We"`.
 */
export function drumChart(
  crashes: number[][],
  events: string[] = [],
  kicks: number[][] = [],
) {
  const measures = [
    ...crashes.map((ticks) => ({ ticks, notes: ACCENTED_CRASH })),
    ...kicks.map((ticks) => ({ ticks, notes: KICK })),
  ];
  const section = (name: string, lines: string[]) =>
    `[${name}]\n{\n${lines.map((line) => `  ${line}\n`).join('')}}\n`;

  return [
    section('Song', ['Resolution = 480']),
    section('SyncTrack', [
      '0 = TS 4',
      ...measures.map((_, i) => `${i * 1920} = B ${drumChartTempo(i) * 1000}`),
    ]),
    section('Events', events),
    section(
      'ExpertDrums',
      measures.flatMap(({ ticks, notes }, i) =>
        ticks.flatMap((tick) =>
          notes.map((note) => `${i * 1920 + tick} = N ${note} 0`),
        ),
      ),
    ),
  ].join('');
}

/** A smartphone screen held upright, too narrow for two Measures in a row. */
export const PORTRAIT = { width: 412, height: 839 };

export const LANDSCAPE = { width: 863, height: 360 };

/** What each audio file of a Song holds: a steady tone, in Hz. */
export const TONES = { song: 440, drums: 880 };

/**
 * The `.sng` file Enchor has for a Song, with `notesChart` as its chart.
 * `otherFiles` are added to it, by name.
 */
export function sngFile(
  { name, artist, charter, diff_drums }: EnchorChart,
  notesChart = NOTES_CHART,
  otherFiles: Record<string, Buffer> = {},
) {
  return makeSng(
    {
      name,
      artist,
      charter,
      diff_drums: String(diff_drums),
      pro_drums: 'True',
    },
    {
      'notes.chart': Buffer.from(notesChart),
      'album.png': ALBUM_PNG,
      'song.opus': readFixture('song.opus'),
      'drums.opus': readFixture('drums.opus'),
      ...otherFiles,
    },
  );
}

/**
 * Answers Enchor's search with the Songs whose name or artist match, and serves
 * their files. A test can route `SNG_URLS` again to change how they arrive.
 */
export async function fakeEnchor(page: Page) {
  await page.route('https://api.enchor.us/search', async (route) => {
    const { search, page: resultsPage } = route.request().postDataJSON();
    const query = String(search).toLowerCase();
    const found = ENCHOR_CHARTS.filter(({ name, artist }) =>
      `${name} ${artist}`.toLowerCase().includes(query),
    );

    await route.fulfill({
      headers: ALLOW_ANY_ORIGIN,
      json: { data: resultsPage === 1 ? found : [], found: found.length },
    });
  });

  await serveSngFiles(page, (chart) => sngFile(chart));
}

/** Changes the file Enchor has for each Song. */
export async function serveSngFiles(
  page: Page,
  toFile: (chart: EnchorChart) => Buffer,
) {
  await page.route(SNG_URLS, async (route) => {
    const chart = ENCHOR_CHARTS.find(({ md5 }) =>
      route.request().url().endsWith(`/${md5}.sng`),
    );

    await route.fulfill(
      chart
        ? { headers: ALLOW_ANY_ORIGIN, body: toFile(chart) }
        : { headers: ALLOW_ANY_ORIGIN, status: 404 },
    );
  });
}

/** A Song's row, in the Library or in the search results. */
export function songRow(page: Page, { md5 }: EnchorChart): Locator {
  return page.getByTestId(`song-item-${md5}`);
}

/** Presses something with the input the project uses: a finger or a mouse. */
export type Press = (
  target: Locator,
  options?: { position: { x: number; y: number } },
) => Promise<void>;

export async function startDownload(
  page: Page,
  press: Press,
  chart: EnchorChart,
) {
  await press(page.getByTestId('mode-online'));
  await press(songRow(page, chart).getByTestId('download-button'));
}

export async function download(page: Page, press: Press, chart: EnchorChart) {
  await startDownload(page, press, chart);
  await expect(
    songRow(page, chart).getByTestId('downloaded-indicator'),
  ).toBeVisible();
}

/** Asks to remove a Song's download, which opens a confirmation. */
export async function askToRemove(
  page: Page,
  press: Press,
  chart: EnchorChart,
): Promise<Locator> {
  await press(songRow(page, chart).getByTestId('song-menu-trigger'));
  await press(page.getByRole('button', { name: 'Remove download' }));

  return page.getByRole('dialog');
}

/** Removes a Song's download from the Library. */
export async function removeDownload(
  page: Page,
  press: Press,
  chart: EnchorChart,
) {
  const dialog = await askToRemove(page, press, chart);

  await press(dialog.getByRole('button', { name: 'Remove' }));
  await expect(songRow(page, chart)).toHaveCount(0);
}

/** The sheet music is drawn and the audio decoded, so the Song can be played. */
export async function expectReady(page: Page, measures = 12) {
  await expect(page.getByTestId('measure-overlay')).toHaveCount(measures, {
    // A real Chart, with hundreds of Measures, takes seconds to draw.
    timeout: 20_000,
  });
  await expect(page.locator('.ant-btn-loading, .ant-spin')).toHaveCount(0);
}

/** Opens a Song from the Library. */
export async function openFromLibrary(
  page: Page,
  press: Press,
  chart: EnchorChart,
  measures?: number,
) {
  // On its cover, since the names in a row are links.
  await press(songRow(page, chart).getByTestId('album-cover'));
  await expectReady(page, measures);
}

/**
 * Downloads a Song and opens it from the Library. With a `notesChart`, that is its
 * chart, which has twelve Measures unless told otherwise.
 */
export async function downloadAndOpen(
  page: Page,
  press: Press,
  chart: EnchorChart,
  notesChart?: string,
  measures?: number,
) {
  await fakeEnchor(page);

  if (notesChart) {
    await serveSngFiles(page, (song) => sngFile(song, notesChart));
  }

  await page.goto('./');
  await download(page, press, chart);
  await press(page.getByTestId('mode-local'));
  await openFromLibrary(page, press, chart, measures);
}

/** Has the app start with these settings, given by their names in storage. */
export function presetSettings(page: Page, settings: Record<string, unknown>) {
  return page.addInitScript((values) => {
    Object.entries(values).forEach(([name, value]) => {
      window.localStorage.setItem(`settings.${name}`, JSON.stringify(value));
    });
  }, settings);
}

/**
 * Every text of the sheet music that `selector` finds, with whatever is drawn
 * over it, in any row or in the title and credits, and whether its row and the box
 * of a Measure hold it. Counts and Lyrics are measured
 * at rest, since the one at the playhead pulses and may briefly cover others.
 */
function textsOnSheet(page: Page, selector: string) {
  return page.evaluate((textSelector) => {
    const atRest = document.createElement('style');

    atRest.textContent = '.vf-count, .vf-lyric { animation: none !important; }';
    document.head.append(atRest);

    const svgs = [...document.querySelectorAll('svg:has(.vf-stavenote)')];
    const title = document.querySelector('h1')!;
    const credits = title.nextElementSibling!;
    const drawn = [
      title,
      ...credits.children,
      ...svgs.flatMap((svg) => [...svg.querySelectorAll('path, rect, text')]),
    ]
      .map((element) => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 || box.height > 0);
    const texts = [...document.querySelectorAll(textSelector)].map((text) => {
      const box = text.getBoundingClientRect();
      const row = text.closest('svg')!.getBoundingClientRect();
      const measures = [
        ...document.querySelectorAll('[data-testid="measure-overlay"]'),
      ].map((overlay) => overlay.getBoundingClientRect());
      const middle = (box.left + box.right) / 2;

      return {
        text: text.textContent,
        insideRow:
          box.left >= row.left - 1 &&
          box.right <= row.right + 1 &&
          box.top >= row.top &&
          box.bottom <= row.bottom,
        insideMeasure: measures.some(
          (measure) =>
            measure.left <= middle &&
            measure.right >= middle &&
            measure.top <= box.top &&
            // Text is measured in whole pixels.
            measure.bottom >= box.bottom - 1,
        ),
        over: drawn
          .filter(
            (other) =>
              other.element !== text &&
              other.box.left < box.right &&
              other.box.right > box.left &&
              other.box.top < box.bottom &&
              other.box.bottom > box.top,
          )
          .map(({ element }) => element.outerHTML),
      };
    });

    atRest.remove();

    return texts;
  }, selector);
}

/**
 * Checks that `selector` finds `count` texts on the sheet music, each inside its row
 * and Measure with nothing drawn over it, and gives them.
 */
export async function expectClearTexts(
  page: Page,
  selector: string,
  count: number,
) {
  const texts = await textsOnSheet(page, selector);

  expect(texts).toHaveLength(count);
  expect(
    texts.filter(
      ({ over, insideRow, insideMeasure }) =>
        over.length > 0 || !insideRow || !insideMeasure,
    ),
  ).toEqual([]);

  return texts;
}

/** How many rows the sheet music has. */
export function rowCount(page: Page) {
  return page.locator('svg:has(.vf-stavenote)').count();
}

/** How far into the Song the slider is, in seconds. Every Song lasts 24. */
export const sliderSeconds = (page: Page) =>
  page
    .locator('.ant-slider-handle')
    .first()
    .evaluate(
      (handle) => (parseFloat((handle as HTMLElement).style.left) / 100) * 24,
    );

/** Opens all the settings of an open Song. */
export async function openMoreSettings(page: Page, press: Press) {
  await press(page.getByTestId('settings-trigger').last());
  await press(page.getByTestId('more-settings'));
}

/** Opens the Library's settings, unless they are open. */
async function openSettings(page: Page, press: Press) {
  if (!(await page.getByRole('button', { name: 'Discord' }).isVisible())) {
    await press(page.getByTestId('settings-trigger'));
  }
}

/** Exports the Player data from the Library, and reads the one file it saves. */
export async function exportPlayerData(page: Page, press: Press) {
  const downloads: string[] = [];

  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  await openSettings(page, press);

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

/** Chooses a file with `content` to import, from the Library. */
export async function importPlayerData(
  page: Page,
  press: Press,
  content: unknown,
) {
  await openSettings(page, press);

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    press(page.getByRole('button', { name: 'Import Player data' })),
  ]);

  await chooser.setFiles({
    name: 'player-data.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      typeof content === 'string' ? content : JSON.stringify(content),
    ),
  });
}

/** Answers a confirmation. */
export async function answerDialog(page: Page, press: Press, answer: string) {
  const dialog = page.getByRole('dialog');

  await expect(dialog).toBeVisible();
  await press(dialog.getByRole('button', { name: answer }));
  await expect(dialog).toHaveCount(0);
}

declare global {
  interface Window {
    /** Hears everything the app sends to the speakers. */
    speakers?: AnalyserNode;
  }
}

/** Lets `heardTones` hear the app. Call it before opening the app. */
export async function listenToSpeakers(page: Page) {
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
export function heardTones(page: Page): Promise<number[]> {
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

/** Every Song's Original Drum part has a kick on Beats 1 and 3 of 12 Measures. */
export const ORIGINAL_KICKS = 24;

export const kicks = (page: Page) => page.locator('.vf-note-kick');

/** One Drum's Cells in the open Measure: four Beats of four Steps. */
export const cells = (page: Page, drum: string) =>
  page
    .getByTestId('measure-grid-panel')
    .locator(`[data-testid="grid-row"][data-drum="${drum}"]`)
    .getByTestId('grid-step');

/** Says that the drummer's edits are played, or that they are outdated. */
export const editedBadge = (page: Page, chart: EnchorChart) =>
  songRow(page, chart).getByTestId('edited-badge');

export async function openMeasure(page: Page, press: Press, index: number) {
  await press(page.getByTestId('edit-toggle'));
  await press(page.getByTestId('measure-overlay').nth(index));
  await expect(page.getByTestId('measure-grid-panel')).toBeVisible();
}

/** Puts a finger on the middle of `target`, does `whileDown`, and lifts it. */
async function withFinger(
  page: Page,
  target: Locator,
  whileDown: (moveBy: (distance: number) => Promise<void>) => Promise<void>,
) {
  await target.scrollIntoViewIfNeeded();

  const box = (await target.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  // Playwright can only tap, so the finger is moved through the browser itself.
  const browser = await page.context().newCDPSession(page);

  await browser.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });
  await whileDown(async (distance) => {
    await browser.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + distance }],
    });
  });
  await browser.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
  });
  await browser.detach();
}

/** Longer than the app waits for a long press. */
const HOLD_MS = 1000;

/** Holds a finger still on `target` for a long press. */
export const longPress = (page: Page, target: Locator) =>
  withFinger(page, target, () => page.waitForTimeout(HOLD_MS));

/**
 * Drags a finger up or down by `distance`, starting on `target`, and then
 * holds it for `holdMs`.
 */
export const dragFinger = (
  page: Page,
  target: Locator,
  distance: number,
  holdMs = 0,
) =>
  withFinger(page, target, async (moveBy) => {
    const steps = 10;

    for (let step = 1; step <= steps; step++) {
      await moveBy((distance * step) / steps);
    }

    await page.waitForTimeout(holdMs);
  });

export const test = base.extend<{ press: Press }>({
  press: async ({ hasTouch }, provide) => {
    await provide((target, options) =>
      hasTouch ? target.tap(options) : target.click(options),
    );
  },
});

export { expect };
