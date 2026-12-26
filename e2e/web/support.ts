import { Locator, Page, test as base } from '@playwright/test';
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
const NOTES_CHART = `[Song]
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
  0 = N 0 0
  480 = N 1 0
  960 = N 0 0
  1440 = N 1 0
}
`;

/** The `.sng` file Enchor has for a Song, with `notesChart` as its chart. */
export function sngFile(
  { name, artist, charter, diff_drums }: EnchorChart,
  notesChart = NOTES_CHART,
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
      'song.opus': Buffer.from('not decoded by these tests'),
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

  await page.route(SNG_URLS, async (route) => {
    const chart = ENCHOR_CHARTS.find(({ md5 }) =>
      route.request().url().endsWith(`/${md5}.sng`),
    );

    await route.fulfill(
      chart
        ? { headers: ALLOW_ANY_ORIGIN, body: sngFile(chart) }
        : { headers: ALLOW_ANY_ORIGIN, status: 404 },
    );
  });
}

/** A Song's row, in the Library or in the search results. */
export function songRow(page: Page, { md5 }: EnchorChart): Locator {
  return page.getByTestId(`song-item-${md5}`);
}

/** Presses something with the input the project uses: a finger or a mouse. */
export type Press = (target: Locator) => Promise<void>;

export const test = base.extend<{ press: Press }>({
  press: async ({ hasTouch }, provide) => {
    await provide((target) => (hasTouch ? target.tap() : target.click()));
  },
});

export { expect } from '@playwright/test';
