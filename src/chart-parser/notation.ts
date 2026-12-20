import {
  Measure,
  MeasureFrame,
  DrawnNote,
  Note,
  TimeSignature,
  Timing,
  TupletMeta,
} from './types';
import { Drum, notationKey } from './kit';

const DEFAULT_BPM = 120;

/**
 * Clone Hero drum midi -> sheet music model.
 *
 * Every charted Note is a zero-length midi event, so rhythm has to be
 * inferred. The pipeline:
 *
 *  1. Map each Note's Drum to a drum staff key.
 *     Drum notation puts everything on one voice with stems down, so kicks,
 *     snares, toms and cymbals that share a tick become a single chord.
 *  2. Build measures/beats from the time signature track.
 *  3. Per beat, collapse Notes too close to separate without ever dropping one:
 *     different drums become a chord, the same drum a flam (earlier Note kept as
 *     a grace note). This guarantees the remaining onsets are separable.
 *  4. Notate each beat by generating candidate notations — every whole-beat
 *     subdivision (straight, triplet, quintuplet, septuplet, ...) plus recursive
 *     half-splits — and picking the lowest `complexity + λ·distortion`. An exact
 *     chart reproduces literally (zero distortion); a messy off-grid chart is
 *     regularized only when that buys enough readability. Tuplet groups are
 *     emitted as explicit metadata.
 */

/** One Drum struck at an onset, with the notation key it is drawn on. */
interface Stroke {
  key: string;
  drum: Drum;
  accent: boolean;
  ghost: boolean;
}

/**
 * The Notes at one moment, drawn as a single chord. `graceNotes` are earlier
 * strokes of the same Drums, collapsed into this chord as flams.
 */
interface Onset {
  tick: number;
  strokes: Stroke[];
  graceNotes?: Stroke[][];
}

interface Meter {
  beatsPerMeasure: number;
  beatTicks: number;
  beatFraction: number;
  isCompound: boolean;
}

interface NotationInfo {
  notatedDivisor: number;
  tuplet: { numNotes: number; notesOccupied: number } | null;
}

/**
 * One way to notate a span: notes/rests plus the tuplet groups they belong to.
 * `complexity` (how busy/ugly the result looks) and `dispSum` (how far onsets
 * were moved from their literal ticks) feed the cost function; the lowest-cost
 * candidate for a span wins.
 */
interface Candidate {
  events: DrawnNote[];
  tuplets: TupletMeta[];
  complexity: number;
  dispSum: number;
  onsetCount: number;
}

interface BeatLocation {
  measureIndex: number;
  beatIndex: number;
}

const REST_KEY = 'b/4';
// Whole-span subdivisions offered in a simple (non-compound) meter, keyed by the
// number of slots. `notatedDivisor` is the binary value the written notes are
// drawn from; the remaining scaling is carried by the tuplet ratio.
const SIMPLE_DIVISORS: { [slots: number]: NotationInfo } = {
  1: { notatedDivisor: 1, tuplet: null },
  2: { notatedDivisor: 2, tuplet: null },
  3: { notatedDivisor: 2, tuplet: { numNotes: 3, notesOccupied: 2 } },
  4: { notatedDivisor: 4, tuplet: null },
  5: { notatedDivisor: 4, tuplet: { numNotes: 5, notesOccupied: 4 } },
  6: { notatedDivisor: 4, tuplet: { numNotes: 6, notesOccupied: 4 } },
  7: { notatedDivisor: 4, tuplet: { numNotes: 7, notesOccupied: 4 } },
  8: { notatedDivisor: 8, tuplet: null },
  16: { notatedDivisor: 16, tuplet: null },
};
// Whole-span subdivisions in a compound (dotted-beat) meter. Dividing a dotted
// value by these yields plain/dotted durations, so no tuplets are needed.
const COMPOUND_DIVISORS: { [slots: number]: NotationInfo } = {
  1: { notatedDivisor: 1, tuplet: null },
  2: { notatedDivisor: 2, tuplet: null },
  3: { notatedDivisor: 3, tuplet: null },
  4: { notatedDivisor: 4, tuplet: null },
  6: { notatedDivisor: 6, tuplet: null },
  12: { notatedDivisor: 12, tuplet: null },
};

// Cost-function weights — the "look and feel" knobs. A candidate's cost is
// `complexity + LAMBDA · meanDistortion`. Complexity sums filler rests wedged
// between hits, sub-16th note values, distinct durations, and raw symbol count;
// distortion is the mean tick displacement of onsets from their literal
// positions as a fraction of a beat. "Prefer the original unless it's a mess"
// falls out for free: an exact chart has zero distortion and minimal complexity,
// so it always wins; a messy literal reading only loses when a simpler grid is
// cheap enough to justify the movement.
export const W_FILL = 3.0;

