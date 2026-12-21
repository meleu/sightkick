import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { DrumPart } from './drum-part';
import { measureGrid } from './grid';
import { makeDrumPart } from './test-support';
import { Note } from './types';

function openFixture(file: string, fiveLaneDrums = false): DrumPart {
  return DrumPart.open({
    fileData: fs.readFileSync(
      path.join(process.cwd(), 'src/chart-parser/__fixtures__/charts', file),
    ),
    format: file.endsWith('.mid') ? 'mid' : 'chart',
    proDrums: false,
    fiveLaneDrums,
    difficulty: 'expert',
  });
}

function subdivisionsOf(drumPart: DrumPart, index: number): number[] {
  return measureGrid(drumPart, index).beats.map((beat) => beat.subdivision);
}

function offGridTicksOf(drumPart: DrumPart, index: number): number[] {
  const ticks = measureGrid(drumPart, index)
    .notes.filter((note) => note.step === undefined)
    .map((note) => note.tick);

  return [...new Set(ticks)];
}

describe('measureGrid', () => {
  describe('on Monomyth', () => {
    const monomyth = openFixture('monomyth.chart');

    it('opens 32nd-note Beats in 8 Steps and straight ones in 4', () => {
      // Measure 3 is in 9/4, with 32nds only in its seventh Beat.
      expect(subdivisionsOf(monomyth, 3)).toEqual([4, 4, 4, 4, 4, 4, 8, 4, 4]);
      expect(subdivisionsOf(monomyth, 21)).toEqual([8, 8, 4, 8]);
      expect(offGridTicksOf(monomyth, 21)).toEqual([]);
    });

    it('opens Beats of 8th-note triplets in 3 Steps', () => {
      expect(subdivisionsOf(monomyth, 13)).toEqual([3, 3, 3, 3, 3, 3]);
    });

    it('opens Beats of 16th-note triplets in 6 Steps', () => {
      expect(subdivisionsOf(monomyth, 5)).toEqual([6, 6, 6, 6, 6, 6]);
    });

    it('opens a Beat no Subdivision fits with the fewest Off-grid Notes, ties going to the earlier', () => {
      // In the last two Beats, 3 and 6 Steps each leave one Off-grid Note.
      expect(subdivisionsOf(monomyth, 16)).toEqual([6, 6, 3, 3, 3, 3]);
      expect(offGridTicksOf(monomyth, 16)).toEqual([50760, 51080]);
      // In the fourth Beat, every Subdivision leaves the same four.
      expect(subdivisionsOf(monomyth, 29)).toEqual([3, 3, 3, 4, 3, 3]);
    });
  });

  describe('on Rudimental Ritual', () => {
    const rudimental = openFixture('rudimental-ritual.chart');

    it('opens each Beat with the Subdivision leaving the fewest Off-grid Notes', () => {
      expect(subdivisionsOf(rudimental, 1)).toEqual([4, 4, 4, 6]);
      expect(offGridTicksOf(rudimental, 1)).toEqual([1520]);
      expect(subdivisionsOf(rudimental, 10)).toEqual([4, 6, 6, 4]);
      expect(offGridTicksOf(rudimental, 10)).toEqual([7952, 8240]);
    });

    it('opens an empty Measure in 16ths', () => {
      expect(subdivisionsOf(rudimental, 0)).toEqual([4, 4, 4, 4]);
    });
  });

  describe('on a Drum part of its own', () => {
    const note = (tick: number, marks: Partial<Note> = {}): Note => ({
      tick,
      drum: 'snare',
      accent: false,
      ghost: false,
      doubleKick: false,
      flam: false,
      ...marks,
    });
    const drumPartOf = (
      notes: Note[],
      timeSig: [number, number] = [4, 4],
      resolution = 480,
    ) =>
      makeDrumPart({
        resolution,
        timeSignatures: [
          { tick: 0, numerator: timeSig[0], denominator: timeSig[1] },
        ],
        notes,
      });

    it('has one row per Drum in the Kit, top to bottom as on the staff', () => {
      expect(measureGrid(drumPartOf([note(0)]), 0).drums).toEqual([
        'crash',
        'hihat',
        'ride',
        'tom1',
        'tom2',
        'snare',
        'tom3',
        'kick',
      ]);
      // A five-lane Kit has no ride and no tom1.
      expect(measureGrid(openFixture('the-kill.mid', true), 1).drums).toEqual([
        'crash',
        'hihat',
        'tom2',
        'snare',
        'tom3',
        'kick',
      ]);
      // A Kit without pro drums has no cymbals.
      expect(measureGrid(openFixture('close-strokes.chart'), 0).drums).toEqual([
        'tom1',
        'tom2',
        'snare',
        'tom3',
        'kick',
      ]);
    });

    it('splits a compound Beat into 6 or 12 Steps', () => {
      // 6/8 at 480 ticks per quarter: two Beats of 720 ticks.
      const grid = measureGrid(drumPartOf([note(0), note(60)], [6, 8]), 0);

      expect(grid.beats).toEqual([
        expect.objectContaining({ startTick: 0, subdivision: 12 }),
        expect.objectContaining({ startTick: 720, subdivision: 6 }),
      ]);
      expect(grid.beats[1].stepTicks).toEqual([
        720, 840, 960, 1080, 1200, 1320,
      ]);
    });

    it("puts a Note on a Step only when its tick is the Step's rounded tick", () => {
      // At 100 ticks per Beat, 8th-note triplets fall on 0, 33 and 67.
      const grid = measureGrid(drumPartOf([note(0), note(67)], [4, 4], 100), 0);

      expect(grid.beats[0].subdivision).toBe(3);
      expect(grid.beats[0].stepTicks).toEqual([0, 33, 67]);
      expect(
        grid.notes.map(({ tick, beat, step }) => [tick, beat, step]),
      ).toEqual([
        [0, 0, 0],
        [67, 0, 2],
      ]);

      const offGrid = measureGrid(drumPartOf([note(66)], [4, 4], 100), 0);

      expect(offGrid.notes[0].step).toBeUndefined();
    });

    it('places an Off-grid Note at its true position in its Beat', () => {
      const grid = measureGrid(drumPartOf([note(480 + 200)]), 0);

      expect(grid.notes).toEqual([
        expect.objectContaining({ tick: 680, beat: 1, step: undefined }),
      ]);
      expect(grid.notes[0].position).toBeCloseTo(200 / 480);
    });

    it('draws a Note charted just before a Beat in that Beat, as notation does', () => {
      const grid = measureGrid(drumPartOf([note(479)]), 0);

      expect(grid.notes).toEqual([
        expect.objectContaining({ tick: 479, beat: 1, step: undefined }),
      ]);
      expect(grid.notes[0].position).toBeCloseTo(-1 / 480);
    });

    it('offers 4, 3, 6 or 8 Steps for a simple Beat and 6 or 12 for a compound one', () => {
      const simple = measureGrid(drumPartOf([note(0)]), 0);
      const compound = measureGrid(drumPartOf([note(0)], [6, 8]), 0);

      expect(simple.beats.map((beat) => beat.subdivisions)).toEqual(
        Array(4).fill([4, 3, 6, 8]),
      );
      expect(compound.beats.map((beat) => beat.subdivisions)).toEqual(
        Array(2).fill([6, 12]),
      );
    });

    it('splits a Beat into the Subdivision chosen for it, leaving every Note where it is', () => {
      // 8th-note triplets in the first Beat, 16ths in the second.
      const drumPart = drumPartOf([note(0), note(160), note(480 + 120)]);
      const grid = measureGrid(drumPart, 0, [4, 3]);

      expect(grid.beats.map((beat) => beat.subdivision)).toEqual([4, 3, 4, 4]);
      expect(grid.beats[1].stepTicks).toEqual([480, 640, 800]);
      expect(
        grid.notes.map(({ tick, beat, step }) => [tick, beat, step]),
      ).toEqual([
        [0, 0, 0],
        [160, 0, undefined],
        [600, 1, undefined],
      ]);
      expect(grid.notes[1].position).toBeCloseTo(160 / 480);
    });

    it('keeps a Flam as one Note on one Step', () => {
      const grid = measureGrid(drumPartOf([note(120, { flam: true })]), 0);

      expect(grid.notes).toEqual([
        expect.objectContaining({ tick: 120, step: 1, flam: true }),
      ]);
    });
  });
});
