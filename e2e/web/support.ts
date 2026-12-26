import { Locator, Page, test as base } from '@playwright/test';

interface EnchorChart {
  md5: string;
  name: string;
  artist: string;
  charter: string;
  diff_drums: number;
}

const ENCHOR_CHARTS: EnchorChart[] = [
  {
    md5: 'a'.repeat(32),
    name: 'Master of Puppets',
    artist: 'Metallica',
    charter: 'Test Charter',
    diff_drums: 4,
  },
  {
    md5: 'b'.repeat(32),
    name: 'Roxanne',
    artist: 'The Police',
    charter: 'Test Charter',
    diff_drums: 2,
  },
];

/** Answers Enchor's search with the charts whose name or artist match. */
export async function fakeEnchor(page: Page) {
  await page.route('https://api.enchor.us/search', async (route) => {
    const { search, page: resultsPage } = route.request().postDataJSON();
    const query = String(search).toLowerCase();
    const found = ENCHOR_CHARTS.filter(({ name, artist }) =>
      `${name} ${artist}`.toLowerCase().includes(query),
    );

    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { data: resultsPage === 1 ? found : [], found: found.length },
    });
  });
}

/** Presses something with the input the project uses: a finger or a mouse. */
type Press = (target: Locator) => Promise<void>;

export const test = base.extend<{ press: Press }>({
  press: async ({ hasTouch }, provide) => {
    await provide((target) => (hasTouch ? target.tap() : target.click()));
  },
});

export { expect } from '@playwright/test';