const W_FINE = 2.0;
const W_VAR = 1.0;
const W_EVT = 0.5;
const W_SPLIT = 0.5;
const LAMBDA = 35;
const TUPLET_DISTORTION_WEIGHT = 3;
const BASE_DURATIONS: Array<[number, string]> = [
  [1, 'w'],
  [1 / 2, 'h'],
  [1 / 4, 'q'],
  [1 / 8, '8'],
  [1 / 16, '16'],
  [1 / 32, '32'],
  [1 / 64, '64'],
];
// Note/rest value sizes (in grid slots) we are willing to merge into a single
// written duration, largest first.
const CHUNK_SIZES = [16, 12, 8, 6, 4, 3, 2, 1];
const KEY_LETTERS = ['c', 'd', 'e', 'f', 'g', 'a', 'b'];

function approxEqual(a: number, b: number) {
  return Math.abs(a - b) < Math.max(a, b) * 1e-9;
}

/**
 * Express a fraction of a whole note as a single written duration, if
 * possible: either a plain binary value or a single-dotted one.
 */
function namedDuration(
  fraction: number,
): { duration: string; dots: number } | null {
  const match = BASE_DURATIONS.find(
    ([base]) =>
      approxEqual(fraction, base) || approxEqual(fraction, base * 1.5),
  );

  if (!match) {
    return null;
  }

  return {
    duration: match[1],
    dots: approxEqual(fraction, match[0]) ? 0 : 1,
  };
}

function isPowerOfTwo(value: number) {
  return Number.isInteger(Math.log2(value));
}

/**
 * The slot index multiple a chunk of the given size must start on. Binary
 * chunks sit on multiples of their own size, dotted chunks (3·2^k slots) on
 * multiples of 2^(k+1) — e.g. a dotted eighth among 16ths can start on the
 * beat or on the "and", but not on an off 16th.
 */
function chunkAlignment(size: number) {
  return isPowerOfTwo(size) ? size : (size / 3) * 2;
}

/**
 * Greedily split `span` grid slots starting at `startSlot` into the fewest
 * metrically aligned written durations. `slotFraction` is the written value
 * of one slot as a fraction of a whole note.
 */
function chunkSpan(
  startSlot: number,
  span: number,
  slotFraction: number,
  allowDotted: boolean,
): number[] {
  const fits = (candidate: number, position: number, remaining: number) => {
    if (candidate > remaining || position % chunkAlignment(candidate)) {
      return false;
    }

    const named = namedDuration(candidate * slotFraction);

    return named !== null && (allowDotted || named.dots === 0);
  };
  const chunks: number[] = [];
  let position = startSlot;
  let remaining = span;

  while (remaining > 0) {
    const currentPosition = position;
    const currentRemaining = remaining;
    const size =
      CHUNK_SIZES.find((candidate) =>
        fits(candidate, currentPosition, currentRemaining),
      ) ?? 1;

    chunks.push(size);
    position += size;
    remaining -= size;
  }

  return chunks;
}

function keyPitch(key: string) {
  const [letter, octave] = key.split('/');

  return Number(octave) * 7 + KEY_LETTERS.indexOf(letter);
}

/** The first stroke on each key, in order. */
function onePerKey(strokes: Stroke[]): Stroke[] {
  const byKey = new Map<string, Stroke>();

  strokes.forEach((stroke) => {
    if (!byKey.has(stroke.key)) {
      byKey.set(stroke.key, stroke);
    }
  });

  return [...byKey.values()];
}

/** The first stroke on each key, bottom to top. */
function byPitch(strokes: Stroke[]): Stroke[] {
  return onePerKey(strokes).sort((a, b) => keyPitch(a.key) - keyPitch(b.key));
}

function drumsOf(strokes: Stroke[]): Drum[] {
  return [...new Set(strokes.map((stroke) => stroke.drum))];
}

/**
 * How an onset is drawn: its keys and its Drums, bottom to top, and which of
 * them are accented or ghosted. Grace notes are drawn but have no Drums.
 */
function drawnChord(
  onset: Onset,
): Omit<DrawnNote, 'duration' | 'dots' | 'isRest' | 'tick' | 'tupletId'> {
  const strokes = byPitch(onset.strokes);
  const accented = onset.strokes.filter((stroke) => stroke.accent);
  const ghosted = onset.strokes.filter((stroke) => stroke.ghost);
  const chord: ReturnType<typeof drawnChord> = {
    notes: strokes.map((stroke) => stroke.key),
    drums: drumsOf(strokes),
  };

  if (onset.graceNotes) {
    chord.graceNotes = onset.graceNotes.map((grace) =>
      byPitch(grace).map((stroke) => stroke.key),
    );
  }

  if (accented.length > 0) {
    chord.accents = accented.map((stroke) => stroke.key);
    chord.accentedDrums = drumsOf(accented);
  }

  if (ghosted.length > 0) {
    chord.ghosts = ghosted.map((stroke) => stroke.key);
    chord.ghostedDrums = drumsOf(ghosted);
  }

  return chord;
}

function rest(tick: number, duration: string, dots: number): DrawnNote {
  return { notes: [REST_KEY], drums: [], duration, dots, isRest: true, tick };
}

