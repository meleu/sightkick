import React from 'react';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Stave, StaveNote } from 'vexflow';
import {
  BelowStaff,
  measureBox,
  packRows,
  renderMusic,
  SheetMusicOptions,
  StemDirection,
  TARGET_ROW_WIDTH,
} from './renderer';
import { DrumPart } from './drum-part';
import type { Lyric } from './lyrics';
import { makeDrumPart, snare } from './test-support';
import { Measure, DrawnNote, ParsedChart, RenderData } from './types';

beforeAll(() => {
  (
    globalThis.SVGElement.prototype as unknown as {
      getBBox: () => DOMRect;
    }
  ).getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;
});

function note(overrides: Partial<DrawnNote> = {}): DrawnNote {
  return {
    notes: ['c/5'],
    drums: ['snare'],
    duration: 'q',
    dots: 0,
    isRest: false,
    tick: 0,
    ...overrides,
  };
}

function measure(
  notes: DrawnNote[],
  overrides: Partial<Measure> = {},
): Measure {
  return {
    timeSig: [4, 4],
    sigChange: true,
    hasClef: true,
    isCompound: false,
    startTick: 0,
    endTick: 768,
    notes,
    tuplets: [],
    ...overrides,
  };
}

function song(measures: Measure[]): DrumPart {
  return makeDrumPart(measures, { resolution: 192 });
}

function ref(element: HTMLDivElement | null) {
  return { current: element } as React.RefObject<HTMLDivElement | null>;
}

const COLORS = { note: '#000000', stave: '#888888' };
const OPTIONS: SheetMusicOptions = {
  showBarNumbers: true,
  enableColors: false,
  showTempo: true,
  belowStaff: 'nothing',
  stemDirection: -1,
};

function render(
  target: React.RefObject<HTMLDivElement | null>,
  chart: DrumPart,
  options: Partial<SheetMusicOptions> = {},
  fitRowWidth?: number,
  lyrics: Lyric[] = [],
) {
  return renderMusic(
    target.current ?? undefined,
    chart,
    lyrics,
    COLORS,
    { ...OPTIONS, ...options },
    fitRowWidth,
  );
}

/** Every text drawn below the staff, with the ticks it starts and ends at. */
function timesBelow(data: RenderData[]) {
  return data.flatMap(({ textsBelow }) =>
    textsBelow.map(({ element, startTick, endTick }) => [
      element.textContent,
      startTick,
      endTick,
    ]),
  );
}

function container() {
  const div = document.createElement('div');

  document.body.appendChild(div);

  return div;
}

const quarters: DrawnNote[] = [0, 192, 384, 576].map((tick) =>
  note({ tick, duration: 'q' }),
);

function accentBounds(div: HTMLDivElement) {
  return Array.from(div.querySelectorAll('.vf-accent path')).map((path) => {
    const numbers = (
      path.getAttribute('d')?.match(/-?\d+(?:\.\d+)?/g) ?? []
    ).map(Number);
    const xs = numbers.filter((_, i) => i % 2 === 0);
    const ys = numbers.filter((_, i) => i % 2 === 1);

    return { left: Math.min(...xs), top: Math.min(...ys) };
  });
}

