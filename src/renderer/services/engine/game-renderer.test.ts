import { describe, expect, it } from 'vitest';
import { Stave, StaveNote } from 'vexflow';
import { Measure, RenderData, RenderedNote } from '../../../chart-parser/types';
import { drumForKey } from '../../../chart-parser/kit';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { GameRenderer } from './game-renderer';
import { IsHit } from './types';

function svgEl(): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'path');

  el.style.fill = '';

  return el as SVGElement;
}

function staveNote(
  keys: string[],
  {
    isRest = false,
    heads = keys.length,
  }: { isRest?: boolean; heads?: number } = {},
): StaveNote {
  const noteHeads = Array.from({ length: heads }, () => {
    const el = svgEl();

    return { getSVGElement: () => el };
  });

  return {
    isRest: () => isRest,
    getKeys: () => keys,
    getAbsoluteX: () => 0,
    noteHeads,
  } as unknown as StaveNote;
}

function fakeStave(): Stave {
  return {
    getX: () => 0,
    getY: () => 10,
    getWidth: () => 100,
    getHeight: () => 40,
  } as unknown as Stave;
}

function rendered(tick: number, note: StaveNote): RenderedNote {
  return { tick, note, headDrums: note.getKeys().map(drumForKey) };
}

function measureData(
  startTick: number,
  endTick: number,
  notes: RenderedNote[],
): RenderData {
  return {
    stave: fakeStave(),
    measure: { startTick, endTick } as unknown as Measure,
    renderedNotes: notes,
    textsBelow: [],
    yOffset: 0,
    scale: 1,
  };
}

function div(): HTMLElement {
  return document.createElement('div');
}

function hasClass(note: StaveNote, cls: string, head = 0): boolean {
  return (
    note.noteHeads[head].getSVGElement() as SVGElement
  ).classList.contains(cls);
}

function uncolored(note: StaveNote, head = 0): boolean {
  return (
    !hasClass(note, 'vf-note-hit', head) &&
    !hasClass(note, 'vf-note-missed', head)
  );
}

interface SetupOptions {
  playheadStyle?: 'Cursor' | 'Measure';
  isHit?: IsHit;
  cursorEl?: HTMLElement;
  highlightEls?: (HTMLElement | undefined)[];
}

function setup(
  renderData: RenderData[],
  options: SetupOptions = {},
): GameRenderer {
  const {
    playheadStyle = 'Cursor',
    isHit = () => false,
    cursorEl,
    highlightEls = [],
  } = options;
  const view = new GameRenderer(isHit);

  view.setContext({
    drumPart: makeDrumPart(renderData.map((rd) => rd.measure)),
    renderData,
  });
  view.setSettings(playheadStyle);
  view.setRefs({ cursorEl, highlightEls });

  return view;
}

