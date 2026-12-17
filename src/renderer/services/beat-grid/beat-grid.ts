import { DrumPart } from '../../../chart-parser/drum-part';
import { Measure } from '../../../chart-parser/types';
import { Beat, CountInInfo } from './types';
import { DEFAULT_COUNT_IN } from './constants';

export function beatCountFor(measure: Measure): number {
  const numerator = measure.timeSig?.[0] ?? 4;

  return measure.isCompound ? numerator / 3 : numerator;
}

export function getBeatGrid(drumPart: DrumPart): Beat[] {
  const { measures } = drumPart;
  const beats: Beat[] = [];

  for (let m = 0; m < measures.length; m += 1) {
    const measure = measures[m];
    const count = beatCountFor(measure);
    const span = measure.endTick - measure.startTick;
    const boundary = measures[m + 1]?.startTick ?? measure.endTick;

    for (let i = 0; i < count; i += 1) {
      const tick = measure.startTick + (span * i) / count;

      if (tick >= boundary) {
        break;
      }

      beats.push({
        timeSeconds: drumPart.tickToSeconds(tick),
        isDownbeat: i === 0,
      });
    }
  }

  return beats;
}

export function getCountInInfo(
  startTick: number,
  drumPart: DrumPart,
): CountInInfo {
  const measure = drumPart.measureAt(startTick) ?? drumPart.measures[0];

  if (!measure) {
    return DEFAULT_COUNT_IN;
  }

  const beats = beatCountFor(measure);
  const measureSeconds =
    drumPart.tickToSeconds(measure.endTick) -
    drumPart.tickToSeconds(measure.startTick);

  return { beats, beatDurationSeconds: measureSeconds / beats };
}
