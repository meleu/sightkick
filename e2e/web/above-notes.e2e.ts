import { Page } from '@playwright/test';
import {
  crashChart,
  downloadAndOpen,
  expect,
  Press,
  PUPPETS,
  test,
} from './support';

/** One Note at the start, so the numbers after it are silent. */
const MEASURES = [
  [0],
  ...Array.from({ length: 11 }, () => [0, 480, 960, 1440]),
];
/** Nothing is sung from half a second in until the fourth Measure. */
const CHART = crashChart(MEASURES, [
  '0 = E "lyric We"',
  '480 = E "lyric are"',
  '5760 = E "lyric spir-"',
]);
const INK = 'the color of the Notes';
const GREY = 'rgb(160, 152, 144)';

async function open(page: Page, press: Press, aboveNotes: string) {
  await page.addInitScript((value) => {
    window.localStorage.setItem('settings.aboveNotes', JSON.stringify(value));
    window.localStorage.setItem('settings.countIn', 'false');
  }, aboveNotes);
  await downloadAndOpen(page, press, PUPPETS, CHART);
}

/**
 * Plays the Song until the `count`th thing that `selector` finds is grey, and
 * gives every look each of the first `count` had, in order.
 */
async function looksWhilePlaying(
  page: Page,
  press: Press,
  selector: string,
  count: number,
) {
  // Looks are read in every frame, so that none is missed between two polls.
  const watching = await page.evaluateHandle(
    ({ found, watched, ink, grey }) => {
      const elements = [...document.querySelectorAll(found)].slice(0, watched);
      const inkColor = elements[0].getAttribute('fill')!;
      const probe = document.createElement('i');

      probe.style.color = inkColor;
      document.body.append(probe);

      const inkFill = getComputedStyle(probe).color;

      probe.remove();

      const looks = elements.map((): string[] => []);
      const watch = () => {
        elements.forEach((element, i) => {
          const { animationName, opacity } = getComputedStyle(element);
          const { fill } = getComputedStyle(element.querySelector('text')!);
          const look = `${animationName}, ${
            fill === inkFill ? ink : fill
          }, ${opacity}`;

          if (looks[i].at(-1) !== look) {
            looks[i].push(look);
          }
        });

        if (!looks[watched - 1].at(-1)!.includes(grey)) {
          requestAnimationFrame(watch);
        }
      };

      watch();

      return { looks };
    },
    { found: selector, watched: count, ink: INK, grey: GREY },
  );

  await press(page.getByTestId('play-toggle'));
  await expect
    .poll(() => watching.evaluate(({ looks }) => looks.at(-1)!.at(-1)), {
      timeout: 15_000,
    })
    .toContain(GREY);

  return watching.evaluate(({ looks }) => looks);
}

test('makes Counts pulse and then turn grey, with silent numbers half-transparent', async ({
  page,
  press,
}) => {
  await open(page, press, 'counts');

  const silent = [
    `none, ${INK}, 0.5`,
    `sk-note-pulse, ${INK}, 0.5`,
    `none, ${GREY}, 0.5`,
  ];

  expect(await looksWhilePlaying(page, press, '.vf-count', 5)).toEqual([
    // The playhead is at the first one before the Song plays.
    [`sk-note-pulse, ${INK}, 1`, `none, ${GREY}, 1`],
    silent,
    silent,
    silent,
    [`none, ${INK}, 1`, `sk-note-pulse, ${INK}, 1`, `none, ${GREY}, 1`],
  ]);
});

test('makes Lyrics pulse and then turn grey, also before a long silence', async ({
  page,
  press,
}) => {
  await open(page, press, 'lyrics');

  expect(await looksWhilePlaying(page, press, '.vf-lyric', 2)).toEqual([
    [`sk-lyric-pulse, ${INK}, 1`, `none, ${GREY}, 1`],
    [`none, ${INK}, 1`, `sk-lyric-pulse, ${INK}, 1`, `none, ${GREY}, 1`],
  ]);
  await expect(page.locator('.vf-lyric').nth(2)).toHaveCSS(
    'animation-name',
    'none',
  );
});