describe('renderMusic', () => {
  it('returns nothing when the element ref is empty', () => {
    expect(render(ref(null), song([measure(quarters)]))).toEqual([]);
  });

  it('renders an SVG into the element', () => {
    const div = container();

    render(ref(div), song([measure(quarters)]));

    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('returns one render entry per measure', () => {
    const div = container();
    const measures = [
      measure(quarters),
      measure([note({ notes: ['b/4'], duration: 'w', isRest: true })], {
        hasClef: false,
        sigChange: false,
      }),
    ];
    const data = render(ref(div), song(measures));

    expect(data).toHaveLength(2);
    expect(data[0].measure).toBe(measures[0]);
    expect(data[1].measure).toBe(measures[1]);
    expect(data[0].stave).toBeInstanceOf(Stave);
  });

  it('emits a rendered note for every note in a measure, ticks preserved', () => {
    const div = container();
    const notes = [
      note({ tick: 0 }),
      note({ tick: 96, duration: '8' }),
      note({ notes: ['b/4'], duration: 'q', isRest: true, tick: 288 }),
      note({ tick: 384, notes: ['f/4', 'c/5'] }),
    ];
    const data = render(ref(div), song([measure(notes)]));

    expect(data[0].renderedNotes).toHaveLength(notes.length);
    expect(data[0].renderedNotes.map((rn) => rn.tick)).toEqual([
      0, 96, 288, 384,
    ]);
  });

  it('names the Drum each drawn note head stands for', () => {
    const div = container();
    const notes = [
      note({
        tick: 0,
        notes: ['e/4', 'c/5', 'g/5/x2'],
        drums: ['kick', 'snare', 'hihat'],
      }),
      note({ notes: ['b/4'], drums: [], isRest: true, tick: 96 }),
    ];
    const data = render(ref(div), song([measure(notes)]));
    const [chord, rest] = data[0].renderedNotes;

    expect(chord.note.getKeys().map((_, i) => chord.headDrums[i])).toEqual([
      'kick',
      'snare',
      'hihat',
    ]);
    expect(rest.headDrums).toEqual([undefined]);
  });

  it('lays staves out two per row', () => {
    const div = container();
    const measures = [
      measure(quarters),
      measure(quarters, { hasClef: false, sigChange: false }),
      measure(quarters, { hasClef: false, sigChange: false }),
    ];
    const data = render(ref(div), song(measures));
    const ys = data.map((d) => d.stave.getYForLine(0));

    expect(data[0].stave.getX()).toBe(0);
    expect(data[1].stave.getX()).toBe(
      data[0].stave.getX() + data[0].stave.getWidth(),
    );
    expect(data[2].stave.getX()).toBe(0);
    expect(ys[0]).toBe(ys[1]);
    expect(data[0].yOffset).toBe(data[1].yOffset);
    expect(data[2].yOffset).toBeGreaterThan(data[0].yOffset);
  });

  it('justifies a row to the full width, splitting evenly between identical measures', () => {
    const div = container();
    const measures = [
      measure(quarters),
      measure(quarters, { hasClef: false, sigChange: false }),
    ];
    const data = render(ref(div), song(measures));

    expect(data[0].stave.getWidth()).toBe(data[1].stave.getWidth());
    expect(data[1].stave.getX() + data[1].stave.getWidth()).toBe(
      TARGET_ROW_WIDTH,
    );
  });

  it('wraps to a new row after two measures', () => {
    const div = container();
    const measures = Array.from({ length: 4 }, (_, i) =>
      measure(quarters, { hasClef: i === 0, sigChange: i === 0 }),
    );
    const data = render(ref(div), song(measures));

    expect(data[0].yOffset).toBe(data[1].yOffset);
    expect(data[2].yOffset).toBeGreaterThan(data[1].yOffset);
    expect(data[2].yOffset).toBe(data[3].yOffset);
    expect(data[2].stave.getX()).toBe(0);
  });

  it('colours note heads with the per-drum colour when enabled', () => {
    const div = container();

    render(ref(div), song([measure([note({ notes: ['c/5'] })])]), {
      enableColors: true,
    });

    expect(div.querySelector('.vf-notehead')!.classList).toContain(
      'vf-note-snare',
    );
  });

  it('does not colour note heads when colours are disabled', () => {
    const div = container();

    render(ref(div), song([measure([note({ notes: ['c/5'] })])]), {
      enableColors: false,
    });

    expect(div.querySelector('.vf-notehead')!.classList).toContain(
      'vf-note-uncolored',
    );
  });

  it('classes rests so they are excluded from the note-head outline', () => {
    const div = container();

    render(
      ref(div),
      song([
        measure([note({ notes: ['b/4'], duration: 'w', isRest: true })], {
          timeSig: [4, 4],
        }),
      ]),
      { enableColors: true },
    );

    const noteHead = div.querySelector('.vf-notehead')!;

    expect(noteHead.classList).toContain('vf-note-rest');
    expect(noteHead.classList).not.toContain('vf-note-uncolored');
  });

  it('renders bar numbers when requested and omits them otherwise', () => {
    const withNumbers = container();
    const withoutNumbers = container();

    render(ref(withNumbers), song([measure(quarters)]), {
      showBarNumbers: true,
    });
    render(ref(withoutNumbers), song([measure(quarters)]), {
      showBarNumbers: false,
    });

    const textOf = (div: HTMLDivElement) =>
      Array.from(div.querySelectorAll('svg text')).map((el) => el.textContent);

    expect(textOf(withNumbers)).toContain('1');
    expect(textOf(withoutNumbers)).not.toContain('1');
  });

  it('renders flam grace notes without dropping the main note', () => {
    const div = container();
    const notes = [
      note({ tick: 0, notes: ['c/5'], graceNotes: [['c/5']] }),
      note({ tick: 192, duration: 'q' }),
    ];
    const data = render(ref(div), song([measure(notes)]));

    expect(data[0].renderedNotes).toHaveLength(2);
    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('draws an accent only on an accented note', () => {
    const plain = container();
    const accented = container();

    render(ref(plain), song([measure([note({ notes: ['c/5'] })])]));
    render(
      ref(accented),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
    );

    expect(plain.querySelectorAll('.vf-accent')).toHaveLength(0);
    expect(accented.querySelectorAll('.vf-accent')).toHaveLength(1);
  });

  it('puts the accent of a lone note above the staff', () => {
    const div = container();
    const data = render(
      ref(div),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
    );

    expect(accentBounds(div)[0].top).toBeLessThan(data[0].stave.getYForLine(0));
  });

  it('draws a single accent above a fully accented chord', () => {
    const div = container();
    const data = render(
      ref(div),
      song([
        measure([
          note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5', 'g/5/x2'] }),
        ]),
      ]),
    );
    const accents = accentBounds(div);

    expect(accents).toHaveLength(1);
    expect(accents[0].top).toBeLessThan(data[0].stave.getYForLine(0));
  });

  it('puts a partially accented chord note to the right of its head', () => {
    const div = container();
    const data = render(
      ref(div),
      song([measure([note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5'] })])]),
    );
    const accents = accentBounds(div);
    const [noteHead] = data[0].renderedNotes;

    expect(accents).toHaveLength(1);
    expect(accents[0].top).toBeGreaterThan(data[0].stave.getYForLine(0));
    expect(accents[0].left).toBeGreaterThan(noteHead.note.getAbsoluteX());
  });

  it('classes a single-note accent like the note', () => {
    const div = container();

    render(
      ref(div),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
      { enableColors: true },
    );

    expect(div.querySelector('.vf-accent')!.classList).toContain(
      'vf-accent-snare',
    );
  });

  it('classes an accent as uncolored when colours are disabled', () => {
    const div = container();

    render(
      ref(div),
      song([measure([note({ notes: ['c/5'], accents: ['c/5'] })])]),
      { enableColors: false },
    );

    const accent = div.querySelector('.vf-accent')!;

    expect(accent.classList).toContain('vf-accent-uncolored');
    expect(accent.classList).not.toContain('vf-accent-snare');
  });

  it('classes a partial-chord accent like its note', () => {
    const div = container();

    render(
      ref(div),
      song([measure([note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5'] })])]),
      { enableColors: true },
    );

    expect(div.querySelector('.vf-accent')!.classList).toContain(
      'vf-accent-snare',
    );
  });

  it('classes a fully accented chord accent as uncolored, not a note colour', () => {
    const div = container();

    render(
      ref(div),
      song([
        measure([
          note({ notes: ['c/5', 'g/5/x2'], accents: ['c/5', 'g/5/x2'] }),
        ]),
      ]),
      { enableColors: true },
    );

    expect(div.querySelector('.vf-accent')!.classList).toContain(
      'vf-accent-uncolored',
    );
  });

  it('parenthesises a ghosted note head', () => {
    const plain = container();
    const ghosted = container();
    const pathCount = (div: HTMLDivElement) =>
      div.querySelectorAll('svg path').length;

    render(ref(plain), song([measure([note({ notes: ['c/5'] })])]));
    render(
      ref(ghosted),
      song([measure([note({ notes: ['c/5'], ghosts: ['c/5'] })])]),
    );

    expect(pathCount(ghosted)).toBeGreaterThan(pathCount(plain));
  });

  it('marks only the flagged head in a chord', () => {
    const div = container();
    const data = render(
      ref(div),
      song([measure([note({ notes: ['f/4', 'c/5'], accents: ['c/5'] })])]),
    );

    expect(data[0].renderedNotes).toHaveLength(1);
    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('renders a tuplet group spanning its notes', () => {
    const div = container();
    const tripletNotes = [0, 64, 128].map((tick) =>
      note({ tick, duration: '8', tupletId: 0 }),
    );
    const measures = [
      measure(tripletNotes, {
        tuplets: [{ id: 0, numNotes: 3, notesOccupied: 2 }],
      }),
    ];
    const data = render(ref(div), song(measures));

    expect(data[0].renderedNotes).toHaveLength(3);
    expect(div.querySelector('svg')).not.toBeNull();
  });

  it('renders real parser output end to end', () => {
    const div = container();
    const chart = {
      resolution: 192,
      timeSignatures: [],
      tempos: [],
      trackData: [
        {
          instrument: 'drums',
          difficulty: 'expert',
          noteEventGroups: [0, 96, 192, 384, 576].map((tick) => [
            { tick, type: 14, flags: 0, length: 0 },
          ]),
        },
      ],
    } as unknown as ParsedChart;
    const parser = DrumPart.fromChart(chart, false);
    const data = render(ref(div), parser);

    expect(data).toHaveLength(parser.measures.length);
    data.forEach((entry, index) => {
      expect(entry.renderedNotes).toHaveLength(
        parser.measures[index].notes.length,
      );
    });
  });
});

/** A Drum part of snare Notes in 4/4, at 480 ticks per quarter note. */
function snares(...ticks: number[]) {
  return makeDrumPart({
    timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
    notes: ticks.map((tick) => snare(tick)),
  });
}

function headCenter({ note: staveNote }: { note: StaveNote }) {
  return staveNote.getAbsoluteX() + staveNote.getGlyphWidth() / 2;
}

/** The rows, and where the Measures, Notes, tempo marks and bar numbers are in them. */
function placesOf({ div, data }: { div: HTMLDivElement; data: RenderData[] }) {
  return {
    rowWidths: Array.from(div.children).map(
      (row) => (row as HTMLElement).style.width,
    ),
    measures: data.map(({ stave, scale, yOffset, renderedNotes }) => ({
      row: data.findIndex((other) => other.yOffset === yOffset),
      left: stave.getX(),
      width: stave.getWidth(),
      scale,
      notes: renderedNotes.map(({ note: staveNote }) => ({
        x: staveNote.getAbsoluteX(),
        // From the top of the row, as each has a drawing of its own.
        ys: staveNote.getYs(),
      })),
    })),
    marks: Array.from(div.children).map((row) =>
      Array.from(row.querySelectorAll('svg text'))
        .filter((text) => !text.closest('.vf-count, .vf-lyric'))
        .map((text) => [
          text.textContent,
          text.getAttribute('x'),
          text.getAttribute('y'),
        ]),
    ),
  };
}

describe('Counts', () => {
  function draw(
    chart: DrumPart,
    options: Partial<SheetMusicOptions> = {},
    fitRowWidth?: number,
  ) {
    const div = container();
    const data = render(
      ref(div),
      chart,
      { belowStaff: 'counts', enableColors: true, ...options },
      fitRowWidth,
    );
    const counts = Array.from(div.querySelectorAll('.vf-count text')).map(
      (text) => ({
        text: text.textContent,
        x: Number(text.getAttribute('x')),
        y: Number(text.getAttribute('y')),
      }),
    );

    return { div, data, counts };
  }

  it('draws no Counts unless asked to', () => {
    const div = container();

    render(ref(div), snares(0, 480), { belowStaff: 'nothing' });

    expect(div.querySelector('.vf-count')).toBeNull();
  });

  it('centres each Count on its Note, all on one line', () => {
    const { data, counts } = draw(snares(0, 240, 480, 960, 1440));
    const heads = data[0].renderedNotes.map(headCenter);

    expect(counts.map(({ text }) => text)).toEqual(['1', '&', '2', '3', '4']);
    counts.forEach(({ x }, i) => expect(x).toBeCloseTo(heads[i]));
    expect(new Set(counts.map(({ y }) => y)).size).toBe(1);
  });

  it.each([
    [-1, undefined],
    [1, undefined],
    [-1, 330],
  ] as [StemDirection, number | undefined][])(
    'keeps the rows and note positions, with stems %s and rows of %s',
    (stemDirection, fitRowWidth) => {
      const chart = snares(
        ...Array.from({ length: 24 }, (_, i) => i * 80),
        1920,
        4320,
        5760,
        6240,
      );
      const layout = (belowStaff: BelowStaff) =>
        placesOf(draw(chart, { belowStaff, stemDirection }, fitRowWidth));

      expect(layout('counts')).toEqual(layout('nothing'));
    },
  );

  it.each([
    [-1, 62, 66],
    [1, 15, 20],
  ] as [StemDirection, number, number][])(
    'writes them as far below the staff in every row, with stems %s',
    (stemDirection, nearest, furthest) => {
      const { div, data, counts } = draw(
        song([
          measure(quarters),
          measure(quarters),
          // Kicks, which reach lower than snares.
          measure(quarters.map((q) => ({ ...q, notes: ['f/4'] }))),
        ]),
        { stemDirection },
      );
      const bottomLine = data[0].stave.getYForLine(4);

      expect(div.children).toHaveLength(2);
      expect(counts).toHaveLength(12);
      expect(new Set(counts.map(({ y }) => y)).size).toBe(1);
      expect(counts[0].y - bottomLine).toBeGreaterThanOrEqual(nearest);
      expect(counts[0].y - bottomLine).toBeLessThanOrEqual(furthest);
    },
  );

  const PLAIN = { showBarNumbers: false, showTempo: false };

  it.each([
    [-1, PLAIN, true],
    [-1, { ...PLAIN, showTempo: true }, true],
    [-1, { ...PLAIN, showBarNumbers: true }, false],
    [1, PLAIN, true],
    [1, { ...PLAIN, showTempo: true }, false],
    [1, { ...PLAIN, showBarNumbers: true }, false],
  ] as [StemDirection, Partial<SheetMusicOptions>, boolean][])(
    'makes rows taller only where they lack the room, with stems %s and %o',
    (stemDirection, marks, taller) => {
      const heights = (belowStaff: BelowStaff) =>
        Array.from(
          draw(snares(0, 1920, 3840), { belowStaff, stemDirection, ...marks })
            .div.children,
        ).map((row) => parseFloat((row as HTMLElement).style.height));
      const [first, last] = heights('counts');
      const [normal] = heights('nothing');

      expect(last).toBe(first);

      if (taller) {
        expect(first).toBeGreaterThan(normal);
      } else {
        expect(first).toBe(normal);
      }
    },
  );

  it.each([
    [-1, 1200],
    [1, 1200],
    // The 64ths of the first row are shrunk to fit, and the next row isn't.
    [-1, 330],
    [1, 330],
  ] as [StemDirection, number][])(
    'keeps clear of the bar numbers of the next row, with stems %s and rows of %s',
    (stemDirection, fitRowWidth) => {
      const sixtyFourths = Array.from({ length: 64 }, (_, i) => i * 30);
      const { div, data, counts } = draw(
        snares(...sixtyFourths, 1920, 3840),
        { stemDirection, showTempo: false },
        fitRowWidth,
      );
      const [first, second] = Array.from(div.children) as HTMLElement[];
      const { scale } = data[0];
      const barNumber = second.querySelector('svg > text, .vf-stave text');
      const barNumberY = Number(barNumber?.getAttribute('y'));

      expect(scale < 1).toBe(fitRowWidth === 330);
      expect(barNumber?.textContent).toBe('2');
      // Counts reach 3 px below their line. Bar numbers are about 14 px tall.
      expect((counts[0].y + 3) * scale).toBeLessThan(
        parseFloat(first.style.height) + barNumberY - 14,
      );
    },
  );

  it('centres a silent number on the rest that starts at its Beat', () => {
    const { data, counts } = draw(snares(0, 960, 1440));
    const [, rest] = data[0].renderedNotes;

    expect(rest.tick).toBe(480);
    expect(counts[1].text).toBe('2');
    expect(counts[1].x).toBeCloseTo(headCenter(rest));
  });

  it('places a silent number under a merged rest in proportion to its tick', () => {
    const { data, counts } = draw(snares(0, 1920));
    const { renderedNotes, stave } = data[0];
    const rest = renderedNotes[renderedNotes.length - 1];

    expect(rest.tick).toBe(960);
    expect(counts[3].text).toBe('4');
    expect(counts[3].x).toBeCloseTo(
      (headCenter(rest) + stave.getNoteEndX()) / 2,
    );
  });

  it('spaces the numbers of a fully silent Measure evenly', () => {
    const { data, counts } = draw(snares(0, 3840));
    const { stave } = data[1];
    const xs = counts.slice(4, 8).map(({ x }) => x);
    const gap = (stave.getNoteEndX() - stave.getNoteStartX()) / 4;

    expect(counts.slice(4, 8).map(({ text }) => text)).toEqual([
      '1',
      '2',
      '3',
      '4',
    ]);
    expect(xs[0]).toBeGreaterThan(stave.getNoteStartX());
    expect(xs[3]).toBeLessThan(stave.getNoteEndX());
    xs.slice(1).forEach((x, i) => expect(x - xs[i]).toBeCloseTo(gap));
  });

  it('tells played numbers, other Counts and silent numbers apart', () => {
    const { div } = draw(snares(0, 240, 960));
    const [number, and, silent] = div.querySelectorAll('.vf-count');
    const look = (count: Element) => ({
      bold: count.getAttribute('font-weight') === 'bold',
      dimmed: count.hasAttribute('opacity'),
    });

    expect(look(number)).toEqual({ bold: true, dimmed: false });
    expect(look(and)).toEqual({ bold: false, dimmed: false });
    expect(look(silent)).toEqual({ bold: false, dimmed: true });
  });

  it('times each Count until the next one, silent numbers included', () => {
    const { div, data } = draw(snares(0, 240, 960, 1440, 3840));

    expect(timesBelow(data)).toEqual([
      ['1', 0, 240],
      ['&', 240, 480],
      ['2', 480, 960],
      ['3', 960, 1440],
      ['4', 1440, 1920],
      // A fully silent Measure, whose numbers are drawn later than their Beats.
      ['1', 1920, 2400],
      ['2', 2400, 2880],
      ['3', 2880, 3360],
      ['4', 3360, 3840],
      ['1', 3840, 4320],
      ['2', 4320, 4800],
      ['3', 4800, 5280],
      // The last one ends with its Measure.
      ['4', 5280, 5760],
    ]);
    expect(
      data.flatMap(({ textsBelow }) =>
        textsBelow.map(({ element }) => element),
      ),
    ).toEqual(Array.from(div.querySelectorAll('.vf-count')));
  });

  it('ends the Counts of a Measure cut short where the next one starts', () => {
    const cut = measure([0, 192, 384, 576].map((tick) => note({ tick })));
    const next = measure(
      [480, 672, 864, 1056].map((tick) => note({ tick })),
      { startTick: 480, endTick: 1248 },
    );

    expect(timesBelow(draw(song([cut, next])).data).slice(0, 5)).toEqual([
      ['1', 0, 192],
      ['2', 192, 384],
      ['3', 384, 480],
      ['4', 480, 480],
      ['1', 480, 672],
    ]);
  });
});

describe('Lyrics', () => {
  /** How wide each character is at the full 11 px. */
  const CHARACTER = 6;
  let getBBox: SVGGraphicsElement['getBBox'];

  // jsdom measures nothing, so every character is as wide as the next.
  beforeAll(() => {
    ({ getBBox } = globalThis.SVGElement.prototype as SVGGraphicsElement);
    (globalThis.SVGElement.prototype as SVGGraphicsElement).getBBox =
      function bbox(this: SVGGraphicsElement) {
        const width = (this.textContent?.length ?? 0) * CHARACTER;

        return { x: 0, y: 0, width, height: 11 } as DOMRect;
      };
  });

  afterAll(() => {
    (globalThis.SVGElement.prototype as SVGGraphicsElement).getBBox = getBBox;
  });

  function draw(
    chart: DrumPart,
    lyrics: Lyric[],
    options: Partial<SheetMusicOptions> = {},
    fitRowWidth?: number,
  ) {
    const div = container();
    const data = render(
      ref(div),
      chart,
      { belowStaff: 'lyrics', ...options },
      fitRowWidth,
      lyrics,
    );
    const rows = Array.from(div.children).map((row) =>
      Array.from(row.querySelectorAll('.vf-lyric text')).map((text) => {
        const x = Number(text.getAttribute('x'));
        const size = parseFloat(
          text.closest('.vf-lyric')?.getAttribute('font-size') ?? '',
        );
        const halfWidth =
          ((text.textContent?.length ?? 0) * CHARACTER * (size / 11)) / 2;

        return {
          text: text.textContent,
          x,
          y: Number(text.getAttribute('y')),
          size,
          left: x - halfWidth,
          right: x + halfWidth,
        };
      }),
    );

    return { div, data, rows, drawn: rows.flat() };
  }

  const lyricsAt = (...ticks: number[]) =>
    ticks.map((tick, i) => ({ tick, text: `w${i}` }));

  it('centres each syllable on its Note, all on the line of the Counts', () => {
    const chart = snares(0, 480, 960, 1440);
    const { div, data, drawn } = draw(chart, lyricsAt(0, 480, 960));
    const heads = data[0].renderedNotes.map(headCenter);

    expect(drawn.map(({ text }) => text)).toEqual(['w0', 'w1', 'w2']);
    drawn.forEach(({ x }, i) => expect(x).toBeCloseTo(heads[i]));
    expect(div.querySelector('.vf-count')).toBeNull();

    const counts = draw(chart, [], { belowStaff: 'counts' }).div;
    const countY = counts.querySelector('.vf-count text')?.getAttribute('y');

    expect(new Set(drawn.map(({ y }) => y))).toEqual(new Set([Number(countY)]));
  });

  it('draws them in the regular weight and color of the Notes', () => {
    const lyric = draw(snares(0), lyricsAt(0)).div.querySelector('.vf-lyric');

    // VexFlow leaves out the regular weight, as it is the SVG's own.
    expect(lyric?.hasAttribute('font-weight')).toBe(false);
    expect(lyric?.getAttribute('font-size')).toBe('11px');
    expect(lyric?.getAttribute('fill')).toBe(COLORS.note);
    expect(lyric?.getAttribute('text-anchor')).toBe('middle');
  });

  it('draws none unless they are chosen', () => {
    const { drawn } = draw(snares(0), lyricsAt(0), { belowStaff: 'counts' });

    expect(drawn).toEqual([]);
  });

  it('places a syllable sung between Notes in proportion to its tick', () => {
    const { data, drawn } = draw(snares(0, 480, 960, 1440), lyricsAt(600));
    const [, before, after] = data[0].renderedNotes.map(headCenter);

    expect(drawn[0].x).toBeCloseTo(before + (after - before) / 4);
  });

  it('spreads the syllables of a fully silent Measure across it', () => {
    const { data, drawn } = draw(
      snares(0, 3840),
      lyricsAt(1920 + 480, 1920 + 960, 1920 + 1900),
    );
    const { stave } = data[1];
    const start = stave.getNoteStartX();
    const width = stave.getNoteEndX() - start;

    expect(drawn[0].x).toBeCloseTo(start + width / 4);
    expect(drawn[1].x).toBeCloseTo(start + width / 2);
    expect(drawn[2].x).toBeCloseTo(start + (width * 1900) / 1920);
  });

  it('keeps a syllable sung just before a barline with its Note', () => {
    // Both are 10 ticks early for the third Measure, which starts a row.
    const { data, rows } = draw(snares(0, 1920, 3830, 4800), lyricsAt(3830));

    expect(rows.map((row) => row.length)).toEqual([0, 1]);
    expect(rows[1][0].x).toBeCloseTo(headCenter(data[2].renderedNotes[0]));
  });

  it('times each syllable until the next one, or for the length of its Measure', () => {
    // The third is 10 ticks early for the third Measure, which starts a row.
    const { div, data } = draw(
      snares(0, 1920, 3830, 9600),
      lyricsAt(0, 600, 3830),
    );

    expect(timesBelow(data)).toEqual([
      ['w0', 0, 600],
      ['w1', 600, 2520],
      ['w2', 3830, 5750],
    ]);
    expect(data[2].textsBelow.map(({ element }) => element)).toEqual([
      div.querySelectorAll('.vf-lyric')[2],
    ]);
  });

  it('leaves out what is sung after the last Measure', () => {
    const { data, drawn } = draw(snares(0), lyricsAt(1919, 1920, 5000));

    expect(data).toHaveLength(1);
    expect(drawn.map(({ text }) => text)).toEqual(['w0']);
  });

  it.each([
    [-1, undefined],
    [1, undefined],
    [-1, 330],
  ] as [StemDirection, number | undefined][])(
    'keeps the rows, heights and note positions of Counts, with stems %s and rows of %s',
    (stemDirection, fitRowWidth) => {
      const chart = snares(
        ...Array.from({ length: 24 }, (_, i) => i * 80),
        1920,
        5760,
      );
      const lyrics = chart.measures[0].notes.map(({ tick }) => ({
        tick,
        text: 'a very long text',
      }));
      const counts = draw(
        chart,
        lyrics,
        { belowStaff: 'counts', stemDirection },
        fitRowWidth,
      );
      const sung = draw(chart, lyrics, { stemDirection }, fitRowWidth);

      expect(sung.drawn).toHaveLength(24);
      expect(placesOf(sung)).toEqual(placesOf(counts));
      expect(sung.data.map(({ yOffset }) => yOffset)).toEqual(
        counts.data.map(({ yOffset }) => yOffset),
      );
    },
  );

  it('draws the same as nothing for a Song without any', () => {
    const chart = snares(0, 1920, 3840);
    const markup = (belowStaff: BelowStaff) =>
      // VexFlow numbers everything it ever draws.
      draw(chart, [], { belowStaff }).div.innerHTML.replace(/id="[^"]*"/g, '');

    expect(markup('lyrics')).toBe(markup('nothing'));
  });

  it('nudges apart only the syllables that would overlap', () => {
    const chart = snares(0, 480, 600, 960, 1440);
    const { data, drawn } = draw(chart, [
      { tick: 0, text: 'far' },
      { tick: 480, text: 'sung quite close to this' },
      { tick: 600, text: 'sung quite close to this' },
      { tick: 1440, text: 'away' },
    ]);
    const heads = [0, 480, 600, 1440].map((tick) => {
      const drawnNote = data[0].renderedNotes.find((n) => n.tick === tick);

      return drawnNote ? headCenter(drawnNote) : NaN;
    });

    expect(drawn[0].x).toBeCloseTo(heads[0]);
    expect(drawn[3].x).toBeCloseTo(heads[3]);

    // Moved by the same amount, no further than it takes to read them.
    const gap = drawn[2].left - drawn[1].right;

    expect(gap).toBeGreaterThan(2);
    expect(gap).toBeLessThan(6);
    expect(drawn[1].x).toBeLessThan(heads[1]);
    expect(heads[1] - drawn[1].x).toBeCloseTo(drawn[2].x - heads[2]);
    expect(drawn.map(({ size }) => size)).toEqual([11, 11, 11, 11]);
  });

  it('nudges apart syllables on both sides of a barline', () => {
    const { rows } = draw(snares(0, 1440, 1920), [
      { tick: 1900, text: 'before the barline' },
      { tick: 1920, text: 'after the barline' },
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0][1].left).toBeGreaterThan(rows[0][0].right);
  });

  it('keeps syllables at the ends of a row inside it', () => {
    const { rows } = draw(snares(0, 1920, 3840, 5760), [
      { tick: 3840, text: 'a long text at the start of a row' },
      { tick: 7670, text: 'a long text at the end of a row' },
    ]);

    expect(rows[1][0].left).toBeGreaterThanOrEqual(0);
    expect(rows[1][1].right).toBeLessThanOrEqual(TARGET_ROW_WIDTH);
  });

  it('shrinks the Lyrics of a row they do not fit, and of no other', () => {
    const ticks = Array.from({ length: 16 }, (_, i) => i * 240);
    const { rows } = draw(snares(...ticks, 3840), [
      // 16 of 13 characters: 1248 px of a 1200 px row, before any space.
      ...ticks.map((tick) => ({ tick, text: 'thirteen char' })),
      { tick: 3840, text: 'fits' },
    ]);
    const [{ size }] = rows[0];

    expect(size).toBeLessThan(11);
    expect(size).toBeGreaterThan(8);
    expect(new Set(rows[0].map((lyric) => lyric.size)).size).toBe(1);
    rows[0]
      .slice(1)
      .forEach(({ left }, i) => expect(left).toBeGreaterThan(rows[0][i].right));
    expect(rows[0][0].left).toBeGreaterThanOrEqual(-0.01);
    expect(rows[0][15].right).toBeLessThanOrEqual(TARGET_ROW_WIDTH + 0.01);
    expect(rows[1][0].size).toBe(11);
  });

  it('lets Lyrics overlap rather than shrink below 8 px or hide any', () => {
    const ticks = Array.from({ length: 16 }, (_, i) => i * 240);
    const { rows } = draw(
      snares(...ticks),
      ticks.map((tick) => ({ tick, text: 'far too long to fit in this row' })),
    );

    expect(rows[0]).toHaveLength(16);
    expect(rows[0][0].size).toBe(8);
    expect(rows[0][0].left).toBeGreaterThanOrEqual(-0.01);
    expect(rows[0][15].right).toBeLessThanOrEqual(TARGET_ROW_WIDTH + 0.01);
    rows[0]
      .slice(1)
      .forEach(({ x }, i) => expect(x).toBeGreaterThan(rows[0][i].x));
  });

  it('keeps a long text inside the row when it overlaps shorter ones', () => {
    const { rows } = draw(
      snares(0, 480, 960),
      [
        { tick: 0, text: 'a' },
        { tick: 480, text: 'b'.repeat(66) },
        { tick: 960, text: 'c'.repeat(43) },
      ],
      {},
      330,
    );

    expect(rows[0][0].size).toBe(8);
    rows[0].forEach(({ left, right }) => {
      expect(left).toBeGreaterThanOrEqual(-0.01);
      expect(right).toBeLessThanOrEqual(330.01);
    });
  });
});

describe('measureBox', () => {
  const chart = snares(0, 1920, 3840);

  function boxes(
    options: Partial<SheetMusicOptions>,
    lyrics: Lyric[] = [],
    fitRowWidth?: number,
  ) {
    const div = container();
    const data = render(ref(div), chart, options, fitRowWidth, lyrics);

    return {
      data,
      boxes: data.map(measureBox),
      baseline: Number(
        div.querySelector('.vf-count text, .vf-lyric text')?.getAttribute('y'),
      ),
    };
  }

  it.each([
    [-1, 'counts', undefined],
    [-1, 'lyrics', undefined],
    [1, 'counts', undefined],
    [1, 'lyrics', undefined],
    // Shrunk to fit.
    [-1, 'counts', 200],
  ] as [StemDirection, BelowStaff, number | undefined][])(
    'covers the text in every Measure, with stems %s, %s and rows of %s',
    (stemDirection, belowStaff, fitRowWidth) => {
      const drawn = boxes(
        { stemDirection, belowStaff },
        [{ tick: 0, text: 'joy' }],
        fitRowWidth,
      );

      expect(drawn.baseline).toBeGreaterThan(0);
      drawn.boxes.forEach(({ top, height }, i) => {
        const { yOffset, scale } = drawn.data[i];

        // What hangs below the line of 11 px text is under 3 px.
        expect(top + height).toBeGreaterThanOrEqual(
          yOffset + (drawn.baseline + 2.5) * scale,
        );
      });
    },
  );

  it.each([
    ['nothing', -1, 'nothing'],
    ['nothing', 1, 'nothing'],
    ['Lyrics that the Song lacks', -1, 'lyrics'],
    ['Counts it already covers', 1, 'counts'],
  ] as [string, StemDirection, BelowStaff][])(
    'ends 40 px below the staff with %s and stems %s',
    (_, stemDirection, belowStaff) => {
      const drawn = boxes({ stemDirection, belowStaff });

      drawn.boxes.forEach(({ top, height }, i) => {
        const { stave, yOffset } = drawn.data[i];

        expect(top + height).toBe(yOffset + stave.getYForLine(4) + 40);
      });
    },
  );
});

describe('packRows', () => {
  it('packs at most two measures per row', () => {
    expect(packRows([300, 300, 300, 300])).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  it('starts a new row when the next measure would exceed the target width', () => {
    expect(packRows([700, 700])).toEqual([[0], [1]]);
    expect(packRows([800, 500])).toEqual([[0], [1]]);
  });

  it('keeps a measure wider than the row on its own row', () => {
    expect(packRows([TARGET_ROW_WIDTH + 400])).toEqual([[0]]);
    expect(packRows([TARGET_ROW_WIDTH + 400, 300])).toEqual([[0], [1]]);
  });

  it('breaks on the two-measure cap before the width limit', () => {
    expect(packRows([100, 100, 100])).toEqual([[0, 1], [2]]);
  });
});
