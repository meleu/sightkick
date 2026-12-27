import {
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
} from 'react';

/** How long a finger is held before it counts as a long press. */
const LONG_PRESS_MS = 500;
/** How far a held finger may tremble, in pixels, before it counts as moving. */
const TREMBLE_PX = 10;

/** What a secondary press does to the pressed element, at a viewport position. */
export type OnSecondaryPress = (
  pressed: HTMLElement,
  x: number,
  y: number,
) => void;

/**
 * Lifting the finger that is down on `target` clicks nothing. A finger's
 * mouse events and click only follow a `touchend` that wasn't prevented.
 */
function preventNextTap(target: EventTarget) {
  const touch = new AbortController();
  const listen = (type: string, listener: (event: Event) => void) =>
    target.addEventListener(type, listener, { signal: touch.signal });

  // Listened to on the element itself, which gets the event even if the long
  // press removed it from the page.
  listen('touchend', (event) => {
    event.preventDefault();
    touch.abort();
  });
  listen('touchcancel', () => touch.abort());
}

/** Whether a `contextmenu` event comes from a finger rather than a mouse. */
function isByFinger({ nativeEvent }: MouseEvent): boolean {
  return (
    (nativeEvent as Partial<globalThis.PointerEvent>).pointerType === 'touch'
  );
}

/** Keeps the browser's own long-press menu away, but not its right-click menu. */
export function preventLongPressMenu(event: MouseEvent) {
  if (isByFinger(event)) {
    event.preventDefault();
  }
}

/**
 * The props that let an element be right-clicked with a mouse or long-pressed
 * with a finger. The input used for each press decides, not the device, so a
 * touchscreen laptop has both. A long press never also clicks the element, and
 * moving the finger cancels it.
 */
export function useSecondaryPress(onSecondaryPress: OnSecondaryPress) {
  /** The finger being held, until it's lifted, moves or becomes a long press. */
  const held = useRef<{
    x: number;
    y: number;
    timer: ReturnType<typeof setTimeout>;
    longPress(): void;
  }>(null);
  const release = useCallback(() => {
    clearTimeout(held.current?.timer);
    held.current = null;
  }, []);

  useEffect(() => release, [release]);

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      release();

      if (event.pointerType !== 'touch' || !event.isPrimary) {
        return;
      }

      const { currentTarget, target, clientX: x, clientY: y } = event;
      const longPress = () => {
        release();
        preventNextTap(target);
        onSecondaryPress(currentTarget, x, y);
      };

      held.current = {
        x,
        y,
        timer: setTimeout(longPress, LONG_PRESS_MS),
        longPress,
      };
    },
    onPointerMove: ({ clientX, clientY }: PointerEvent) => {
      if (
        held.current &&
        Math.hypot(clientX - held.current.x, clientY - held.current.y) >
          TREMBLE_PX
      ) {
        release();
      }
    },
    onPointerUp: release,
    onPointerCancel: release,
    onContextMenu: (event: MouseEvent<HTMLElement>) => {
      event.preventDefault();

      if (isByFinger(event)) {
        // Some browsers report a long press too, before or after the timer.
        held.current?.longPress();
      } else {
        onSecondaryPress(event.currentTarget, event.clientX, event.clientY);
      }
    },
  };
}
