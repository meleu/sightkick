import { describe, expect, it } from 'vitest';
import { drumPartToPlay } from './drumPartToPlay';
import { EditedDrumPart, Song } from './types';

const FINGERPRINT = { chartHash: 'abc', proDrums: true, fiveLaneDrums: false };
const PERFECT = { hitNotes: 100, totalNotes: 100, falseHits: 0 };
const POOR = { hitNotes: 45, totalNotes: 100, falseHits: 0 };
const EDITED: EditedDrumPart = { fingerprint: FINGERPRINT, measures: {} };
const song = (extra: Partial<Song> = {}) => extra;

describe('drumPartToPlay', () => {
  it('is the Original Drum part, with its High score, when nothing is edited', () => {
    expect(
      drumPartToPlay(song({ scoreData: { expert: PERFECT } }), 'expert'),
    ).toEqual({ edited: undefined, highScore: PERFECT });
  });

  it('is the Edited Drum part, with its own High score, when it is current', () => {
    expect(
      drumPartToPlay(
        song({
          scoreData: { expert: PERFECT },
          editedDrumParts: { expert: { ...EDITED, highScore: POOR } },
        }),
        'expert',
      ),
    ).toEqual({ edited: 'current', highScore: POOR });
  });

  it('has no High score while the current Edited Drum part has none', () => {
    expect(
      drumPartToPlay(
        song({
          scoreData: { expert: PERFECT },
          editedDrumParts: { expert: EDITED },
        }),
        'expert',
      ),
    ).toEqual({ edited: 'current', highScore: undefined });
  });

  it('is the Original Drum part, with its High score, when the edits are Outdated', () => {
    expect(
      drumPartToPlay(
        song({
          scoreData: { expert: PERFECT },
          editedDrumParts: { expert: { ...EDITED, highScore: POOR } },
          outdatedEditedDrumParts: ['expert'],
        }),
        'expert',
      ),
    ).toEqual({ edited: 'outdated', highScore: PERFECT });
  });

  it('looks only at the difficulty asked for', () => {
    expect(
      drumPartToPlay(
        song({
          scoreData: { hard: POOR },
          editedDrumParts: { expert: EDITED },
        }),
        'hard',
      ),
    ).toEqual({ edited: undefined, highScore: POOR });
  });
});