/**
 * Collapse the onsets of one beat that fall in the same finest-resolution slot,
 * without ever dropping a hit. Two onsets too close to separate become either a
 * chord (different drums — meant to be simultaneous) or a flam (same drum — the
 * earlier hit is kept as a grace note on the later one). After this every
 * returned onset occupies a distinct finest-grid slot, so the grid fitter can
 * always give each its own position. `finestDivisions` is the finest subdivision
 * the meter offers (the resolution floor).
 *
 * A Flam Note already draws its grace note from its flam flag, yet this still
 * finds close strokes on the same Drum itself, for the Notes no Flam covers:
 * three or more close strokes, which `readFlams` leaves as separate Notes, and
 * two close strokes an edit writes, which `DrumPart.withNotesIn` keeps as two
 * Notes. `mergedFill` uses the same rule, through `resolveCluster`. Issue #11
 * asked notation to use the flag "instead of" this; it was kept on purpose, so
 * these strokes are drawn as before. The Close Strokes golden snapshot guards
 * the drawing of three close strokes.
 */
function resolveNearCoincidence(
  onsets: Onset[],
  beatStart: number,
  beatTicks: number,
  finestDivisions: number,
): Onset[] {
  const slotOf = (tick: number) =>
    finestPositionInBeat(tick, beatStart, beatTicks, finestDivisions);
  const clusters: Onset[][] = [];

  onsets.forEach((onset) => {
    const last = clusters[clusters.length - 1];

    if (last && slotOf(last[0].tick) === slotOf(onset.tick)) {
      last.push(onset);
    } else {
      clusters.push([onset]);
    }
  });

  return clusters.map(resolveCluster);
}

/**
 * Where in its Beat a tick is drawn, on the finest grid notation can draw for
 * the meter.
 */
function finestPositionInBeat(
  tick: number,
  beatStart: number,
  beatTicks: number,
  finestDivisions: number,
): number {
  const spacing = beatTicks / finestDivisions;

  return Math.min(
    finestDivisions - 1,
    Math.max(0, Math.round((tick - beatStart) / spacing)),
  );
}

function finestDivisionsOf(meter: Meter): number {
  const divisors = meter.isCompound ? COMPOUND_DIVISORS : SIMPLE_DIVISORS;

  return Math.max(...Object.keys(divisors).map(Number));
}

function resolveCluster(cluster: Onset[]): Onset {
  if (cluster.length === 1) {
    return cluster[0];
  }

  // Grace notes an onset already carries come just before it, in order.
  const occurrences = cluster.flatMap((onset) => [
    ...(onset.graceNotes ?? []).flatMap((strokes, index, all) =>
      strokes.map((stroke) => ({
        tick: onset.tick - (all.length - index) * 1e-3,
        stroke,
      })),
    ),
    ...onset.strokes.map((stroke) => ({ tick: onset.tick, stroke })),
  ]);
  // For each drum, its latest occurrence is the main hit; earlier repeats of the
  // same drum become grace notes.
  const lastTickByKey = new Map<string, number>();

  occurrences.forEach(({ tick, stroke: { key } }) => {
    lastTickByKey.set(key, Math.max(lastTickByKey.get(key) ?? -Infinity, tick));
  });

  const isMain = ({ tick, stroke }: (typeof occurrences)[number]) =>
    tick === lastTickByKey.get(stroke.key);
  const mains = occurrences.filter(isMain).map(({ stroke }) => stroke);
  const strokes = onePerKey(mains).map((stroke) => ({
    ...stroke,
    accent: mains.some((main) => main.key === stroke.key && main.accent),
    ghost: mains.some((main) => main.key === stroke.key && main.ghost),
  }));
  const graceByTick = new Map<number, Stroke[]>();

  occurrences.forEach((occurrence) => {
    if (!isMain(occurrence)) {
      const grace = graceByTick.get(occurrence.tick) ?? [];

      grace.push({ ...occurrence.stroke, accent: false, ghost: false });
      graceByTick.set(occurrence.tick, grace);
    }
  });

  const graceNotes = [...graceByTick.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, grace]) => byPitch(grace));

  return {
    tick: cluster[cluster.length - 1].tick,
    strokes,
    graceNotes: graceNotes.length > 0 ? graceNotes : undefined,
  };
}

function makeMeter(timeSig: [number, number], ppq: number): Meter {
  const [numerator, denominator] = timeSig;
  const pulseTicks = (ppq * 4) / denominator;
  const isCompound = denominator >= 8 && numerator >= 6 && numerator % 3 === 0;
  const beatsPerMeasure = isCompound ? numerator / 3 : numerator;
  const beatTicks = isCompound ? pulseTicks * 3 : pulseTicks;

  return {
    beatsPerMeasure,
    beatTicks,
    beatFraction: beatTicks / (ppq * 4),
    isCompound,
  };
}

function halvingsPast16th(duration: string): number {
  if (duration === '32') {
    return 1;
  }

  if (duration === '64') {
    return 2;
  }

  return 0;
}

