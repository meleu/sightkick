/** Lyrics are hard to read any smaller, so past this they overlap. */
const MIN_LYRIC_SIZE = 8;
/** What keeps two syllables apart: about a space, in px. */
const GAP = 4;

interface SungText {
  /** The centre of the text when nothing is in its way. */
  x: number;
  /** How wide it is at the full font size. */
  width: number;
}

/**
 * Makes room for the Lyrics of a row, given in order. Texts that would overlap
 * are moved as little as possible, keeping their order and staying within the
 * row. When the row is too short for all of them they are shrunk, and when that
 * isn't enough they overlap evenly.
 */
export function layOutLyrics(
  texts: SungText[],
  rowWidth: number,
  fullSize: number,
): { size: number; xs: number[] } {
  if (texts.length === 0) {
    return { size: fullSize, xs: [] };
  }

  const gaps = (texts.length - 1) * GAP;
  const fullWidth = texts.reduce((sum, { width }) => sum + width, 0);
  const shrink = Math.min(
    1,
    Math.max(
      MIN_LYRIC_SIZE / fullSize,
      (rowWidth - gaps) / Math.max(fullWidth, 1),
    ),
  );
  const halves = texts.map(({ width }) => (width * shrink) / 2);
  // How far each centre must be from the first one.
  const offsets: number[] = [];

  halves.forEach((half, i) => {
    offsets.push(i === 0 ? 0 : offsets[i - 1] + halves[i - 1] + GAP + half);
  });

  const lastOffset = offsets[offsets.length - 1];
  const room = Math.max(0, rowWidth - halves[0] - halves[halves.length - 1]);
  const squeeze = lastOffset > room ? room / lastOffset : 1;
  // Without its offset, a centre only has to be no less than the one before it.
  const wanted = texts.map(({ x }, i) => x - offsets[i] * squeeze);
  const first = halves[0];
  const last = Math.max(first, first + room - lastOffset * squeeze);
  const xs = closestAscending(wanted).map(
    (x, i) => Math.min(last, Math.max(first, x)) + offsets[i] * squeeze,
  );

  return { size: fullSize * shrink, xs: keepInside(xs, halves, rowWidth) };
}

/**
 * Moves in any text that sticks out of the row, which only a long one among
 * overlapping ones does. Those beyond it move along, to stay in order.
 */
function keepInside(xs: number[], halves: number[], rowWidth: number) {
  const inside = [...xs];
  let highest = Infinity;
  let lowest = 0;

  for (let i = inside.length - 1; i >= 0; i -= 1) {
    highest = Math.min(highest, rowWidth - halves[i]);
    inside[i] = Math.min(inside[i], highest);
  }

  return inside.map((x, i) => {
    lowest = Math.max(lowest, halves[i]);

    return Math.max(x, lowest);
  });
}

/**
 * The closest values that never go down. Each run that does is levelled at its
 * average, together with any run before it that this one then falls below.
 */
function closestAscending(values: number[]): number[] {
  const runs: { sum: number; count: number }[] = [];
  const average = ({ sum, count }: { sum: number; count: number }) =>
    sum / count;

  values.forEach((value) => {
    let run = { sum: value, count: 1 };

    while (runs.length > 0 && average(runs[runs.length - 1]) > average(run)) {
      const before = runs.pop()!;

      run = { sum: before.sum + run.sum, count: before.count + run.count };
    }

    runs.push(run);
  });

  return runs.flatMap((run) => Array<number>(run.count).fill(average(run)));
}
