import React from 'react';
import { describe, it, expect, beforeAll } from 'vitest';
import { Stave, StaveNote } from 'vexflow';
import {
  packRows,
  renderMusic,
  SheetMusicOptions,
  StemDirection,
  TARGET_ROW_WIDTH,
} from './renderer';
import { DrumPart } from './drum-part';
import { makeDrumPart, snare } from './test-support';
import { Measure, DrawnNote, ParsedChart } from './types';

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

function song(measures: Measure[]): Pick<DrumPart, 'measures'> {
  return { measures };
}

function ref(element: HTMLDivElement | null) {
  return { current: element } as React.RefObject<HTMLDivElement | null>;
}

const COLORS = { note: '#000000', stave: '#888888' };
const OPTIONS: SheetMusicOptions = {
  showBarNumbers: true,
  enableColors: false,
  showTempo: true,
  showCounts: false,
  stemDirection: -1,
};

function render(
  target: React.RefObject<HTMLDivElement | null>,
  chart: Pick<DrumPart, 'measures'>,
  options: Partial<SheetMusicOptions> = {},
  fitRowWidth?: number,
) {
  return renderMusic(
    target.current ?? undefined,
    chart,
    COLORS,
    { ...OPTIONS, ...options },
    fitRowWidth,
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

describe('Counts', () => {
  /** A Drum part of snare Notes in 4/4, at 480 ticks per quarter note. */
  function snares(...ticks: number[]) {
    return makeDrumPart({
      timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
      notes: ticks.map((tick) => snare(tick)),
    });
  }

  function draw(
    chart: Pick<DrumPart, 'measures'>,
    options: Partial<SheetMusicOptions> = {},
    fitRowWidth?: number,
  ) {
    const div = container();
    const data = render(
      ref(div),
      chart,
      { showCounts: true, enableColors: true, ...options },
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

  function headCenter({ note: staveNote }: { note: StaveNote }) {
    return staveNote.getAbsoluteX() + staveNote.getGlyphWidth() / 2;
  }

  it('draws no Counts unless asked to', () => {
    const div = container();

    render(ref(div), snares(0, 480), { showCounts: false });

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
      const layout = (showCounts: boolean) => {
        const { data, div } = draw(
          chart,
          { showCounts, stemDirection },
          fitRowWidth,
        );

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
              // From the top of the stave, which moves down with the row.
              ys: staveNote.getYs().map((y) => y - stave.getY()),
            })),
          })),
        };
      };

      expect(layout(true)).toEqual(layout(false));
    },
  );

  it.each([-1, 1] as StemDirection[])(
    'keeps everything above the first stave inside its row, with stems %s',
    (stemDirection) => {
      const { div } = draw(snares(0, 1920), { stemDirection });
      const baselines = Array.from(div.querySelectorAll('svg text')).map(
        (text) => Number(text.getAttribute('y')),
      );

      // The tempo and bar numbers are about 14 px tall.
      expect(Math.min(...baselines)).toBeGreaterThanOrEqual(14);
    },
  );

  it('makes rows taller', () => {
    const chart = snares(0, 1920, 3840);

    expect(draw(chart).data[2].yOffset).toBeGreaterThan(
      draw(chart, { showCounts: false }).data[2].yOffset,
    );
  });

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
