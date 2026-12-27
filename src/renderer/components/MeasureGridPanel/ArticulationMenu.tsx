import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { Articulation } from '../../services/edit-session';

/** The Articulations the menu offers, in order, with what each is called. */
const ARTICULATIONS: readonly [Articulation, string][] = [
  ['normal', 'Normal'],
  ['accent', 'Accent'],
  ['ghost', 'Ghost'],
  ['flam', 'Flam'],
];

/** Stops the click of the press under way, if it ends in one. */
function swallowClick() {
  const press = new AbortController();
  const listen = (type: string, listener: (event: Event) => void) =>
    document.addEventListener(type, listener, {
      capture: true,
      signal: press.signal,
    });

  listen('click', (event) => {
    event.stopPropagation();
    event.preventDefault();
    press.abort();
  });
  // A press can end without a click, such as a drag, and a finger's click
  // comes well after it was lifted. So wait until the next press starts.
  listen('pointerdown', () => press.abort());
  listen('keydown', () => press.abort());
}

interface Props {
  /** Where the menu opens, in viewport pixels. */
  x: number;
  y: number;
  /** The Cell or Off-grid Note the menu opened from. */
  openerRef: RefObject<HTMLElement | null>;
  /** The Articulation of the Note the menu is for, or undefined on an empty Cell. */
  current: Articulation | undefined;
  onPick(articulation: Articulation): void;
  /**
   * Called on Escape, a press outside the menu, focus leaving it, or a
   * scroll that moves its opener. `returnFocus` is true only for Escape,
   * where focus stays with the Grid.
   */
  onClose(returnFocus: boolean): void;
}

/**
 * A menu of the Articulations a Note can be struck with, one to pick. It
 * opens with the checked Articulation focused, or the first, and the arrow
 * keys move through them, wrapping around. It stays inside the window.
 */
export function ArticulationMenu({
  x,
  y,
  openerRef,
  current,
  onPick,
  onClose,
}: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const { width, height } = menuRef.current!.getBoundingClientRect();

    setPosition({
      left: Math.max(0, Math.min(x, window.innerWidth - width)),
      top: Math.max(0, Math.min(y, window.innerHeight - height)),
    });
  }, [x, y]);

  const items = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]',
      ) ?? [],
    );
  const focusBy = (offset: number) => {
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);

    all.at((at + offset) % all.length)?.focus();
  };

  useEffect(() => {
    const at = ARTICULATIONS.findIndex(
      ([articulation]) => articulation === current,
    );

    items()[Math.max(at, 0)]?.focus();
    // Focus only as the menu opens; it reopens for each Note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // The press that closes the menu does nothing else, so clicking or tapping
    // another Cell doesn't also add or remove its Note.
    const closeOutside = (event: PointerEvent) => {
      if (menuRef.current?.contains(event.target as Node)) {
        return;
      }

      if (event.button === 0) {
        swallowClick();
      }

      onClose(false);
    };
    // The sheet music also scrolls by itself to show the Measure just opened,
    // and a scroll from before the menu opened can be reported after it. Only
    // one that moves the opener leaves the menu in the wrong place.
    const openedAt = openerRef.current?.getBoundingClientRect();
    const closeOnScroll = () => {
      const now = openerRef.current?.getBoundingClientRect();

      if (now?.left !== openedAt?.left || now?.top !== openedAt?.top) {
        onClose(false);
      }
    };

    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('scroll', closeOnScroll, { capture: true });

    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('scroll', closeOnScroll, { capture: true });
    };
  }, [onClose, openerRef]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Articulation"
      className="fixed z-50 flex flex-col rounded-sm border border-border bg-surface py-1 shadow-lg"
      style={position}
      onBlur={(event) => {
        if (!menuRef.current?.contains(event.relatedTarget as Node | null)) {
          onClose(false);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose(true);
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          focusBy(1);
        } else if (event.key === 'ArrowUp') {
          event.preventDefault();
          focusBy(-1);
        } else if (event.key === 'Enter') {
          // Picked here rather than by the button's own click, so it happens once.
          event.preventDefault();
          (document.activeElement as HTMLButtonElement | null)?.click();
        }
      }}
    >
      {ARTICULATIONS.map(([articulation, name]) => (
        <button
          key={articulation}
          type="button"
          role="menuitemradio"
          aria-checked={articulation === current}
          className="px-3 py-1 pointer-coarse:py-3 text-left text-xs cursor-pointer hover:bg-fill focus:bg-fill focus:outline-none"
          onClick={() => onPick(articulation)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
