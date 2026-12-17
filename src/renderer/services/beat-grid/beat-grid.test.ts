import { describe, expect, it } from 'vitest';
import { Measure } from '../../../chart-parser/types';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { beatCountFor, getBeatGrid, getCountInInfo } from './beat-grid';

function measure(
  startTick: number,
  endTick: number,
  timeSig: [number, number],
  isCompound = false,
): Measure {
  return { startTick, endTick, timeSig, isCompound } as unknown as Measure;
}

describe('beat-grid', () => {
  it('counts simple meters by the numerator', () => {
    expect(beatCountFor(measure(0, 1920, [4, 4]))).toBe(4);
    expect(beatCountFor(measure(0, 1440, [3, 4]))).toBe(3);
    expect(beatCountFor(measure(0, 1680, [7, 8]))).toBe(7);
  });

  it('counts compound meters by the dotted beat', () => {
    expect(beatCountFor(measure(0, 1440, [6, 8], true))).toBe(2);
    expect(beatCountFor(measure(0, 2160, [9, 8], true))).toBe(3);
    expect(beatCountFor(measure(0, 2880, [12, 8], true))).toBe(4);
  });

  it('places a beat on every beat, accenting the downbeat', () => {
    const beats = getBeatGrid(makeDrumPart([measure(0, 1920, [4, 4])]));

    expect(beats.map((b) => b.timeSeconds)).toEqual([
      expect.closeTo(0),
      expect.closeTo(0.5),
      expect.closeTo(1),
      expect.closeTo(1.5),
    ]);
    expect(beats.map((b) => b.isDownbeat)).toEqual([true, false, false, false]);
  });

  it('groups a compound 6/8 bar into two dotted beats', () => {
    const beats = getBeatGrid(makeDrumPart([measure(0, 1440, [6, 8], true)]));

    expect(beats).toHaveLength(2);
    expect(beats[0].isDownbeat).toBe(true);
    expect(beats[1].isDownbeat).toBe(false);
    expect(beats[1].timeSeconds).toBeCloseTo(0.75);
  });

  it('spans consecutive measures', () => {
    const beats = getBeatGrid(
      makeDrumPart([measure(0, 1920, [4, 4]), measure(1920, 3840, [4, 4])]),
    );

    expect(beats).toHaveLength(8);
    expect(beats[4].isDownbeat).toBe(true);
    expect(beats[4].timeSeconds).toBeCloseTo(2);
  });

  it('does not emit duplicate or backwards beats across an overlapping mid-measure time-signature change', () => {
    const beats = getBeatGrid(
      makeDrumPart([measure(0, 3360, [7, 4]), measure(960, 2160, [5, 8])]),
    );
    const times = beats.map((b) => b.timeSeconds);

    for (let i = 1; i < times.length; i += 1) {
      expect(times[i]).toBeGreaterThan(times[i - 1]);
    }

    expect(times.filter((t) => Math.abs(t - 1) < 1e-6)).toHaveLength(1);
    expect(beats.filter((b) => b.isDownbeat)).toHaveLength(2);
  });

  it('derives the count-in from the starting measure', () => {
    const info = getCountInInfo(0, makeDrumPart([measure(0, 1920, [4, 4])]));

    expect(info.beats).toBe(4);
    expect(info.beatDurationSeconds).toBeCloseTo(0.5);
  });

  it('derives a compound count-in at the dotted-beat tempo', () => {
    const info = getCountInInfo(
      0,
      makeDrumPart([measure(0, 1440, [6, 8], true)]),
    );

    expect(info.beats).toBe(2);
    expect(info.beatDurationSeconds).toBeCloseTo(0.75);
  });

  it('derives the count-in from the later measure where two overlap', () => {
    const part = makeDrumPart([
      measure(0, 1920, [4, 4]),
      measure(960, 2400, [3, 4]),
    ]);

    expect(getCountInInfo(959, part).beats).toBe(4);
    expect(getCountInInfo(960, part).beats).toBe(3);
  });

  it('counts in with the first measure outside the Drum part', () => {
    const part = makeDrumPart([
      measure(0, 1440, [3, 4]),
      measure(1440, 3360, [4, 4]),
    ]);

    expect(getCountInInfo(9999, part).beats).toBe(3);
  });
});
