import { beatsPerMeasure } from './grid';
import { Measure } from './types';

/** What to write above one place of a Measure. See GLOSSARY.md. */
export interface Count {
  /** The tick of its Note, or of its Beat when nothing is played there. */
  tick: number;
  text: string;
  /** A silent number is the number of a Beat that starts with no Note. */
  kind: 'number' | 'silentNumber' | 'other';
}

/** Whether two ticks are the same place, since drawn ticks are rounded. */
export function isSameTick(a: number, b: number): boolean {
  return Math.abs(a - b) < 1;
}

/** The Counts of a Measure, in order. */
export function countsFor(measure: Measure): Count[] {
  const { startTick, endTick, timeSig, notes } = measure;
  const [numerator, denominator] = timeSig;
  const span = endTick - startTick;
  const ticksPerNumber = span / numerator;
  const played = notes.filter(({ isRest }) => !isRest).map(({ tick }) => tick);
  /** Which number a tick falls under, from 0. */
  const numberAt = (tick: number) => {
    const nearest = Math.round((tick - startTick) / ticksPerNumber);

    return isSameTick(tick, startTick + nearest * ticksPerNumber)
      ? nearest
      : Math.floor((tick - startTick) / ticksPerNumber);
  };
  const isAt = (tick: number, position: number) =>
    isSameTick(tick, startTick + (numberAt(tick) + position) * ticksPerNumber);
  /** Whether a number has a Note that 8th triplets have no place for. */
  const needsSixteenthTriplets = (number: number) =>
    played.some(
      (tick) =>
        numberAt(tick) === number &&
        ![0, 1 / 3, 2 / 3].some((position) => isAt(tick, position)),
    );
  const textAt = (tick: number): string | undefined => {
    if (isAt(tick, 0)) {
      return `${numberAt(tick) + 1}`;
    }

    if (isAt(tick, 1 / 2)) {
      return '&';
    }

    if (denominator >= 8) {
      return undefined;
    }

    if (isAt(tick, 1 / 4)) {
      return 'e';
    }

    if (isAt(tick, 3 / 4)) {
      return 'a';
    }

    if (isAt(tick, 1 / 6)) {
      return 'trip';
    }

    if (isAt(tick, 5 / 6)) {
      return 'let';
    }

    if (isAt(tick, 1 / 3)) {
      return needsSixteenthTriplets(numberAt(tick)) ? 'let' : 'trip';
    }

    if (isAt(tick, 2 / 3)) {
      return needsSixteenthTriplets(numberAt(tick)) ? 'trip' : 'let';
    }

    return undefined;
  };
  const playedCounts = played.flatMap((tick): Count[] => {
    const text = textAt(tick);

    return text
      ? [{ tick, text, kind: isAt(tick, 0) ? 'number' : 'other' }]
      : [];
  });
  const beats = beatsPerMeasure(measure);
  const silentCounts = Array.from({ length: beats }, (_, beat) => ({
    tick: startTick + (beat * span) / beats,
    text: `${(beat * numerator) / beats + 1}`,
    kind: 'silentNumber' as const,
  })).filter(({ tick }) => !played.some((note) => isSameTick(note, tick)));

  return [...playedCounts, ...silentCounts].sort((a, b) => a.tick - b.tick);
}
