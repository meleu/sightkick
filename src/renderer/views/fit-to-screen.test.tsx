import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_CAPABILITIES, DESKTOP_CAPABILITIES } from '../capabilities';
import { MIN_READABLE_SCALE, PAPER_MARGIN } from '../components/SheetMusic';
import {
  FIVE_MEASURE_CHART,
  installScreenWidth,
  makeSong,
  setupSongView,
  type SongViewHarness,
} from './test-support';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** How much an element is shrunk or enlarged on screen, by CSS alone. */
function shownScale(el: HTMLElement): number {
  let scale = 1;

  for (let at: HTMLElement | null = el; at; at = at.parentElement) {
    scale *= Number(at.style.zoom || 1);
  }

  return scale;
}

/** The Measures of each row, counting from 1. */
function rows(): number[][] {
  const byTop = new Map<string, number[]>();

  screen.getAllByTestId('measure-overlay').forEach((overlay, index) => {
    const { top } = overlay.style;

    byTop.set(top, [...(byTop.get(top) ?? []), index + 1]);
  });

  return [...byTop.values()];
}

/** The width of each row of sheet music, before it is scaled as a whole. */
const rowWidths = () =>
  [...document.querySelectorAll('svg[viewBox]')]
    .filter((svg) => svg.querySelector('.vf-stave'))
    .map((svg) => Number(svg.getAttribute('width')));
/** Two Measures of 8/4: one of 128 kick and snare Notes, then one of eight. */
const DENSE_CHART = `[Song]
{
  Resolution = 192
}
[SyncTrack]
{
  0 = TS 8
  0 = B 120000
}
[ExpertDrums]
{
${Array.from({ length: 128 }, (_, i) => `  ${i * 12} = N ${i % 2} 0`).join(
  '\n',
)}
${Array.from({ length: 8 }, (_, i) => `  ${1536 + i * 192} = N 1 0`).join('\n')}
}
`;

async function openSong(
  width: number,
  {
    chart = FIVE_MEASURE_CHART,
    ...options
  }: Parameters<typeof setupSongView>[0] & { chart?: string } = {},
) {
  const { resize } = installScreenWidth(width);
  const view = setupSongView({
    capabilities: BROWSER_CAPABILITIES,
    settings: { countIn: false },
    ...options,
  });

  await view.loadSong(makeSong(), chart);

  return { ...view, resize };
}