/** How busy/ugly a notated span looks; higher is worse. */
export function complexityOf(events: DrawnNote[]): number {
  let fine = 0;
  const values = new Set<string>();
  let firstHit = -1;
  let lastHit = -1;

  events.forEach((event, index) => {
    fine += halvingsPast16th(event.duration);
    values.add(`${event.duration}.${event.dots}`);

    if (!event.isRest) {
      if (firstHit === -1) {
        firstHit = index;
      }

      lastHit = index;
    }
  });

  // A rest is "filler" if it is wedged between hits (a hit before and after);
  // leading and trailing rests are real silence, not clutter.
  let filler = 0;

  for (let i = firstHit + 1; i < lastHit; i += 1) {
    if (events[i].isRest) {
      filler += 1;
    }
  }

  return (
    W_FILL * filler +
    W_FINE * fine +
    W_VAR * Math.max(0, values.size - 1) +
    W_EVT * events.length
  );
}

function candidateCost(candidate: Candidate, beatTicks: number): number {
  const distortion = candidate.onsetCount
    ? candidate.dispSum / candidate.onsetCount / beatTicks
    : 0;
  const distortionWeight =
    candidate.tuplets.length > 0 ? LAMBDA * TUPLET_DISTORTION_WEIGHT : LAMBDA;

  return candidate.complexity + distortionWeight * distortion;
}

function restFill(startTick: number, fraction: number): Candidate {
  const named = namedDuration(fraction) ?? { duration: 'q', dots: 0 };

  return {
    events: [rest(Math.round(startTick), named.duration, named.dots)],
    tuplets: [],
    complexity: 0,
    dispSum: 0,
    onsetCount: 0,
  };
}

/**
 * The span's onsets written as one note at its start: a chord, with earlier
 * repeats of a drum as grace notes. Used when no grid and no split can give
 * each onset its own slot, which happens when two onsets sit in neighbouring
 * finest-grid slots inside a span too short to hold both. Every onset counts
 * toward the displacement, so this only wins when nothing else can.
 */
function mergedFill(
  onsets: Onset[],
  startTick: number,
  fraction: number,
): Candidate {
  const merged = resolveCluster(onsets);
  const named = namedDuration(fraction) ?? { duration: 'q', dots: 0 };
  const tick = Math.round(startTick);
  const events: DrawnNote[] = [
    {
      ...drawnChord(merged),
      duration: named.duration,
      dots: named.dots,
      isRest: false,
      tick,
    },
  ];

  return {
    events,
    tuplets: [],
    complexity: complexityOf(events),
    dispSum: onsets.reduce(
      (sum, onset) => sum + Math.abs(onset.tick - tick),
      0,
    ),
    onsetCount: onsets.length,
  };
}

/**
 * Notate a span on a single uniform grid of `divisions` slots. Returns null if
 * the grid can't represent the span (two onsets land in one slot, or the slot
 * value isn't a writable duration). Each note tiles up to the next onset's slot,
 * so there are no filler rests beyond what an awkward gap forces.
 */
function buildGrid(
  onsets: Onset[],
  startTick: number,
  durationTicks: number,
  fraction: number,
  divisions: number,
  info: NotationInfo,
  nextId: () => number,
): Candidate | null {
  const slotFraction = fraction / info.notatedDivisor;

  if (!namedDuration(slotFraction)) {
    return null;
  }

  const spacing = durationTicks / divisions;
  const slotOf = (tick: number) =>
    Math.min(
      divisions - 1,
      Math.max(0, Math.round((tick - startTick) / spacing)),
    );
  const slots = onsets.map((onset) => slotOf(onset.tick));

  if (new Set(slots).size !== slots.length) {
    return null;
  }

  const occupants = new Map<number, Onset>();
  let dispSum = 0;

  slots.forEach((slot, index) => {
    occupants.set(slot, onsets[index]);
    dispSum += Math.abs(startTick + slot * spacing - onsets[index].tick);
  });

  const boundaries = [...new Set([0, ...slots])].sort((a, b) => a - b);
  const events: DrawnNote[] = [];

  boundaries.forEach((boundary, index) => {
    const next = boundaries[index + 1] ?? divisions;
    const onset = occupants.get(boundary);
    let slot = boundary;

    chunkSpan(boundary, next - boundary, slotFraction, true).forEach(
      (size, chunkIndex) => {
        const named = namedDuration(size * slotFraction);

        if (named) {
          const tick = Math.round(startTick + slot * spacing);

          events.push(
            !onset || chunkIndex > 0
              ? rest(tick, named.duration, named.dots)
              : {
                  ...drawnChord(onset),
                  duration: named.duration,
                  dots: named.dots,
                  isRest: false,
                  tick,
                },
          );
        }

        slot += size;
      },
    );
  });

  if (events.filter((event) => !event.isRest).length !== onsets.length) {
    return null;
  }

  const tuplets: TupletMeta[] = [];

  if (info.tuplet && events.length > 1) {
    const id = nextId();

    events.forEach((event) => {
      event.tupletId = id;
    });
    tuplets.push({
      id,
      numNotes: info.tuplet.numNotes,
      notesOccupied: info.tuplet.notesOccupied,
    });
  }

  return {
    events,
    tuplets,
    complexity: complexityOf(events),
    dispSum,
    onsetCount: onsets.length,
  };
}

