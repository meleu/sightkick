import themedark from './theme';
import { ControlMapping, InputElement } from '../types';
import type { Drum } from '../chart-parser/kit';
import { ControlCategory, MappingElement } from './types';
import { SheetMusicColors } from '../chart-parser/renderer';
import { groupBy } from 'es-toolkit';
import {
  faAnglesRight,
  faArrowDown,
  faArrowLeft,
  faArrowRight,
  faArrowUp,
  faBook,
  faCheck,
  faChevronLeft,
  faCircle,
  faDumbbell,
  faPause,
  faSnowflake,
  faSort,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';

/** How each Drum is shown, in the order the kit is listed. */
const DRUM_DISPLAY: Record<Drum, Omit<MappingElement, 'value'>> = {
  hihat: {
    displayName: 'Hi-Hat',
    color: 'var(--color-yellow)',
    icon: faXmark,
    type: 'cymbal',
  },
  ride: {
    displayName: 'Ride',
    color: 'var(--color-blue)',
    icon: faXmark,
    type: 'cymbal',
  },
  crash: {
    displayName: 'Crash',
    color: 'var(--color-green)',
    icon: faXmark,
    type: 'cymbal',
  },
  snare: {
    displayName: 'Snare',
    color: 'var(--color-red)',
    icon: faCircle,
    type: 'drum',
  },
  tom1: {
    displayName: 'Tom 1',
    icon: faCircle,
    color: 'var(--color-yellow)',
    type: 'drum',
  },
  tom2: {
    displayName: 'Tom 2',
    icon: faCircle,
    color: 'var(--color-blue)',
    type: 'drum',
  },
  tom3: {
    displayName: 'Tom 3',
    icon: faCircle,
    color: 'var(--color-green)',
    type: 'drum',
  },
  kick: {
    displayName: 'Kick',
    icon: faCircle,
    color: 'var(--color-orange)',
    type: 'drum',
  },
};

export const SHEET_MUSIC_COLORS: SheetMusicColors = {
  note: themedark.color.ink,
  stave: themedark.color.textMuted,
};

export const KIT_ELEMENTS = new Map<InputElement, MappingElement>(
  (Object.keys(DRUM_DISPLAY) as Drum[]).map(
    (drum): [InputElement, MappingElement] => [
      drum,
      { value: drum, ...DRUM_DISPLAY[drum] },
    ],
  ),
);

export const CONTROL_ELEMENTS: MappingElement[] = [
  {
    value: 'up',
    displayName: 'Up',
    color: themedark.color.textMuted,
    icon: faArrowUp,
    category: 'shared',
    type: 'control',
  },
  {
    value: 'down',
    displayName: 'Down',
    color: themedark.color.textMuted,
    icon: faArrowDown,
    category: 'shared',
    type: 'control',
  },
  {
    value: 'left',
    displayName: 'Left',
    color: themedark.color.textMuted,
    icon: faArrowLeft,
    category: 'game',
    type: 'control',
  },
  {
    value: 'right',
    displayName: 'Right',
    color: themedark.color.textMuted,
    icon: faArrowRight,
    category: 'game',
    type: 'control',
  },
  {
    value: 'confirm',
    displayName: 'Confirm',
    color: themedark.color.textMuted,
    icon: faCheck,
    category: 'shared',
    type: 'control',
  },
  {
    value: 'back',
    displayName: 'Back',
    color: themedark.color.textMuted,
    icon: faChevronLeft,
    category: 'shared',
    type: 'control',
  },
  {
    value: 'difficulty',
    displayName: 'Difficulty',
    color: themedark.color.textMuted,
    icon: faDumbbell,
    category: 'library',
    type: 'control',
  },
  {
    value: 'library',
    displayName: 'Library',
    color: themedark.color.textMuted,
    icon: faBook,
    category: 'library',
    type: 'control',
  },
  {
    value: 'sort',
    displayName: 'Sort',
    color: themedark.color.textMuted,
    icon: faSort,
    category: 'library',
    type: 'control',
  },
  {
    value: 'pause',
    displayName: 'Pause',
    color: themedark.color.textMuted,
    icon: faPause,
    category: 'game',
    type: 'control',
  },
  {
    value: 'faster',
    displayName: 'Faster',
    color: themedark.color.textMuted,
    icon: faAnglesRight,
    category: 'game',
    type: 'control',
  },
  {
    value: 'slower',
    displayName: 'Slower',
    color: themedark.color.textMuted,
    icon: faSnowflake,
    category: 'game',
    type: 'control',
  },
];

export const GROUPED_CONTROL_ELEMENTS = groupBy(
  CONTROL_ELEMENTS,
  (e) => e.category!,
);

export const CONTROL_CATEGORIES = new Map<
  keyof ControlMapping,
  ControlCategory
>(CONTROL_ELEMENTS.map((e) => [e.value as keyof ControlMapping, e.category!]));

export const CATEGORY_CONFLICTS: Record<ControlCategory, ControlCategory[]> = {
  shared: ['shared', 'library', 'game'],
  library: ['shared', 'library'],
  game: ['shared', 'game'],
};
