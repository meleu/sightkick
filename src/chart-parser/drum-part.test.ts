// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { noteFlags, noteTypes } from 'scan-chart';
import { DrumPart } from './drum-part';
import { makeDrumPart } from './test-support';
import type { ChartNoteCode, Drum } from './kit';
import { Measure, Note, ParsedChart } from './types';

vi.mock('vexflow', () => {
  throw new Error('a Drum part must not load VexFlow');
});

interface ChartText {
  sync?: string[];
  expert?: string[];
  hard?: string[];
}

function section(name: string, lines: string[]): string {
  return `[${name}]\n{\n${lines.map((line) => `  ${line}`).join('\n')}\n}\n`;
}

function chartFile({ sync, expert, hard }: ChartText): Uint8Array {
  const text = [
    section('Song', ['Resolution = 192']),
    section('SyncTrack', sync ?? ['0 = TS 4', '0 = B 120000']),
    section('Events', []),
    ...(expert ? [section('ExpertDrums', expert)] : []),
    ...(hard ? [section('HardDrums', hard)] : []),
  ].join('');

  return new TextEncoder().encode(text);
}

function open(
  chart: ChartText,
  difficulty: 'expert' | 'hard' = 'expert',
  { proDrums = true } = {},
): DrumPart {
  return DrumPart.open({
    fileData: chartFile(chart),
    format: 'chart',
    proDrums,
    fiveLaneDrums: false,
    difficulty,
  });
}

/** A Chart built by hand, for the flags `.chart` can't write. */
function parsedChart(
  noteEventGroups: (ChartNoteCode & { tick: number })[][],
): ParsedChart {
  return {
    resolution: 192,
    tempos: [{ tick: 0, beatsPerMinute: 120, msTime: 0 }],
    timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
    trackData: [{ instrument: 'drums', difficulty: 'expert', noteEventGroups }],
  } as unknown as ParsedChart;
}

function bounds(part: DrumPart): [number, number][] {
  return part.measures.map((m) => [m.startTick, m.endTick]);
}

function drawn(measure: Measure): [number, string[]][] {
  return measure.notes.filter((n) => !n.isRest).map((n) => [n.tick, n.notes]);
}

function drums(part: DrumPart): [number, Drum][] {
  return part.notesIn(0).map(({ tick, drum }) => [tick, drum]);
}

const TWO_MEASURES = ['0 = N 1 0', '960 = N 1 0'];