/**
 * Best notation of one span: try every whole-span grid the meter offers, plus a
 * recursive split into halves, and keep the lowest-cost candidate. Completeness
 * is structural — every candidate writes every onset (in its own slot, or
 * merged into one chord by mergedFill), so a note is never dropped regardless
 * of which candidate wins.
 */
function notateSpan(
  onsets: Onset[],
  startTick: number,
  durationTicks: number,
  fraction: number,
  divisors: { [slots: number]: NotationInfo },
  minSpacing: number,
  beatTicks: number,
  allowSplit: boolean,
  nextId: () => number,
): Candidate {
  if (onsets.length === 0) {
    return restFill(startTick, fraction);
  }

  const candidates: Candidate[] = [];

  Object.keys(divisors).forEach((key) => {
    const divisions = Number(key);

    if (durationTicks / divisions < minSpacing - 1e-9) {
      return;
    }

    const info = divisors[divisions];

    // Only use a quintuplet/septuplet when the onsets actually fill it; a prime
    // tuplet held loosely (e.g. 6 even notes forced into a 7:4) is a misfit that
    // should decompose or use a binary grid instead.
    if (
      info.tuplet &&
      (divisions === 5 || divisions === 7) &&
      onsets.length < divisions
    ) {
      return;
    }

    const candidate = buildGrid(
      onsets,
      startTick,
      durationTicks,
      fraction,
      divisions,
      info,
      nextId,
    );

    if (candidate) {
      candidates.push(candidate);
    }
  });

  if (
    allowSplit &&
    onsets.length > 1 &&
    namedDuration(fraction / 2) &&
    durationTicks / 2 >= minSpacing - 1e-9
  ) {
    const mid = startTick + durationTicks / 2;
    const tolerance = durationTicks / 32;
    const left = onsets.filter((onset) => mid - onset.tick > tolerance);
    const right = onsets.filter((onset) => mid - onset.tick <= tolerance);
    const leftC = notateSpan(
      left,
      startTick,
      durationTicks / 2,
      fraction / 2,
      divisors,
      minSpacing,
      beatTicks,
      true,
      nextId,
    );
    const rightC = notateSpan(
      right,
      mid,
      durationTicks / 2,
      fraction / 2,
      divisors,
      minSpacing,
      beatTicks,
      true,
      nextId,
    );
    const events = [...leftC.events, ...rightC.events];

    candidates.push({
      events,
      tuplets: [...leftC.tuplets, ...rightC.tuplets],
      complexity: complexityOf(events) + W_SPLIT,
      dispSum: leftC.dispSum + rightC.dispSum,
      onsetCount: leftC.onsetCount + rightC.onsetCount,
    });
  }

  if (candidates.length === 0) {
    return mergedFill(onsets, startTick, fraction);
  }

  let best = candidates[0];
  let bestCost = candidateCost(best, beatTicks);

  for (let i = 1; i < candidates.length; i += 1) {
    const cost = candidateCost(candidates[i], beatTicks);

    if (cost < bestCost) {
      best = candidates[i];
      bestCost = cost;
    }
  }

  return best;
}

interface RestValue {
  ticks: number;
  duration: string;
  dots: number;
  align: number; // the offset multiple this value may start on
}

// Rest durations largest-first, plain and single-dotted, for re-grouping a run
// of consecutive rests. A dotted value must start on a multiple of twice its
// base (a dotted quarter on a beat or the "and", not an off-beat).
function restValues(ppq: number): RestValue[] {
  const whole = ppq * 4;
  const bases: Array<[number, string]> = [
    [whole, 'w'],
    [whole / 2, 'h'],
    [whole / 4, 'q'],
    [whole / 8, '8'],
    [whole / 16, '16'],
    [whole / 32, '32'],
    [whole / 64, '64'],
  ];
  const values: RestValue[] = [];

  bases.forEach(([ticks, duration]) => {
    values.push({ ticks, duration, dots: 0, align: ticks });
    values.push({ ticks: ticks * 1.5, duration, dots: 1, align: ticks * 2 });
  });

  return values.sort((a, b) => b.ticks - a.ticks);
}

/**
 * Fill `[spanStart, spanEnd)` of silence with the fewest metrically legal rests.
 * Each rest must align to its own grid, and (in meters with an even number of
 * beats) may not cross the measure midpoint unless it starts at the barline —
 * so beats 2–3 of 4/4 stay two quarter rests rather than a half rest that hides
 * the downbeat of beat 3.
 */
