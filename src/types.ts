import { Difficulty } from 'scan-chart';
import type { Drum } from './chart-parser/kit';
import type { Note } from './chart-parser/types';
import type { PlayerDataFile } from './playerDataFile';

/** The facts about a song that only the player can change. */
export interface PlayerData {
  liked?: boolean;
  scoreData?: Partial<Record<Difficulty, ScoreData>>;
  /** The Edited Drum part of each edited difficulty, as docs/adr/0001 describes. */
  editedDrumParts?: EditedDrumParts;
}

/**
 * What the ticks of an Edited Drum part were written against: the Chart file's
 * content and the Kit flags from `song.ini`.
 */
export interface DrumPartFingerprint {
  /** The SHA-256 of the Chart file, in hex. */
  chartHash: string;
  proDrums: boolean;
  fiveLaneDrums: boolean;
}

/** Whether two fingerprints are of the same Chart file and Kit. */
export function sameFingerprint(
  a: DrumPartFingerprint,
  b: DrumPartFingerprint,
): boolean {
  return (
    a.chartHash === b.chartHash &&
    a.proDrums === b.proDrums &&
    a.fiveLaneDrums === b.fiveLaneDrums
  );
}

/**
 * The Notes of each edited Measure, in Chart ticks, by Measure index. JSON
 * turns the keys into strings.
 */
export type EditedMeasures = Readonly<Record<number, readonly Note[]>>;

/**
 * One difficulty's edits. When its fingerprint no longer matches the Song's,
 * it is an Outdated Edited Drum part.
 */
export interface EditedDrumPart {
  fingerprint: DrumPartFingerprint;
  measures: EditedMeasures;
  /** Its own High score, kept apart from the Original Drum part's. */
  highScore?: ScoreData;
}

export type EditedDrumParts = Partial<Record<Difficulty, EditedDrumPart>>;

const PLAYER_DATA_FIELDS: Record<keyof PlayerData, true> = {
  liked: true,
  scoreData: true,
  editedDrumParts: true,
};

/** Every Player data field, so code can pick them out of a stored record. */
export const PLAYER_DATA_KEYS = Object.keys(
  PLAYER_DATA_FIELDS,
) as (keyof PlayerData)[];

export interface SongData extends PlayerData {
  id: string;
  dir: string;
  albumCover: string | null;
  album: string;
  album_track: string;
  artist: string;
  banner_link_a: string;
  banner_link_b: string;
  charter: string;
  delay: string;
  diff_band: string;
  diff_bass: string;
  diff_bass_real: string;
  diff_bass_real_22: string;
  diff_bassghl: string;
  diff_dance: string;
  diff_drums: string;
  diff_drums_real: string;
  diff_drums_real_ps: string;
  diff_guitar: string;
  diff_guitar_coop: string;
  diff_guitar_real: string;
  diff_guitar_real_22: string;
  diff_guitarghl: string;
  diff_keys: string;
  diff_keys_real: string;
  diff_keys_real_ps: string;
  diff_rhythm: string;
  diff_vocals: string;
  diff_vocals_harm: string;
  drum_fallback_blue: string;
  five_lane_drums: string;
  genre: string;
  icon: string;
  link_name_a: string;
  link_name_b: string;
  loading_phrase: string;
  multiplier_note: string;
  name: string;
  playlist_track: string;
  preview_start_time: string;
  pro_drums: string;
  song_length: string;
  sysex_high_hat_ctrl: string;
  sysex_open_bass: string;
  sysex_rimshot: string;
  sysex_slider: string;
  video: string;
  video_start_time: string;
  year: string;
  updatedAt?: string;
  format: 'mid' | 'chart';
  audio: AudioData[];
  drumDifficulties?: Difficulty[];
  /** When the chart file that `drumDifficulties` came from was modified. */
  chartModifiedAt?: string;
}

/** The facts about a song that come from the files in its folder. */
export type FolderData = Omit<SongData, 'id' | keyof PlayerData>;

export interface Song {
  id: string;
  dir: string;
  albumCover?: string;
  name: string;
  artist: string;
  album: string;
  charter: string;
  genre: string;
  year: string;
  fiveLaneDrums: boolean;
  proDrums: boolean;
  delaySeconds: number;
  drumDifficulty: number;
  format: 'mid' | 'chart';
  audio: AudioData[];
  drumDifficulties?: Difficulty[];
  liked?: boolean;
  updatedAt?: string;
  scoreData?: Partial<Record<Difficulty, ScoreData>>;
  editedDrumParts?: EditedDrumParts;
  /**
   * The difficulties whose Edited Drum part is outdated, checked against the
   * Chart file and Kit when the Catalog returned the Song. Never stored.
   */
  outdatedEditedDrumParts?: Difficulty[];
}

export interface ScoreData {
  hitNotes?: number;
  totalNotes: number;
  falseHits: number;
}

