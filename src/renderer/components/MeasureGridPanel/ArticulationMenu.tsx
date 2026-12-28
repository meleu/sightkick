import type { ComponentProps } from 'react';
import type { Articulation } from '../../services/edit-session';
import { PopupMenu, popupMenuItemClass } from './PopupMenu';

/** The Articulations the menu offers, in order, with what each is called. */
const ARTICULATIONS: readonly [Articulation, string][] = [
  ['normal', 'Normal'],
  ['accent', 'Accent'],
  ['ghost', 'Ghost'],
  ['flam', 'Flam'],
];

interface Props
  extends Pick<
    ComponentProps<typeof PopupMenu>,
    'x' | 'y' | 'openerRef' | 'onClose'
  > {
  /** The Articulation of the Note the menu is for, or undefined on an empty Cell. */
  current: Articulation | undefined;
  onPick(articulation: Articulation): void;
}

/** A menu of the Articulations a Note can be struck with, one to pick. */
export function ArticulationMenu({ current, onPick, ...menu }: Props) {
  return (
    <PopupMenu label="Articulation" {...menu}>
      {ARTICULATIONS.map(([articulation, name]) => (
        <button
          key={articulation}
          type="button"
          role="menuitemradio"
          aria-checked={articulation === current}
          className={popupMenuItemClass}
          onClick={() => onPick(articulation)}
        >
          {name}
        </button>
      ))}
    </PopupMenu>
  );
}