function fillRestSpan(
  spanStart: number,
  spanEnd: number,
  measureStart: number,
  measureTicks: number,
  values: RestValue[],
  guardMid: boolean,
): DrawnNote[] {
  const mid = measureStart + measureTicks / 2;
  const out: DrawnNote[] = [];
  let pos = spanStart;
  let safety = 0;

  while (pos < spanEnd - 1e-6 && safety < 128) {
    safety += 1;

    const start = pos;
    const remaining = spanEnd - start;
    const offset = start - measureStart;
    const choice =
      values.find((value) => {
        if (value.ticks > remaining + 1e-6) {
          return false;
        }

        const m = offset % value.align;

        if (m > 1e-6 && value.align - m > 1e-6) {
          return false;
        }

        if (
          guardMid &&
          start < mid - 1e-6 &&
          start + value.ticks > mid + 1e-6 &&
          Math.abs(start - measureStart) > 1e-6
        ) {
          return false;
        }

        return true;
      }) ?? values[values.length - 1];

    out.push(rest(Math.round(pos), choice.duration, choice.dots));
    pos += choice.ticks;
  }

  return out;
}

/**
 * Re-group each maximal run of plain rests in a measure so consecutive rests
 * built by different parts of the pipeline (a silent beat next to a beat's
 * leading rest) combine into the fewest legal values. Rests that belong to a
 * tuplet are left untouched.
 */
function mergeMeasureRests(
  notes: DrawnNote[],
  measureStart: number,
  measureTicks: number,
  ppq: number,
  guardMid: boolean,
): DrawnNote[] {
  const values = restValues(ppq);
  const out: DrawnNote[] = [];
  let i = 0;

  while (i < notes.length) {
    const note = notes[i];

    if (note.isRest && note.tupletId === undefined) {
      let j = i;

      while (
        j < notes.length &&
        notes[j].isRest &&
        notes[j].tupletId === undefined
      ) {
        j += 1;
      }

      const spanEnd =
        j < notes.length ? notes[j].tick : measureStart + measureTicks;

      out.push(
        ...fillRestSpan(
          note.tick,
          spanEnd,
          measureStart,
          measureTicks,
          values,
          guardMid,
        ),
      );
      i = j;
    } else {
      out.push(note);
      i += 1;
    }
  }

  return out;
}

/**
 * Lay out the Measures of a Drum part from its time signatures, up to
 * `endTick`. Where a time signature changes mid-measure, the measure before it
 * is still drawn in full, so the two overlap.
 */
export function layoutMeasures(
  timeSignatures: readonly TimeSignature[],
  endTick: number,
  ppq: number,
): MeasureFrame[] {
  const frames: MeasureFrame[] = [];
  const sigs =
    timeSignatures.length > 0
      ? timeSignatures
      : [{ tick: 0, numerator: 4, denominator: 4 }];
  let startTick = 0;

  sigs.forEach((sigData, index) => {
    const timeSig: [number, number] = [sigData.numerator, sigData.denominator];
    const meter = makeMeter(timeSig, ppq);
    const measureTicks = meter.beatsPerMeasure * meter.beatTicks;
    const sectionTicks = (sigs[index + 1]?.tick ?? endTick) - sigData.tick;
    const numberOfMeasures = Math.max(
      0,
      Math.ceil(sectionTicks / measureTicks - 1e-9),
    );

    for (let measure = 0; measure < numberOfMeasures; measure += 1) {
      frames.push({
        timeSig,
        hasClef: frames.length === 0,
        sigChange: measure === 0,
        isCompound: meter.isCompound,
        startTick,
        endTick: startTick + measureTicks,
      });
      startTick += measureTicks;
    }

    // Re-anchor to the next sig's actual tick. A sig change that lands
    // mid-measure makes Math.ceil round the section up to a full measure,
    // pushing the accumulated startTick past the next sig. Snapping here
    // contains the drift to this section instead of shifting every
    // subsequent measure boundary for the rest of the chart.
    startTick = sigs[index + 1]?.tick ?? startTick;
  });

  return frames;
}

/**
 * Finds the Measure a Note charted at a tick is drawn in, or undefined when
 * there are no Measures.
 */
export function noteMeasureFinder(
  frames: readonly MeasureFrame[],
  ppq: number,
): (tick: number) => number | undefined {
  const meters = frames.map((frame) => makeMeter(frame.timeSig, ppq));

  return (tick) =>
    frames.length > 0 ? findBeat(frames, meters, tick).measureIndex : undefined;
}

/**
 * The beat a tick falls in. A tick within a small tolerance before a beat
 * boundary belongs to the next beat, which catches negative humanization jitter
 * at beat and measure boundaries.
 */