describe('DrumPart', () => {
  it('runs without a DOM', () => {
    expect(typeof document).toBe('undefined');
  });

  it('offers its measures with their notation', () => {
    const part = open({ expert: TWO_MEASURES });

    expect(bounds(part)).toEqual([
      [0, 768],
      [768, 1536],
    ]);
    expect(
      part.measures[0].notes.filter((n) => !n.isRest).map((n) => n.notes),
    ).toEqual([['c/5']]);
  });

  it('converts between ticks and seconds across tempo changes', () => {
    const part = open({
      sync: ['0 = TS 4', '0 = B 120000', '768 = B 60000'],
      expert: TWO_MEASURES,
    });

    expect(part.tickToSeconds(384)).toBeCloseTo(1);
    expect(part.tickToSeconds(768)).toBeCloseTo(2);
    expect(part.tickToSeconds(960)).toBeCloseTo(3);
    expect(part.secondsToTick(1)).toBe(384);
    expect(part.secondsToTick(3)).toBe(960);
  });

  it('ends at the end of its last measure', () => {
    const part = open({
      sync: ['0 = TS 4', '0 = B 120000', '768 = B 60000'],
      expert: TWO_MEASURES,
    });

    expect(part.endSeconds).toBeCloseTo(6);
  });

  it('ends at zero when it has no measures', () => {
    const part = new DrumPart({ resolution: 192, tempos: [], measures: [] });

    expect(part.endSeconds).toBe(0);
    expect(part.measureIndexAt(0)).toBeUndefined();
  });

  it('finds the measure at a tick, barlines belonging to the next one', () => {
    const part = open({ expert: TWO_MEASURES });

    expect(part.measureIndexAt(0)).toBe(0);
    expect(part.measureIndexAt(767)).toBe(0);
    expect(part.measureIndexAt(768)).toBe(1);
    expect(part.measureAt(768)).toBe(part.measures[1]);
  });

  it('gives ticks outside the Drum part no measure', () => {
    const part = open({ expert: TWO_MEASURES });

    expect(part.measureIndexAt(-1)).toBeUndefined();
    expect(part.measureIndexAt(1536)).toBeUndefined();
    expect(part.measureAt(1536)).toBeUndefined();
  });

  it('picks the later measure where a mid-measure time signature change overlaps two', () => {
    const part = open({
      sync: ['0 = TS 4', '0 = B 120000', '384 = TS 3'],
      expert: ['0 = N 1 0', '480 = N 2 0', '900 = N 1 0'],
    });

    expect(bounds(part)).toEqual([
      [0, 768],
      [384, 960],
    ]);
    expect(part.measureIndexAt(383)).toBe(0);
    expect(part.measureIndexAt(384)).toBe(1);
    expect(part.measureIndexAt(700)).toBe(1);
    expect(part.notesIn(0).map((n) => n.tick)).toEqual([0]);
    expect(part.notesIn(1).map((n) => n.tick)).toEqual([480, 900]);
  });

  it('keeps a note just before a barline in the measure it is drawn in', () => {
    const part = open({
      expert: ['0 = N 1 0', '755 = N 2 0', '764 = N 3 0', '960 = N 1 0'],
    });

    expect(part.notesIn(0).map((n) => n.tick)).toEqual([0, 755]);
    expect(part.notesIn(1).map((n) => n.tick)).toEqual([764, 960]);
    expect(part.measures[1].notes[0].notes).toEqual(['d/5']);
  });

  it('offers every Note of a chord as it was charted, as Drums', () => {
    const part = open({ expert: ['0 = N 0 0', '0 = N 1 0', '0 = N 2 0'] });

    expect(part.notesIn(0)).toEqual([
      {
        tick: 0,
        drum: 'kick',
        accent: false,
        ghost: false,
        doubleKick: false,
        flam: false,
      },
      {
        tick: 0,
        drum: 'snare',
        accent: false,
        ghost: false,
        doubleKick: false,
        flam: false,
      },
      {
        tick: 0,
        drum: 'tom1',
        accent: false,
        ghost: false,
        doubleKick: false,
        flam: false,
      },
    ]);
  });

  it('reads cymbals, accents, ghosts and double kicks into Notes', () => {
    const part = open({
      expert: [
        '0 = N 2 0',
        '0 = N 66 0',
        '192 = N 1 0',
        '192 = N 34 0',
        '384 = N 1 0',
        '384 = N 40 0',
        '576 = N 32 0',
      ],
    });

    expect(part.notesIn(0)).toEqual([
      {
        tick: 0,
        drum: 'hihat',
        accent: false,
        ghost: false,
        doubleKick: false,
        flam: false,
      },
      {
        tick: 192,
        drum: 'snare',
        accent: true,
        ghost: false,
        doubleKick: false,
        flam: false,
      },
      {
        tick: 384,
        drum: 'snare',
        accent: false,
        ghost: true,
        doubleKick: false,
        flam: false,
      },
      {
        tick: 576,
        drum: 'kick',
        accent: false,
        ghost: false,
        doubleKick: true,
        flam: false,
      },
    ]);
  });

  it('reads a Note the Chart marks as a Flam into one Flam Note', () => {
    // A notes.mid marks a Flam with a flag, which `.chart` can't write.
    const chart = parsedChart([
      [{ tick: 0, type: noteTypes.redDrum, flags: noteFlags.flam }],
      [{ tick: 192, type: noteTypes.redDrum, flags: 0 }],
    ]);
    const part = DrumPart.fromChart(chart, false);

    expect(part.notesIn(0)).toEqual([
      expect.objectContaining({ tick: 0, drum: 'snare', flam: true }),
      expect.objectContaining({ tick: 192, drum: 'snare', flam: false }),
    ]);
    expect(part.measures[0].notes[0].graceNotes).toEqual([['c/5']]);
    expect(part.measures[0].notes[1].graceNotes).toBeUndefined();
  });

  it('reads two close strokes on the same Drum as one Flam Note', () => {
    const part = open({ expert: ['0 = N 1 0', '5 = N 1 0', '5 = N 0 0'] });

    expect(part.notesIn(0)).toEqual([
      expect.objectContaining({ tick: 5, drum: 'kick', flam: false }),
      expect.objectContaining({ tick: 5, drum: 'snare', flam: true }),
    ]);
  });

  it('keeps three close strokes on the same Drum as separate Notes', () => {
    const part = open({ expert: ['0 = N 1 0', '2 = N 1 0', '5 = N 1 0'] });

    expect(part.notesIn(0).map(({ tick, flam }) => [tick, flam])).toEqual([
      [0, false],
      [2, false],
      [5, false],
    ]);
  });

  it('keeps the marks of the later stroke of a Flam', () => {
    const part = open({ expert: ['0 = N 1 0', '5 = N 1 0', '5 = N 34 0'] });

    expect(part.notesIn(0)).toEqual([
      {
        tick: 5,
        drum: 'snare',
        accent: true,
        ghost: false,
        doubleKick: false,
        flam: true,
      },
    ]);
  });

  it('keeps strokes on the same Drum at different positions in a Beat apart', () => {
    const part = open({ expert: ['0 = N 1 0', '12 = N 1 0'] });

    expect(part.notesIn(0).map(({ tick, flam }) => [tick, flam])).toEqual([
      [0, false],
      [12, false],
    ]);
  });

  it('reads the difficulty it is asked for', () => {
    const chart = { expert: TWO_MEASURES, hard: ['192 = N 0 0'] };
    const part = open(chart, 'hard');

    expect(part.measures).toHaveLength(1);
    expect(part.notesIn(0)).toEqual([
      expect.objectContaining({ tick: 192, drum: 'kick' }),
    ]);
  });

  it('draws the grace note of a Flam Note an edit writes', () => {
    const part = open({ expert: TWO_MEASURES });
    const flam: Note = {
      tick: 192,
      drum: 'tom1',
      accent: true,
      ghost: false,
      doubleKick: false,
      flam: true,
    };
    const edited = part.withNotesIn(0, [flam]);
    const chord = edited.measures[0].notes.find((n) => !n.isRest);

    expect(edited.notesIn(0)).toEqual([flam]);
    expect(chord).toMatchObject({
      notes: ['e/5'],
      graceNotes: [['e/5']],
      drums: ['tom1'],
      accents: ['e/5'],
    });
  });

  it('keeps two close strokes on the same Drum an edit writes as two Notes', () => {
    const part = open({ expert: TWO_MEASURES });
    const snare = (tick: number): Note => ({
      tick,
      drum: 'snare',
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
    });
    const strokes = [snare(187), snare(192)];
    const edited = part.withNotesIn(0, strokes);

    expect(edited.notesIn(0)).toEqual(strokes);
  });

  it('replaces the Notes of one Measure, and only that Measure is redrawn', () => {
    const part = open({ expert: ['0 = N 1 0', '768 = N 1 0', '1536 = N 1 0'] });
    const kick = {
      tick: 1152,
      drum: 'kick',
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
    } as const;
    const edited = part.withNotesIn(1, [kick]);

    expect(edited.measures).toHaveLength(3);
    expect(edited.notesIn(1)).toEqual([kick]);
    expect(drawn(edited.measures[1])).toEqual([[1152, ['f/4']]]);
    expect(edited.measures[0]).toEqual(part.measures[0]);
    expect(edited.measures[2]).toEqual(part.measures[2]);
    expect(edited.notesIn(2)).toEqual(part.notesIn(2));
    expect(part.notesIn(1)).toEqual([expect.objectContaining({ tick: 768 })]);
  });

  it('draws an edit the same way as notating the whole Drum part afresh', () => {
    const part = open({
      expert: [
        '0 = N 1 0',
        '64 = N 1 0',
        '128 = N 1 0',
        '768 = N 1 0',
        '1536 = N 1 0',
        '1600 = N 1 0',
        '1664 = N 1 0',
      ],
    });
    const triplets = [768, 832, 896].map(
      (tick) =>
        ({
          tick,
          drum: 'snare',
          accent: false,
          ghost: false,
          doubleKick: false,
          flam: false,
        }) as const,
    );
    const edited = part.withNotesIn(1, triplets);
    const fresh = DrumPart.fromNotes({
      resolution: 192,
      tempos: [{ tick: 0, beatsPerMinute: 120, msTime: 0 }],
      timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
      kit: part.kit,
      notes: [0, 1, 2].flatMap((k) => edited.notesIn(k)),
    });

    expect(edited.measures).toEqual(fresh.measures);
  });

  it('draws a run of edits the same way as notating the whole Drum part afresh', () => {
    const part = open({
      sync: ['0 = TS 4', '0 = B 120000', '1536 = B 140000'],
      expert: [
        '0 = N 1 0',
        '64 = N 1 0',
        '128 = N 1 0',
        '768 = N 0 0',
        '1536 = N 1 0',
        '1600 = N 1 0',
        '1664 = N 1 0',
        '2304 = N 1 0',
      ],
    });
    const lastTick = part.measures[part.measures.length - 1].endTick;
    const afresh = (edited: DrumPart) =>
      DrumPart.fromNotes({
        resolution: 192,
        tempos: [
          { tick: 0, beatsPerMinute: 120, msTime: 0 },
          { tick: 1536, beatsPerMinute: 140, msTime: 4000 },
        ],
        timeSignatures: [{ tick: 0, numerator: 4, denominator: 4 }],
        kit: edited.kit,
        notes: edited.measures.flatMap((_, k) => edited.notesIn(k)),
        endTick: lastTick,
      });
    const note = (
      tick: number,
      drum: Drum,
      marks: Partial<
        Pick<Note, 'accent' | 'ghost' | 'doubleKick' | 'flam'>
      > = {},
    ): Note => ({
      tick,
      drum,
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
      ...marks,
    });
    // Adds a tuplet before others, removes one, then draws a chord with
    // dynamics, a double kick and a flam.
    const edits: [number, Note[]][] = [
      [
        1,
        [
          note(768, 'hihat'),
          note(832, 'hihat'),
          note(896, 'hihat'),
          note(1152, 'kick'),
        ],
      ],
      [0, []],
      [
        2,
        [
          note(1536, 'hihat', { accent: true }),
          note(1536, 'kick', { doubleKick: true }),
          note(1536, 'kick'),
          note(1536, 'snare', { ghost: true }),
          note(1925, 'snare', { accent: true, flam: true }),
          note(2112, 'tom2'),
        ],
      ],
    ];
    let edited = part;

    edits.forEach(([index, notes]) => {
      edited = edited.withNotesIn(index, notes);

      expect(edited.measures).toEqual(afresh(edited).measures);
    });

    const chord = edited.measures[2].notes[0];

    expect(chord.drums).toEqual(['kick', 'snare', 'hihat']);
    expect(chord.accentedDrums).toEqual(['hihat']);
    expect(chord.ghostedDrums).toEqual(['snare']);
    expect(edited.measures[2].tempo?.bpm).toBe(140);
  });

  it('refuses a Note that belongs to another Measure', () => {
    const part = open({ expert: TWO_MEASURES });
    const at = (tick: number) =>
      ({
        tick,
        drum: 'snare',
        accent: false,
        ghost: false,
        doubleKick: false,
        flam: false,
      }) as const;

    expect(() => part.withNotesIn(0, [at(768)])).toThrow(/Measure 0/);
    // Charted just before the barline, so it is drawn in the next Measure.
    expect(() => part.withNotesIn(0, [at(764)])).toThrow(/Measure 0/);
    expect(() => part.withNotesIn(1, [at(764)])).not.toThrow();
    expect(() => part.withNotesIn(1, [at(1536)])).toThrow(/Measure 1/);
    expect(() => part.withNotesIn(0, [at(-1)])).toThrow(/Measure 0/);
  });

  it('refuses a Note whose Drum is not in its Kit', () => {
    const part = DrumPart.open({
      fileData: chartFile({ expert: TWO_MEASURES }),
      format: 'chart',
      proDrums: false,
      fiveLaneDrums: false,
      difficulty: 'expert',
    });
    const note = (drum: Drum): Note => ({
      tick: 0,
      drum,
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
    });

    expect(() => part.withNotesIn(0, [note('crash')])).toThrow(
      "A Note at tick 0 is for crash, which isn't in the Kit",
    );
    expect(() => part.withNotesIn(0, [note('tom1')])).not.toThrow();
  });

  it('refuses a double kick on any Drum but the kick', () => {
    const part = open({ expert: TWO_MEASURES });
    const doubleKick = (drum: Drum): Note => ({
      tick: 0,
      drum,
      accent: false,
      ghost: false,
      doubleKick: true,
      flam: false,
    });

    expect(() => part.withNotesIn(0, [doubleKick('snare')])).toThrow(
      'A Note at tick 0 is a double kick on snare',
    );
    expect(() => part.withNotesIn(0, [doubleKick('kick')])).not.toThrow();
  });

  it('keeps its Measures when the last Measure loses every Note', () => {
    const part = open({ expert: TWO_MEASURES });
    const edited = part.withNotesIn(1, []);

    expect(edited.measures).toHaveLength(2);
    expect(edited.notesIn(1)).toEqual([]);
    expect(edited.endSeconds).toBe(part.endSeconds);
  });

  it('fails to open when the chart has no drum part at that difficulty', () => {
    expect(() => open({ expert: TWO_MEASURES }, 'hard')).toThrow(
      'Could not open the drum part',
    );
  });

  it('fails the same way on a corrupt file', () => {
    expect(() =>
      DrumPart.open({
        fileData: new TextEncoder().encode('not a midi file'),
        format: 'mid',
        proDrums: true,
        fiveLaneDrums: false,
        difficulty: 'expert',
      }),
    ).toThrow('Could not open the drum part');
  });
});

