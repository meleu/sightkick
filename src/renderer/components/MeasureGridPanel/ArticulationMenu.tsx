import { useEffect, useRef } from 'react';
import type { Articulation } from '../../services/edit-session';

/** The Articulations the menu offers, in order, with what each is called. */
const ARTICULATIONS: readonly [Articulation, string][] = [
  ['normal', 'Normal'],
  ['accent', 'Accent'],
  ['ghost', 'Ghost'],
  ['flam', 'Flam'],
];

interface Props {
  /** Where the menu opens, in viewport pixels. */
  x: number;
  y: number;
  /** The Articulation of the Note the menu is for, or undefined on an empty Step. */
  current: Articulation | undefined;
  onPick(articulation: Articulation): void;
  /** Called on Escape or a press outside the menu. */
  onClose(): void;
}

/**
 * A menu of the Articulations a Note can be struck with, one to pick. It
 * opens with the checked Articulation focused, or the first, and the arrow
 * keys move through them, wrapping around.
 */
export function ArticulationMenu({ x, y, current, onPick, onClose }: Props) {
  const menuRef = useRef<HTMLDivElement>(null);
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
    const closeOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('pointerdown', closeOutside);

    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Articulation"
      className="fixed z-50 flex flex-col rounded-sm border border-border bg-surface py-1 shadow-lg"
      style={{ left: x, top: y }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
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
          className="px-3 py-1 text-left text-xs cursor-pointer hover:bg-fill focus:bg-fill focus:outline-none"
          onClick={() => onPick(articulation)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