function findBeat(
  frames: readonly MeasureFrame[],
  meters: readonly Meter[],
  tick: number,
): BeatLocation {
  let low = 0;
  let high = frames.length - 1;
  let measureIndex = frames.length - 1;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);

    if (frames[mid].startTick <= tick) {
      measureIndex = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  const measure = frames[measureIndex];
  const meter = meters[measureIndex];
  let beatIndex = Math.min(
    meter.beatsPerMeasure - 1,
    Math.max(0, Math.floor((tick - measure.startTick) / meter.beatTicks)),
  );
  const beatEnd = measure.startTick + (beatIndex + 1) * meter.beatTicks;

  if (beatEnd - tick <= meter.beatTicks / 32) {
    if (beatIndex + 1 < meter.beatsPerMeasure) {
      beatIndex += 1;
    } else if (measureIndex + 1 < frames.length) {
      return { measureIndex: measureIndex + 1, beatIndex: 0 };
    }
  }

  return { measureIndex, beatIndex };
}

/**
 * Reads Notes on the same Drum too close to tell apart as one Flam Note: two
 * Notes at the same finest position in their Beat. The later Note is
 * kept, with its marks, and becomes the Flam. Three or more such Notes are not
 * a Flam and stay apart. See GLOSSARY.md. A kick and a double kick are two
 * pedals, never a Flam.
 *
 * Notation still draws the earlier of three or more such Notes as grace notes
 * on the last (see `resolveNearCoincidence`).
 */
export function readFlams(
  frames: readonly MeasureFrame[],
  ppq: number,
  sortedNotes: readonly Note[],
): Note[] {
  if (frames.length === 0) {
    return [...sortedNotes];
  }

  const meters = frames.map((frame) => makeMeter(frame.timeSig, ppq));
  const kept: (Note | null)[] = [...sortedNotes];
  const runByKey = new Map<string, { indices: number[]; position: string }>();
  const collapsePair = ({ indices }: { indices: number[] }) => {
    if (indices.length === 2) {
      kept[indices[0]] = null;
      kept[indices[1]] = { ...sortedNotes[indices[1]], flam: true };
    }
  };

  sortedNotes.forEach((note, index) => {
    const { measureIndex, beatIndex } = findBeat(frames, meters, note.tick);
    const meter = meters[measureIndex];
    const beatStart =
      frames[measureIndex].startTick + beatIndex * meter.beatTicks;
    const position = `${measureIndex}:${beatIndex}:${finestPositionInBeat(
      note.tick,
      beatStart,
      meter.beatTicks,
      finestDivisionsOf(meter),
    )}`;
    const key = notationKey(note.drum, note.doubleKick);
    const run = runByKey.get(key);

    if (run?.position === position) {
      run.indices.push(index);
    } else {
      if (run) {
        collapsePair(run);
      }

      runByKey.set(key, { indices: [index], position });
    }
  });

  runByKey.forEach(collapsePair);

  return kept.filter((note): note is Note => note !== null);
}

interface NotationSource extends Pick<Timing, 'resolution'> {
  /** Without tempos, no Measure gets a tempo mark. */
  tempos?: Timing['tempos'];
  frames: readonly MeasureFrame[];
  /** Sorted by tick. */
  notes: readonly Note[];
  /** The id of the first tuplet. Defaults to 0. */
  firstTupletId?: number;
}

/** Draws a Drum part's Notes into its Measures. */
export class Notation {
  measures: Measure[];

  /**
   * The first tuplet id each Measure could use, then the first id after the
   * last Measure. Measure `i` uses ids from `tupletIdStarts[i]` up to
   * `tupletIdStarts[i + 1]`. Tuplets are numbered across the whole Drum part.
   */
  tupletIdStarts: number[] = [];

  private ppq: number;

  private meters: Meter[];

  private nextTupletId: number;

  constructor({
    resolution,
    tempos,
    frames,
    notes,
    firstTupletId = 0,
  }: NotationSource) {
    this.ppq = resolution;
    this.nextTupletId = firstTupletId;
    this.meters = frames.map((frame) => makeMeter(frame.timeSig, resolution));
    this.measures = frames.map((frame) => ({
      timeSig: frame.timeSig,
      sigChange: frame.sigChange,
      hasClef: frame.hasClef,
      isCompound: frame.isCompound,
      startTick: frame.startTick,
      endTick: frame.endTick,
      notes: [],
      tuplets: [],
    }));

    this.buildMeasures(this.collectOnsets(notes));

    if (tempos) {
      this.assignTempos(tempos);
    }
  }

  private assignTempos(tempos: Timing['tempos']) {
    const sorted = [...(tempos ?? [])].sort((a, b) => a.tick - b.tick);
    let cursor = 0;
    let previousBpm: number | undefined;

    this.measures.forEach((measure, index) => {
      while (
        cursor + 1 < sorted.length &&
        sorted[cursor + 1].tick <= measure.startTick
      ) {
        cursor += 1;
      }

      const pulseBpm = sorted[cursor]?.beatsPerMinute ?? DEFAULT_BPM;

      if (previousBpm === undefined || !approxEqual(pulseBpm, previousBpm)) {
        const meter = this.meters[index];

        measure.tempo = {
          bpm:
            Math.round((meter.isCompound ? pulseBpm / 3 : pulseBpm) * 100) /
            100,
          duration: 'q',
          dots: meter.isCompound ? 1 : 0,
        };
      }

      previousBpm = pulseBpm;
    });
  }

