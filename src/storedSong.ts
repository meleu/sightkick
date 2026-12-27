import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';
import { Difficulty } from 'scan-chart';
import { stripColorMarkup } from './colorMarkup';
import {
  chartFileName,
  findChartFormat,
  parseKitFlags,
  readKitFlags,
  SongFiles,
} from './songFiles';
import {
  DrumPartFingerprint,
  EditedDrumPart,
  EditedDrumParts,
  FolderData,
  PLAYER_DATA_KEYS,
  PlayerData,
  sameFingerprint,
  Song,
  SongData,
} from './types';

export interface OpenedSong {
  song: Song;
  /** The chart file. */
  fileData: Uint8Array;
  /** What an Edited Drum part made now would carry. */
  fingerprint: DrumPartFingerprint;
}

/** song.ini's parser turns a value such as `true` into something not a string. */
export function toText(value: unknown): string {
  return stripColorMarkup(String(value ?? ''));
}

function toSong(stored: SongData): Song {
  const rating = parseInt(stored.diff_drums ?? '', 10);

  return {
    id: stored.id,
    dir: stored.dir,
    albumCover: stored.albumCover ?? undefined,
    name: toText(stored.name),
    artist: toText(stored.artist),
    album: toText(stored.album),
    charter: toText(stored.charter),
    genre: stored.genre ?? '',
    year: stored.year ?? '',
    ...parseKitFlags(stored),
    delaySeconds: (Number(stored.delay) || 0) / 1000,
    drumDifficulty: Number.isNaN(rating) || rating < 0 ? 0 : rating,
    format: stored.format,
    audio: stored.audio,
    drumDifficulties: stored.drumDifficulties,
    liked: stored.liked,
    updatedAt: stored.updatedAt,
    scoreData: stored.scoreData,
    editedDrumParts: stored.editedDrumParts,
  };
}

/** Builds a song's record from its files, keeping all its Player data. */
export function toRecord(
  id: string,
  folder: FolderData,
  playerData: PlayerData = {},
): SongData {
  const kept = PLAYER_DATA_KEYS.filter((key) => playerData[key] !== undefined);

  return {
    ...folder,
    id,
    ...Object.fromEntries(kept.map((key) => [key, playerData[key]])),
  };
}

/**
 * What an Edited Drum part of `song` made from `chart` is written against. The
 * hash isn't the browser's own, which is asynchronous: the Catalog must be able
 * to save without yielding.
 */
function fingerprintOf(chart: Uint8Array, song: Song): DrumPartFingerprint {
  return {
    chartHash: bytesToHex(sha256(chart)),
    proDrums: song.proDrums,
    fiveLaneDrums: song.fiveLaneDrums,
  };
}

/**
 * The Song as its files are now: its chart file, its Kit read afresh, and the
 * fingerprint an Edited Drum part made now would carry.
 */
function readCurrent(record: SongData, files: SongFiles): OpenedSong {
  const format = findChartFormat(files) ?? record.format;
  const song = toSong({ ...record, ...readKitFlags(files), format });
  const fileData = files.read(chartFileName(format));

  return { song, fileData, fingerprint: fingerprintOf(fileData, song) };
}

/** `song` naming the difficulties of `parts` not made against `current`. */
function withOutdated(
  song: Song,
  parts: EditedDrumParts | undefined,
  current: DrumPartFingerprint | undefined,
): Song {
  const outdated = Object.entries(parts ?? {})
    .filter(
      ([, part]) =>
        !current || !part || !sameFingerprint(part.fingerprint, current),
    )
    .map(([difficulty]) => difficulty as Difficulty);

  return outdated.length > 0
    ? { ...song, outdatedEditedDrumParts: outdated }
    : song;
}

/** The fingerprint `record`'s Drum parts have now, if its chart can be read. */
function readFingerprint(
  record: SongData,
  files: SongFiles,
): DrumPartFingerprint | undefined {
  try {
    return readCurrent(record, files).fingerprint;
  } catch {
    return undefined;
  }
}

/**
 * The Song for a stored record, naming its Outdated Edited Drum parts. Only a
 * Song with edits costs a chart read, to tell which of them are outdated; when
 * the chart can't be read, none fit.
 */
export function readStoredSong(record: SongData, files: SongFiles): Song {
  const song = toSong(record);

  return record.editedDrumParts
    ? withOutdated(song, record.editedDrumParts, readFingerprint(record, files))
    : song;
}

/**
 * The Song for a stored record with its chart file. The chart and Kit are read
 * afresh, so edits made for an earlier one are already Outdated.
 */
export function openStoredSong(record: SongData, files: SongFiles): OpenedSong {
  const current = readCurrent(record, files);

  return {
    ...current,
    song: withOutdated(
      current.song,
      record.editedDrumParts,
      current.fingerprint,
    ),
  };
}

/** `playerData` with `parts` as its only edits, or without any if it's empty. */
function withEdits<T extends PlayerData>(
  playerData: T,
  parts: EditedDrumParts,
): T {
  const edited: T = { ...playerData, editedDrumParts: parts };

  if (Object.keys(parts).length === 0) {
    delete edited.editedDrumParts;
  }

  return edited;
}

/**
 * The Player data, or a record holding it, with every edit of `difficulty`
 * replaced. Edits with no Measures leave the difficulty unedited. Throws rather
 * than replace an Outdated Edited Drum part, which only the drummer may discard.
 */
export function withEditedDrumPart<T extends PlayerData>(
  playerData: T,
  difficulty: Difficulty,
  part: EditedDrumPart,
): T {
  const { [difficulty]: replaced, ...others } =
    playerData.editedDrumParts ?? {};

  if (replaced && !sameFingerprint(replaced.fingerprint, part.fingerprint)) {
    throw new Error(
      `The ${difficulty} Edited Drum part is outdated, so it can't be replaced`,
    );
  }

  // A change to the Notes always clears the Edited High score.
  const { highScore: _cleared, ...edits } = part;

  return withEdits(
    playerData,
    Object.keys(edits.measures).length > 0
      ? { ...others, [difficulty]: edits }
      : others,
  );
}

/**
 * The Player data, or a record holding it, without any edit of `difficulty`,
 * even an Outdated Edited Drum part. Only the drummer asks for this.
 */
export function withoutEditedDrumPart<T extends PlayerData>(
  playerData: T,
  difficulty: Difficulty,
): T {
  const { [difficulty]: _discarded, ...others } =
    playerData.editedDrumParts ?? {};

  return withEdits(playerData, others);
}
