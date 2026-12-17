// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { noteTypes } from 'scan-chart';
import { DrumPart } from './drum-part';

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
): DrumPart {
  return DrumPart.open({
    fileData: chartFile(chart),
    format: 'chart',
    proDrums: true,
    fiveLaneDrums: false,
    difficulty,
  });
}

function bounds(part: DrumPart): [number, number][] {
  return part.measures.map((m) => [m.startTick, m.endTick]);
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
    expect(part.notesIn(part.measures[0]).map((n) => n.tick)).toEqual([0]);
    expect(part.notesIn(part.measures[1]).map((n) => n.tick)).toEqual([
      480, 900,
    ]);
  });

  it('keeps a note just before a barline in the measure it is drawn in', () => {
    const part = open({
      expert: ['0 = N 1 0', '755 = N 2 0', '764 = N 3 0', '960 = N 1 0'],
    });

    expect(part.notesIn(part.measures[0]).map((n) => n.tick)).toEqual([0, 755]);
    expect(part.notesIn(part.measures[1]).map((n) => n.tick)).toEqual([
      764, 960,
    ]);
    expect(part.measures[1].notes[0].notes).toEqual(['d/5']);
  });

  it('offers every Note of a chord as it was charted', () => {
    const part = open({ expert: ['0 = N 0 0', '0 = N 1 0'] });

    expect(part.notesIn(part.measures[0])).toEqual([
      expect.objectContaining({ tick: 0, type: noteTypes.kick }),
      expect.objectContaining({ tick: 0, type: noteTypes.redDrum }),
    ]);
  });

  it('reads the difficulty it is asked for', () => {
    const chart = { expert: TWO_MEASURES, hard: ['192 = N 0 0'] };
    const part = open(chart, 'hard');

    expect(part.measures).toHaveLength(1);
    expect(part.notesIn(part.measures[0])).toEqual([
      expect.objectContaining({ tick: 192, type: noteTypes.kick }),
    ]);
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