  /**
   * One onset per tick, its Notes drawn as a chord in the order given, with
   * the grace notes of its Flams.
   */
  private collectOnsets(notes: readonly Note[]): Onset[] {
    const onsets: Onset[] = [];

    notes.forEach((note) => {
      let onset = onsets[onsets.length - 1];

      if (onset?.tick !== note.tick) {
        onset = { tick: note.tick, strokes: [] };
        onsets.push(onset);
      }

      const stroke = {
        key: notationKey(note.drum, note.doubleKick),
        drum: note.drum,
        accent: note.accent,
        ghost: note.ghost,
      };

      onset.strokes.push(stroke);

      // A Flam's first stroke is drawn as a grace note, without its marks.
      if (note.flam) {
        const [grace = []] = onset.graceNotes ?? [];

        grace.push({ ...stroke, accent: false, ghost: false });
        onset.graceNotes = [grace];
      }
    });

    return onsets;
  }

  private buildMeasures(onsets: Onset[]) {
    this.tupletIdStarts = [this.nextTupletId];

    if (this.measures.length === 0) {
      return;
    }

    const buckets = this.bucketOnsets(onsets);

    this.measures.forEach((measure, measureIndex) => {
      this.buildMeasure(measure, measureIndex, buckets[measureIndex]);
      this.tupletIdStarts.push(this.nextTupletId);
    });
  }

  private buildMeasure(
    measure: Measure,
    measureIndex: number,
    beatOnsets: Onset[][],
  ) {
    const meter = this.meters[measureIndex];

    if (beatOnsets.every((beat) => beat.length === 0)) {
      measure.notes = [rest(measure.startTick, 'w', 0)];
      measure.tuplets = [];

      return;
    }

    const { notes, tuplets } = this.buildMeasureNotes(
      measure,
      meter,
      beatOnsets,
    );

    measure.notes = mergeMeasureRests(
      notes,
      measure.startTick,
      measure.endTick - measure.startTick,
      this.ppq,
      meter.beatsPerMeasure % 2 === 0,
    );
    measure.tuplets = tuplets;
  }

  /** Distribute onsets into [measure][beat] buckets. */
  private bucketOnsets(onsets: Onset[]): Onset[][][] {
    const buckets = this.measures.map((_, measureIndex) =>
      new Array(this.meters[measureIndex].beatsPerMeasure)
        .fill(null)
        .map(() => [] as Onset[]),
    );

    onsets.forEach((onset) => {
      const { measureIndex, beatIndex } = findBeat(
        this.measures,
        this.meters,
        onset.tick,
      );

      buckets[measureIndex][beatIndex].push(onset);
    });

    return buckets;
  }

  private buildMeasureNotes(
    measure: Measure,
    meter: Meter,
    beatOnsets: Onset[][],
  ): { notes: DrawnNote[]; tuplets: TupletMeta[] } {
    const notes: DrawnNote[] = [];
    const tuplets: TupletMeta[] = [];
    const divisors = meter.isCompound ? COMPOUND_DIVISORS : SIMPLE_DIVISORS;
    const finest = finestDivisionsOf(meter);
    const minSpacing = meter.beatTicks / finest;
    const nextId = () => {
      const id = this.nextTupletId;

      this.nextTupletId += 1;

      return id;
    };
    let beatIndex = 0;

    while (beatIndex < meter.beatsPerMeasure) {
      if (beatOnsets[beatIndex].length === 0) {
        let run = 1;

        while (
          beatIndex + run < meter.beatsPerMeasure &&
          beatOnsets[beatIndex + run].length === 0
        ) {
          run += 1;
        }

        // Collapse the run of silent beats into as few rests as the meter
        // allows. Dotted rests read poorly in simple meters but are the norm
        // in compound ones.
        let slot = beatIndex;

        chunkSpan(beatIndex, run, meter.beatFraction, meter.isCompound).forEach(
          (size) => {
            const named = namedDuration(size * meter.beatFraction);

            if (named) {
              notes.push(
                rest(
                  Math.round(measure.startTick + slot * meter.beatTicks),
                  named.duration,
                  named.dots,
                ),
              );
            }

            slot += size;
          },
        );
        beatIndex += run;
      } else {
        const beatStart = measure.startTick + beatIndex * meter.beatTicks;
        const resolved = resolveNearCoincidence(
          beatOnsets[beatIndex],
          beatStart,
          meter.beatTicks,
          finest,
        );
        const candidate = notateSpan(
          resolved,
          beatStart,
          meter.beatTicks,
          meter.beatFraction,
          divisors,
          minSpacing,
          meter.beatTicks,
          !meter.isCompound,
          nextId,
        );

        notes.push(...candidate.events);
        tuplets.push(...candidate.tuplets);
        beatIndex += 1;
      }
    }

    return { notes, tuplets };
  }
}