describe('GameRenderer', () => {
  it('moves the measure highlight forward as the tick crosses measures', () => {
    const a = div();
    const b = div();
    const view = setup(
      [
        measureData(0, 1920, [
          rendered(0, staveNote(['c/5'], { isRest: true })),
        ]),
        measureData(1920, 3840, [
          rendered(1920, staveNote(['c/5'], { isRest: true })),
        ]),
      ],
      { playheadStyle: 'Measure', highlightEls: [a, b] },
    );

    view.render(0, 480);

    expect(a.style.border).toContain('var(--color-accent-bright)');
    expect(b.style.border).toBe('');

    view.render(0, 2016);

    expect(b.style.border).toContain('var(--color-accent-bright)');
    expect(a.style.backgroundColor).toBe('');
  });

  it('updates the cursor position every frame within a measure', () => {
    const cursor = div();
    const view = setup(
      [
        measureData(0, 1920, [
          rendered(0, staveNote(['c/5'], { isRest: true })),
        ]),
      ],
      { cursorEl: cursor },
    );

    view.render(0.5, 480);
    expect(cursor.style.transform).toBe(
      'translate3d(25px, 10px, 0) translateX(-50%)',
    );

    view.render(1, 960);
    expect(cursor.style.transform).toBe(
      'translate3d(50px, 10px, 0) translateX(-50%)',
    );
  });

  it('marks the active note and clears the previous one on a crossing', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const view = setup([
      measureData(0, 1920, [rendered(0, n0), rendered(480, n1)]),
    ]);

    view.render(0, 0);
    expect(hasClass(n0, 'vf-note-active')).toBe(true);
    expect(hasClass(n1, 'vf-note-active')).toBe(false);

    view.render(0, 480);
    expect(hasClass(n1, 'vf-note-active')).toBe(true);
    expect(hasClass(n0, 'vf-note-active')).toBe(false);
  });

  it('flashes a hit class on the struck note head only for the matching Drum', () => {
    const note = staveNote(['c/5', 'g/5']);
    const view = setup([measureData(0, 1920, [rendered(0, note)])]);

    view.paintHit({ measureIdx: 0, noteIdx: 0 }, ['snare']);

    expect(hasClass(note, 'vf-note-pop', 0)).toBe(true);
    expect(hasClass(note, 'vf-note-pop', 1)).toBe(false);
  });

  it('flashes a miss class on a passed un-hit note', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const view = setup([
      measureData(0, 1920, [rendered(0, n0), rendered(480, n1)]),
    ]);

    view.render(0, 0);
    expect(hasClass(n0, 'vf-note-miss')).toBe(false);

    view.render(0, 480);
    expect(hasClass(n0, 'vf-note-miss')).toBe(true);
  });

  it('does not flash a miss on a note that was hit', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const isHit: IsHit = (tick, drum) => tick === 0 && drum === 'snare';
    const view = setup(
      [measureData(0, 1920, [rendered(0, n0), rendered(240, n1)])],
      { isHit },
    );

    view.render(0, 0);
    view.render(0, 240);

    expect(hasClass(n0, 'vf-note-miss')).toBe(false);
    expect(hasClass(n0, 'vf-note-hit')).toBe(true);
  });

  it('progress-colours notes before the active note', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const n2 = staveNote(['e/5']);
    const view = setup([
      measureData(0, 1920, [
        rendered(0, n0),
        rendered(240, n1),
        rendered(480, n2),
      ]),
    ]);

    view.render(0, 480);

    expect(hasClass(n0, 'vf-note-missed')).toBe(true);
    expect(hasClass(n1, 'vf-note-missed')).toBe(true);
    expect(uncolored(n2)).toBe(true);
  });

  it('clears colouring when the playhead is seeked backward', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const n2 = staveNote(['e/5']);
    const view = setup([
      measureData(0, 1920, [
        rendered(0, n0),
        rendered(240, n1),
        rendered(480, n2),
      ]),
    ]);

    view.render(0, 480);
    expect(hasClass(n0, 'vf-note-missed')).toBe(true);

    view.render(0, 0);
    expect(uncolored(n0)).toBe(true);
    expect(uncolored(n1)).toBe(true);
  });

  it('preserves hit colouring on the active note when seeked backward', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const isHit: IsHit = (tick, drum) => tick === 0 && drum === 'snare';
    const view = setup(
      [measureData(0, 1920, [rendered(0, n0), rendered(480, n1)])],
      { isHit },
    );

    view.render(0, 480);
    view.render(0, 0);

    expect(hasClass(n0, 'vf-note-hit')).toBe(true);
    expect(uncolored(n1)).toBe(true);
  });

  it('uses the isHit predicate to colour passed notes hit or missed', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const isHit: IsHit = (tick, drum) => tick === 0 && drum === 'snare';
    const view = setup(
      [measureData(0, 1920, [rendered(0, n0), rendered(240, n1)])],
      { isHit },
    );

    view.render(0, 240);

    expect(hasClass(n0, 'vf-note-hit')).toBe(true);
  });

  it('paints a struck note head only for the matching Drum', () => {
    const note = staveNote(['c/5', 'g/5']);
    const view = setup([measureData(0, 1920, [rendered(0, note)])], {});

    view.paintHit({ measureIdx: 0, noteIdx: 0 }, ['snare']);

    expect(hasClass(note, 'vf-note-hit', 0)).toBe(true);
    expect(uncolored(note, 1)).toBe(true);
  });

  it('clears colouring while the playhead sits on a note-head-less rest', () => {
    const n0 = staveNote(['c/5']);
    const n1 = staveNote(['d/5']);
    const rest = staveNote(['e/5'], { heads: 0 });
    const view = setup(
      [
        measureData(0, 1920, [
          rendered(0, n0),
          rendered(240, n1),
          rendered(480, rest),
        ]),
      ],
      {},
    );

    view.render(0, 240);
    expect(hasClass(n0, 'vf-note-missed')).toBe(true);

    view.render(0, 480);
    expect(uncolored(n0)).toBe(true);
  });

  describe('with something below the staff', () => {
    const textBelow = (startTick: number, endTick: number) => ({
      element: document.createElementNS('http://www.w3.org/2000/svg', 'g'),
      startTick,
      endTick,
    });
    const looks = (renderData: RenderData[]) =>
      renderData.flatMap(({ textsBelow }) =>
        textsBelow.map(({ element }) => element.getAttribute('class') ?? ''),
      );
    const twoMeasures = () =>
      [0, 1920].map((start) => ({
        ...measureData(start, start + 1920, [
          rendered(start, staveNote(['c/5'])),
        ]),
        textsBelow: [
          textBelow(start, start + 960),
          textBelow(start + 960, start + 1920),
        ],
      }));

    it('follows the playhead across Measures and back', () => {
      const music = twoMeasures();
      const view = setup(music);

      view.render(0, 1920);
      expect(looks(music)).toEqual([
        'vf-below-past',
        'vf-below-past',
        'vf-below-active',
        '',
      ]);

      view.render(0, 960);
      expect(looks(music)).toEqual([
        'vf-below-past',
        'vf-below-active',
        '',
        '',
      ]);

      view.reset();
      expect(looks(music)).toEqual(['', '', '', '']);
    });

    it('takes up the texts of a redrawn sheet', () => {
      const before = twoMeasures();
      const after = twoMeasures();
      const view = setup(before);

      view.render(0, 960);
      view.setContext({
        drumPart: makeDrumPart(after.map(({ measure }) => measure)),
        renderData: after,
      });
      view.render(0, 960);

      expect(looks(before)).toEqual(['', '', '', '']);
      expect(looks(after)).toEqual([
        'vf-below-past',
        'vf-below-active',
        '',
        '',
      ]);
    });

    it('looks the same whether Notes are hit or missed', () => {
      const played = (isHit: IsHit) => {
        const music = twoMeasures();
        const view = setup(music, { isHit });

        view.render(0, 0);

        if (isHit(0, 'snare')) {
          view.paintHit({ measureIdx: 0, noteIdx: 0 }, ['snare']);
        }

        const during = looks(music);

        view.render(0, 1920);

        return [during, looks(music)];
      };

      expect(played(() => true)).toEqual(played(() => false));
      expect(played(() => true)[0]).toEqual(['vf-below-active', '', '', '']);
    });
  });
});
