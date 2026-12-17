/** The first index the predicate holds for, or `length` if there is none. */
export function lowerBound(
  length: number,
  isAtOrAfter: (index: number) => boolean,
): number {
  let lo = 0;
  let hi = length;

  while (lo < hi) {
    const mid = (lo + hi) >>> 1;

    if (isAtOrAfter(mid)) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }

  return lo;
}
