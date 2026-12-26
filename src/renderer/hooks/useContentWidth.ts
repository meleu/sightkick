import { RefObject, useEffect, useState } from 'react';

/** How long a width has to hold before it counts, in ms. */
const SETTLE_MS = 100;

/**
 * The width inside an element's padding, kept up to date while `enabled`. It is
 * undefined until measured, and waits for a resize to settle, since dragging a
 * window's edge changes it many times a second.
 */
export function useContentWidth(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
): number | undefined {
  const [width, setWidth] = useState<number>();

  useEffect(() => {
    if (!enabled || !ref.current) {
      return;
    }

    let measured = false;
    let settling: ReturnType<typeof setTimeout> | undefined;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      clearTimeout(settling);

      // An element that isn't shown has no width to fit.
      if (contentRect.width <= 0) {
        return;
      }

      if (measured) {
        settling = setTimeout(() => setWidth(contentRect.width), SETTLE_MS);
      } else {
        measured = true;
        setWidth(contentRect.width);
      }
    });

    observer.observe(ref.current);

    return () => {
      clearTimeout(settling);
      observer.disconnect();
    };
  }, [ref, enabled]);

  return width;
}
