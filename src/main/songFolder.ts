import path from 'path';
import fs from 'fs';
import {
  chartFileName,
  findChartFormat,
  hasSong,
  readSongDetails,
  SongFiles,
} from '../songFiles';
import { FolderData, SongData } from '../types';
import { toAssetUrl } from './util';

const SONG_ID_FILE = '.sightkick';

/** The files of the Song in `dir`, read from disk as they are asked for. */
export function folderFiles(dir: string): SongFiles {
  return {
    has: (name) => fs.existsSync(path.join(dir, name)),
    read: (name) => new Uint8Array(fs.readFileSync(path.join(dir, name))),
    names: () => fs.readdirSync(dir),
    link: (name) => toAssetUrl(path.join(dir, name)),
  };
}

/** A folder without a chart or without `song.ini` counts as missing. */
export function isSongFolder(dir: string): boolean {
  return hasSong(folderFiles(dir));
}

export function writeSongIdFile(dir: string, id: string): void {
  fs.writeFileSync(path.join(dir, SONG_ID_FILE), JSON.stringify({ id }));
}

export function readSongIdFile(dir: string): string | undefined {
  try {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(dir, SONG_ID_FILE), 'utf-8'),
    );

    return typeof parsed.id === 'string' ? parsed.id : undefined;
  } catch {
    return undefined;
  }
}

/** Whether two existing paths lead to one folder, e.g. through a symlink. */
export function isSameFolder(a: string, b: string): boolean {
  return fs.realpathSync.native(a) === fs.realpathSync.native(b);
}

export function folderModifiedAt(dir: string): string | undefined {
  return fs.statSync(dir, { throwIfNoEntry: false })?.mtime.toISOString();
}

/**
 * Reads a song's folder data from its files, or returns undefined if the folder
 * counts as missing. The drum difficulties of `known`, the folder's current
 * record, are reused while the chart is unchanged.
 */
export function readSongFolder(
  dir: string,
  known?: SongData,
): FolderData | undefined {
  const files = folderFiles(dir);
  const format = findChartFormat(files);

  if (!format || !hasSong(files)) {
    return undefined;
  }

  const chartModifiedAt = fs
    .statSync(path.join(dir, chartFileName(format)))
    .mtime.toISOString();
  const isChartUnchanged =
    known?.format === format && known.chartModifiedAt === chartModifiedAt;
  const details = readSongDetails(
    files,
    isChartUnchanged ? known.drumDifficulties : undefined,
  );

  return (
    details && {
      ...details,
      dir,
      drumDifficulties: details.drumDifficulties ?? [],
      // Without a date, a chart that couldn't be read is tried again next time.
      chartModifiedAt: details.drumDifficulties ? chartModifiedAt : undefined,
      updatedAt: folderModifiedAt(dir),
    }
  );
}
