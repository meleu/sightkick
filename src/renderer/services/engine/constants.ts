import { PlaybackSnapshot } from './types';

export const HIT_TOLERANCE_SECONDS = 0.1;

export const ACCENT_VALUE_THRESHOLD = 90;

export const GHOST_VALUE_THRESHOLD = 70;

export const ACTIVE_CLASS = 'vf-note-active';

export const POP_CLASS = 'vf-note-pop';

export const MISS_CLASS = 'vf-note-miss';

export const HIT_CLASS = 'vf-note-hit';

export const MISSED_CLASS = 'vf-note-missed';

/** The Count or syllable at the playhead. */
export const BELOW_ACTIVE_CLASS = 'vf-below-active';

/** A Count or syllable the playhead has passed. */
export const BELOW_PAST_CLASS = 'vf-below-past';

export const LOOKAHEAD_SECONDS = 0.2;

/** A click later than this is skipped instead of sounding late. */
export const MISSED_CLICK_SECONDS = 0.1;

export const COUNT_IN_MIN_VOLUME = 0.7;

/**
 * How far, as a share of the sheet's height, the focused Measure is kept from
 * the sheet's top and bottom edges before the sheet scrolls to it.
 */
export const FOCUS_MARGIN_RATIO = 0.25;

export const CLICK_GAIN_RAMP_SECONDS = 0.03;

export const SNAPSHOT_KEYS: (keyof PlaybackSnapshot)[] = [
  'state',
  'isPlaying',
  'isCounting',
  'isStarted',
  'isEnded',
  'countInBeat',
  'countInBeatMs',
  'isReady',
  'duration',
];
