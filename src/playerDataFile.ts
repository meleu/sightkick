import { Difficulty } from 'scan-chart';
import { toText } from './storedSong';
import { EditedDrumPart, PlayerData } from './types';

/** Tells the file apart from any other JSON file. */
export const PLAYER_DATA_FORMAT = 'sightkick-player-data';

/** Raise it when a file would no longer mean the same to an earlier version. */
export const PLAYER_DATA_VERSION = 1;

/** An Edited Drum part, even an Outdated one. High scores aren't exported. */
export type ExportedDrumPart = Omit<EditedDrumPart, 'highScore'>;

export type ExportedDrumParts = Partial<Record<Difficulty, ExportedDrumPart>>;

export interface ExportedSong {
  /** Describes the Song where it isn't in the Library. Empty if unknown. */
  name: string;
  artist: string;
  /** Only there when the Song is liked. */
  liked?: true;
  /** Only there when the Song has edits. */
  editedDrumParts?: ExportedDrumParts;
}

/**
 * The file that Player data is exported to, as JSON. Nothing in it is specific
 * to the browser version.
 */
export interface PlayerDataFile {
  format: typeof PLAYER_DATA_FORMAT;
  version: typeof PLAYER_DATA_VERSION;
  /** By Song id. */
  songs: Record<string, ExportedSong>;
}

/** What is stored about a Song, whether or not it is in the Library. */
export interface SongToExport {
  id: string;
  name?: string;
  artist?: string;
  playerData: PlayerData;
}

function exportDrumParts({
  editedDrumParts = {},
}: PlayerData): ExportedDrumParts {
  return Object.fromEntries(
    Object.entries(editedDrumParts).map(
      ([difficulty, { fingerprint, measures }]) => [
        difficulty,
        { fingerprint, measures },
      ],
    ),
  );
}

/** The file for `songs`, without those that have neither a like nor edits. */
export function toPlayerDataFile(songs: SongToExport[]): PlayerDataFile {
  const exported = songs.flatMap(
    ({ id, name, artist, playerData }): [string, ExportedSong][] => {
      const editedDrumParts = exportDrumParts(playerData);
      const isEdited = Object.keys(editedDrumParts).length > 0;

      if (!playerData.liked && !isEdited) {
        return [];
      }

      return [
        [
          id,
          {
            name: toText(name),
            artist: toText(artist),
            ...(playerData.liked && { liked: true }),
            ...(isEdited && { editedDrumParts }),
          },
        ],
      ];
    },
  );

  return {
    format: PLAYER_DATA_FORMAT,
    version: PLAYER_DATA_VERSION,
    songs: Object.fromEntries(exported),
  };
}
