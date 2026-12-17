import { DrumPart } from './drum-part';
import { Measure, ParsedChart } from './types';

interface DrumPartTiming {
  resolution?: number;
  tempos?: { tick: number; beatsPerMinute: number; msTime: number }[];
}

/** A Drum part with these measures, at 480 ticks per beat and 120 BPM. */
export function makeDrumPart(
  measures: Measure[] = [],
  {
    resolution = 480,
    tempos = [{ tick: 0, beatsPerMinute: 120, msTime: 0 }],
  }: DrumPartTiming = {},
): DrumPart {
  return new DrumPart({
    resolution,
    tempos: tempos as ParsedChart['tempos'],
    measures,
  });
}