describe('makeDrumPart', () => {
  it('notates Notes the way an opened Drum part does', () => {
    const part = makeDrumPart({
      timeSignatures: [{ tick: 0, numerator: 3, denominator: 4 }],
      notes: [
        {
          tick: 0,
          drum: 'snare',
          accent: false,
          ghost: false,
          doubleKick: false,
          flam: false,
        },
        {
          tick: 1440,
          drum: 'crash',
          accent: true,
          ghost: false,
          doubleKick: false,
          flam: false,
        },
      ],
    });

    expect(part.measures.map((m) => [m.startTick, m.endTick])).toEqual([
      [0, 1440],
      [1440, 2880],
    ]);
    expect(drawn(part.measures[1])).toEqual([[1440, ['a/5/x2']]]);
    expect(part.measures[1].notes[0].accents).toEqual(['a/5/x2']);
    expect(part.notesIn(1)).toEqual([
      expect.objectContaining({ drum: 'crash' }),
    ]);
  });
});

describe('Disco flip', () => {
  it('swaps the snare and hihat only between its start and end', () => {
    const part = open({
      expert: [
        '0 = N 1 0',
        '96 = N 2 0',
        '96 = N 66 0',
        '192 = E mix 3 drums0d',
        '192 = N 1 0',
        '288 = N 2 0',
        '288 = N 66 0',
        '384 = E mix 3 drums0',
        '384 = N 1 0',
        '480 = N 2 0',
        '480 = N 66 0',
      ],
    });

    expect(drums(part)).toEqual([
      [0, 'snare'],
      [96, 'hihat'],
      [192, 'hihat'],
      [288, 'snare'],
      [384, 'snare'],
      [480, 'hihat'],
    ]);
  });

  it('reads a snare written as a yellow tom', () => {
    const part = open({
      expert: ['0 = E mix 3 drums0d', '0 = N 1 0', '192 = N 2 0'],
    });

    expect(drums(part)).toEqual([
      [0, 'hihat'],
      [192, 'snare'],
    ]);
  });

  it('reads the hihat as a tom 1 in a Kit without cymbals', () => {
    const part = open(
      { expert: ['0 = E mix 3 drums0d', '0 = N 1 0', '192 = N 2 0'] },
      'expert',
      { proDrums: false },
    );

    expect(drums(part)).toEqual([
      [0, 'tom1'],
      [192, 'snare'],
    ]);
  });

  it('swaps the snare and hihat of a five-lane Chart', () => {
    const { cymbal, disco } = noteFlags;
    const part = DrumPart.fromChart(
      parsedChart([
        [{ tick: 0, type: noteTypes.redDrum, flags: disco }],
        [{ tick: 192, type: noteTypes.yellowDrum, flags: disco | cymbal }],
      ]),
      true,
    );

    expect(drums(part)).toEqual([
      [0, 'hihat'],
      [192, 'snare'],
    ]);
  });

  it('trades the places of a snare and a yellow Note at the same tick', () => {
    const part = open({
      expert: [
        '0 = E mix 3 drums0d',
        '0 = N 1 0',
        '0 = N 34 0',
        '0 = N 2 0',
        '0 = N 66 0',
        '192 = N 1 0',
        '192 = N 34 0',
        '192 = N 2 0',
      ],
    });

    expect(
      part.notesIn(0).map(({ tick, drum, accent }) => [tick, drum, accent]),
    ).toEqual([
      [0, 'hihat', true],
      [0, 'snare', false],
      [192, 'hihat', true],
      [192, 'snare', false],
    ]);
  });

  it('keeps accents, ghosts and Flams', () => {
    const { accent, cymbal, disco, flam, ghost } = noteFlags;
    const part = DrumPart.fromChart(
      parsedChart([
        [{ tick: 0, type: noteTypes.redDrum, flags: disco | accent }],
        [{ tick: 192, type: noteTypes.yellowDrum, flags: disco | ghost }],
        [{ tick: 384, type: noteTypes.redDrum, flags: disco | flam }],
        [
          {
            tick: 576,
            type: noteTypes.yellowDrum,
            flags: disco | cymbal | flam,
          },
        ],
      ]),
      false,
    );
    const plain = {
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
    };

    expect(part.notesIn(0)).toEqual([
      { ...plain, tick: 0, drum: 'hihat', accent: true },
      { ...plain, tick: 192, drum: 'snare', ghost: true },
      { ...plain, tick: 384, drum: 'hihat', flam: true },
      { ...plain, tick: 576, drum: 'snare', flam: true },
    ]);
  });

  it('reads two close strokes as one Flam on the Drum really played', () => {
    const part = open({
      expert: ['0 = E mix 3 drums0d', '0 = N 2 0', '5 = N 2 0'],
    });

    expect(part.notesIn(0)).toEqual([
      expect.objectContaining({ tick: 5, drum: 'snare', flam: true }),
    ]);
  });

  it('leaves the other Drums as written', () => {
    const part = open({
      expert: [
        '0 = E mix 3 drums0d',
        '0 = N 0 0',
        '96 = N 32 0',
        '192 = N 3 0',
        '288 = N 3 0',
        '288 = N 67 0',
        '384 = N 4 0',
        '480 = N 4 0',
        '480 = N 68 0',
      ],
    });

    expect(drums(part)).toEqual([
      [0, 'kick'],
      [96, 'kick'],
      [192, 'tom2'],
      [288, 'ride'],
      [384, 'tom3'],
      [480, 'crash'],
    ]);
  });

  it('leaves Notes as written where the Chart marks their Lanes as not swapped', () => {
    const part = open({
      expert: [
        '0 = E mix 3 drums0dnoflip',
        '0 = N 1 0',
        '192 = N 2 0',
        '192 = N 66 0',
        '384 = N 2 0',
      ],
    });

    expect(drums(part)).toEqual([
      [0, 'snare'],
      [192, 'hihat'],
      [384, 'tom1'],
    ]);
  });
});
