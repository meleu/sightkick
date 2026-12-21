import { Difficulty } from 'scan-chart';
import { ScoreData, Song } from './types';

/** Whether a difficulty's Edited Drum part is played or Outdated. */
export type EditedState = 'current' | 'outdated';

/**
 * The Drum part `song` would play at `difficulty`: whether it has an Edited
 * Drum part there, and the High score of the part that would be played. An
 * Outdated Edited Drum part leaves the Original Drum part to play.
 */
export function drumPartToPlay(
  song: Pick<Song, 'scoreData' | 'editedDrumParts' | 'outdatedEditedDrumParts'>,
  difficulty: Difficulty,
): { edited?: EditedState; highScore?: ScoreData } {
  const part = song.editedDrumParts?.[difficulty];
  const original = song.scoreData?.[difficulty];

  if (!part) {
    return { edited: undefined, highScore: original };
  }

  return song.outdatedEditedDrumParts?.includes(difficulty)
    ? { edited: 'outdated', highScore: original }
    : { edited: 'current', highScore: part.highScore };
}
