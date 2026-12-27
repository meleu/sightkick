import { Difficulty } from 'scan-chart';
import { DRUMS } from './chart-parser/kit';
import { ALL_DIFFICULTIES } from './constants';
import {
  toText,
  withEditedDrumPart,
  withoutEditedDrumPart,
} from './storedSong';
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

/** A file can't be imported. Its message is for the drummer. */
export class PlayerDataFileError extends Error {}

const NOT_PLAYER_DATA = "This isn't a SightKick Player data file.";
const OTHER_VERSION =
  "This file was made by another version of SightKick, which this one can't read. If SightKick has an update, try again with it.";
const DAMAGED = 'This file is damaged or was changed by something else.';

type JsonObject = Record<string, unknown>;

function assertValid(isValid: boolean): asserts isValid {
  if (!isValid) {
    throw new PlayerDataFileError(DAMAGED);
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkNote(note: unknown): void {
  assertValid(isObject(note));

  const { tick, drum, accent, ghost, doubleKick, flam } = note;

  assertValid(typeof tick === 'number' && Number.isFinite(tick) && tick >= 0);
  assertValid(DRUMS.some((known) => known === drum));
  assertValid(
    [accent, ghost, doubleKick, flam].every(
      (flag) => typeof flag === 'boolean',
    ),
  );
  assertValid(!doubleKick || drum === 'kick');
}

function checkDrumPart(part: unknown): void {
  assertValid(isObject(part) && isObject(part.fingerprint));

  const { chartHash, proDrums, fiveLaneDrums } = part.fingerprint;

  assertValid(
    typeof chartHash === 'string' && /^[0-9a-f]{64}$/.test(chartHash),
  );
  assertValid(
    typeof proDrums === 'boolean' && typeof fiveLaneDrums === 'boolean',
  );
  assertValid(isObject(part.measures) && Object.keys(part.measures).length > 0);

  Object.entries(part.measures).forEach(([index, notes]) => {
    assertValid(/^(0|[1-9]\d*)$/.test(index) && Array.isArray(notes));
    notes.forEach(checkNote);
  });
}

function checkSong(song: unknown): void {
  assertValid(isObject(song));

  const { name, artist, liked, editedDrumParts = {} } = song;

  assertValid(typeof name === 'string' && typeof artist === 'string');
  assertValid(liked === undefined || liked === true);
  assertValid(isObject(editedDrumParts));

  Object.entries(editedDrumParts).forEach(([difficulty, part]) => {
    assertValid(ALL_DIFFICULTIES.some((known) => known === difficulty));
    checkDrumPart(part);
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Reads an exported file, checking all of it. Throws a `PlayerDataFileError` if
 * any of it is invalid. Whether edits fit their Song's Chart can't be told here:
 * their fingerprint says so once the Song is in the Library.
 */
export function parsePlayerDataFile(text: string): PlayerDataFile {
  const file = parseJson(text);

  if (!isObject(file) || file.format !== PLAYER_DATA_FORMAT) {
    throw new PlayerDataFileError(NOT_PLAYER_DATA);
  }

  if (file.version !== PLAYER_DATA_VERSION) {
    throw new PlayerDataFileError(OTHER_VERSION);
  }

  assertValid(isObject(file.songs));
  Object.values(file.songs).forEach(checkSong);

  return file as unknown as PlayerDataFile;
}

/** How many Edited Drum parts, even Outdated ones, importing `song` replaces. */
export function countReplacedDrumParts(
  { editedDrumParts: current = {} }: PlayerData,
  { editedDrumParts: imported = {} }: ExportedSong,
): number {
  return Object.keys(imported).filter((difficulty) => difficulty in current)
    .length;
}

/**
 * The Player data with what the file has for its Song. The file wins for each
 * Difficulty it has edits for, even over an Outdated Edited Drum part. What it
 * has nothing on stays, including a like.
 */
export function withImported<T extends PlayerData>(
  playerData: T,
  { liked, editedDrumParts = {} }: ExportedSong,
): T {
  const edited = Object.entries(editedDrumParts).reduce(
    (current, [key, part]) => {
      const difficulty = key as Difficulty;

      return withEditedDrumPart(
        withoutEditedDrumPart(current, difficulty),
        difficulty,
        part,
      );
    },
    playerData,
  );

  return liked ? { ...edited, liked } : edited;
}