describe('fitting the sheet music to the screen', () => {
  it('shrinks the sheet music to the width of the screen', async () => {
    const view = await openSong(1024);

    expect(rowWidths()).toEqual([1200, 1200, 1200]);
    // The paper is 1280 px wide with its margins.
    expect(shownScale(view.measureHighlights()[0])).toBeCloseTo(0.8);
  });

  it('is never larger than on desktop', async () => {
    const view = await openSong(2560);

    expect(rowWidths()).toEqual([1200, 1200, 1200]);
    expect(shownScale(view.measureHighlights()[0])).toBe(1);
  });

  it('holds fewer Measures per row instead of shrinking past the readable minimum', async () => {
    const view = await openSong(364);

    expect(rows()).toEqual([[1], [2], [3], [4], [5]]);
    expect(shownScale(view.measureHighlights()[0])).toBe(MIN_READABLE_SCALE);
    rowWidths().forEach((width) => {
      expect(
        (width + 2 * PAPER_MARGIN) * MIN_READABLE_SCALE,
      ).toBeLessThanOrEqual(364);
      expect((width + 2 * PAPER_MARGIN) * MIN_READABLE_SCALE).toBeGreaterThan(
        362,
      );
    });
  });

  it.each([364, 1280])(
    'shrinks only a Measure too dense for its row, on a %i px screen',
    async (width) => {
      const view = await openSong(width, { chart: DENSE_CHART });
      const [dense, sparse] = view.measureHighlights();
      const [denseRow, sparseRow] = rowWidths();

      expect(rows()).toEqual([[1], [2]]);
      expect(denseRow).toBe(sparseRow);
      expect(dense.style.width).toBe(sparse.style.width);
      expect(parseFloat(dense.style.width)).toBeCloseTo(denseRow + 10);
      expect(parseFloat(dense.style.height)).toBeLessThan(
        parseFloat(sparse.style.height),
      );
    },
  );

  it('keeps the playhead on the Notes of a Measure that shrinks further', async () => {
    const view = await openSong(364, { chart: DENSE_CHART });
    const [dense] = view.measureHighlights();
    const cursor = view.playheadCursor();
    const cursorX = () =>
      Number(/translate3d\(([\d.]+)px/.exec(cursor.style.transform)![1]);

    expect(cursor.style.height).toBe(dense.style.height);

    view.clickPlay();
    await waitFor(() => expect(view.startedSources()).not.toHaveLength(0));
    // Nearly at the end of the first Measure, which is four seconds long.
    await view.advancePlayback(3.95);

    const right = parseFloat(dense.style.left) + parseFloat(dense.style.width);

    expect(cursorX()).toBeLessThan(right);
    expect(cursorX()).toBeGreaterThan(right * 0.8);
  });

  it('applies the zoom on top of the fit', async () => {
    const view = await openSong(1024, { settings: { zoom: 1.5 } });

    expect(rowWidths()).toEqual([1200, 1200, 1200]);
    expect(shownScale(view.measureHighlights()[0])).toBeCloseTo(1.2);
  });

  it('fits again when the screen changes, keeping playback and the Loop', async () => {
    const view = await openSong(1024);

    fireEvent.mouseDown(view.measureHighlights()[1]);
    fireEvent.mouseEnter(view.measureHighlights()[2]);
    fireEvent.mouseUp(window);
    expect(screen.getByText('Measure 2 - 3')).toBeInTheDocument();
    view.clickPlay();
    await waitFor(() => expect(view.startedSources()).not.toHaveLength(0));

    const playing = view.startedSources();

    view.resize(364);
    await waitFor(() => expect(rows()).toHaveLength(5));

    expect(playing.filter(({ stopped }) => stopped)).toEqual([]);
    expect(view.playheadCursor().style.display).not.toBe('none');
    expect(screen.getByText('Measure 2 - 3')).toBeInTheDocument();
    expect(
      view.measureHighlights().map((el) => el.dataset.selected === 'true'),
    ).toEqual([false, true, true, false, false]);

    view.resize(1024);
    await waitFor(() => expect(rows()).toEqual([[1, 2], [3, 4], [5]]));
    expect(screen.getByText('Measure 2 - 3')).toBeInTheDocument();
  });

  /** Lays every Measure out of view by hand, as jsdom has no layout. */
  function scrollAway(view: SongViewHarness) {
    const sheet = view
      .measureHighlights()[0]
      .closest<HTMLElement>('.overflow-auto')!;

    sheet.style.overflowY = 'auto';
    Object.defineProperty(sheet, 'clientHeight', { value: 400 });
    Object.defineProperty(sheet, 'scrollHeight', { value: 1000 });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 500, 800, 150),
    );
    vi.spyOn(sheet, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 800, 400),
    );

    return vi.spyOn(Element.prototype, 'scrollIntoView');
  }

  it.each([900, 364])(
    'scrolls back to the playhead when the screen changes to %i px',
    async (width) => {
      const view = await openSong(1024);
      const scrolled = scrollAway(view);

      view.resize(width);
      await waitFor(() =>
        expect(scrolled.mock.contexts).toContain(view.measureHighlights()[0]),
      );
    },
  );

  it('stays on the open Measure when an edit moves Measures to other rows', async () => {
    // Two Measures only just fit in a row, unless one has a Beat full of Notes.
    const view = await openSong(416, {
      chart: FIVE_MEASURE_CHART.replace(
        '  3072 = N 1 0',
        // Its first Beat. The other three have a Note each.
        Array.from({ length: 16 }, (_, i) => `  ${3072 + i * 12} = N 1 0`).join(
          '\n',
        ),
      ),
    });

    expect(rows()).toEqual([[1, 2], [3, 4], [5]]);

    view.clickTestId('edit-toggle');
    fireEvent.click(view.measureHighlights()[4]);
    view.clickTestId('grid-copy-measure');
    fireEvent.click(view.measureHighlights()[3]);

    const scrolled = scrollAway(view);

    view.clickTestId('grid-paste-measure');

    expect(rows()).toEqual([[1, 2], [3], [4], [5]]);
    expect(scrolled.mock.contexts).not.toContain(view.measureHighlights()[0]);
  });

  it('keeps the 1200 px rows of the desktop app', async () => {
    const view = await openSong(364, { capabilities: DESKTOP_CAPABILITIES });

    expect(rowWidths()).toEqual([1200, 1200, 1200]);
    expect(shownScale(view.measureHighlights()[0])).toBe(1);
  });
});
