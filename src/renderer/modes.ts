import { GameMode, PlayheadStyle } from './types';

export interface ModePolicy {
  player: 'default' | 'speed';
  scoring: boolean;
  finishAfterLastNote: boolean;
  allowScrubbing: boolean;
  looping: boolean;
  speedControl: boolean;
  playheadOverride?: PlayheadStyle;
  parkAtStartOnEnd: boolean;
  /** Whether the player may edit the Drum part (see GLOSSARY.md). */
  editing: boolean;
}

export const MODE_POLICIES: Record<GameMode, ModePolicy> = {
  perform: {
    player: 'default',
    scoring: true,
    finishAfterLastNote: true,
    allowScrubbing: false,
    looping: false,
    speedControl: false,
    parkAtStartOnEnd: false,
    editing: false,
  },
  practice: {
    player: 'speed',
    scoring: false,
    finishAfterLastNote: false,
    allowScrubbing: true,
    looping: true,
    speedControl: true,
    playheadOverride: 'Cursor',
    parkAtStartOnEnd: true,
    editing: true,
  },
};

export function resolveModePolicy(gameMode: GameMode | undefined): ModePolicy {
  return MODE_POLICIES[gameMode ?? 'perform'];
}

/** What a click on a Measure means: loop it, play from it, or edit it. */
export type MeasureClickIntent = 'loop' | 'play-from-here' | 'edit';

/** The player's state when a Measure is clicked. */
export interface MeasureClickContext {
  isLooping: boolean;
  isDev: boolean;
  isEditing?: boolean;
}

/**
 * Resolves a Measure click to a single intent under the mode policy, or
 * `undefined` when the click does nothing.
 */
export function measureClickIntent(
  policy: ModePolicy,
  { isLooping, isDev, isEditing = false }: MeasureClickContext,
): MeasureClickIntent | undefined {
  if (policy.editing && isEditing) {
    return 'edit';
  }

  if (policy.looping && isLooping) {
    return 'loop';
  }

  if (policy.allowScrubbing || isDev) {
    return 'play-from-here';
  }

  return undefined;
}