export interface AudioData {
  src: string;
  name: string;
}

export type StemToolsStatus = 'ready' | 'download' | 'unsupported';

export type StemToolsPhase = 'downloading' | 'extracting';

export interface StemToolsManifest {
  version: string;
  fileCount: number;
  downloadSize: number;
  uncompressedSize: number;
}

export interface IpcCheckStemToolsResponse {
  status: StemToolsStatus;
  installedVersion?: string;
}

export interface IpcStemToolsRemoteResponse {
  available: boolean;
  latestVersion?: string;
  downloadSize?: number;
  uncompressedSize?: number;
  updateAvailable: boolean;
}

export interface IpcDownloadStemToolsResponse {
  phase?: StemToolsPhase;
  progress?: number;
  success?: boolean;
  cancelled?: boolean;
  error?: string;
}

export interface IpcDeleteStemToolsResponse {
  success: boolean;
  error?: string;
}

export interface IpcUpdateAvailable {
  phase: 'available';
  version: string;
  releaseUrl: string;
  releaseNotes?: string;
}

export type IpcUpdateStatus =
  | IpcUpdateAvailable
  | { phase: 'downloading'; percent: number }
  | { phase: 'downloaded'; version: string }
  | { phase: 'error'; message: string };

export interface IpcSplitSongResponse {
  id: string;
  progress?: number;
  success?: boolean;
  song?: Song;
  error?: string;
  cancelled?: boolean;
}

export interface MidiDevice {
  port: number;
  name: string;
}

export enum MidiMessageType {
  NoteOn = 144,
  NoteOff = 128,
}

export interface MidiMessage {
  type: MidiMessageType;
  note: number;
  velocity: number;
  channel?: number;
}

/** The input keys bound to each Drum. */
export type InputMapping = Partial<Record<Drum, string[]>>;

export interface ControlMapping {
  up?: string[];
  down?: string[];
  left?: string[];
  right?: string[];
  confirm?: string[];
  back?: string[];
  difficulty?: string[];
  library?: string[];
  sort?: string[];
  pause?: string[];
  faster?: string[];
  slower?: string[];
}

export type InputElement = Drum | keyof ControlMapping;

export type ElementMapping = Partial<Record<InputElement, string[]>>;

export interface IpcRecordScorePayload {
  id: string;
  difficulty: Difficulty;
  score: ScoreData;
  drumPart: PlayedDrumPart;
}

/**
 * Which Drum part a run was played on. An Edited one is named by the
 * fingerprint the Song's Drum parts had when it was played, which the stored
 * Edited Drum part must still carry for the score to count.
 */
export type PlayedDrumPart =
  | { kind: 'original' }
  | { kind: 'edited'; fingerprint: DrumPartFingerprint };

export interface IpcSaveEditedDrumPartPayload {
  id: string;
  difficulty: Difficulty;
  /** Every edit of the difficulty. No edited Measures means none are kept. */
  editedDrumPart: EditedDrumPart;
}

export interface IpcDiscardEditedDrumPartPayload {
  id: string;
  difficulty: Difficulty;
}

/** A valid Player data file, not imported yet. */
export interface IpcCheckPlayerDataFileResponse {
  file: PlayerDataFile;
  /** How many Edited Drum parts importing it would replace. */
  replacedDrumParts: number;
}

export interface IpcImportPlayerDataResponse {
  /** The whole Library, unless it couldn't be read after the import. */
  songs?: Song[];
}

export interface IpcCountWaitingDrumPartsResponse {
  /** How many Edited Drum parts are of Songs that aren't in the Library. */
  waitingDrumParts: number;
}

export interface IpcErrorResponse {
  error: string;
}

export type IpcResult<T> = T | IpcErrorResponse;

export function isIpcError<T extends object>(
  payload: IpcResult<T>,
): payload is IpcErrorResponse {
  return 'error' in payload && typeof payload.error === 'string';
}

export interface IpcLoadSongResponse {
  data: Song;
  /** The chart file. */
  fileData: Buffer | Uint8Array;
  /** What the Song's Drum parts are now, to tell whether stored edits still fit. */
  fingerprint: DrumPartFingerprint;
}

export interface IpcLoadSongListResponse {
  songs: Song[];
  lastOpenedPath: string | null;
  downloadedEncoreMd5s: string[];
}

export interface IpcDownloadSongPayload {
  url: string;
  /** Becomes the Song's id. */
  md5: string;
  name: string;
  artist: string;
  charter: string;
}

export interface IpcDownloadSongResponse {
  success: boolean;
  md5: string;
  song?: Song;
  error?: string;
  alreadyExists?: boolean;
}

export interface IpcRemoveDownloadResponse {
  /** The Song that left the Library. */
  id: string;
}

export interface IpcScanProgressResponse {
  current: number;
  total: number;
}

export interface StorageSchema {
  songs: {
    [key: string]: SongData;
  };
}
