import { unpackSng } from '../sng';
import { IpcDownloadSongPayload, Song } from '../types';
import { SongStore, UnpackedFiles, UnreadableSongError } from './songStore';

/** A failure whose message is written for the drummer. */
class DownloadError extends Error {}

const LOST_CONNECTION =
  "Couldn't get the Song from Enchor. Check your internet connection and try again.";
const UNREADABLE =
  "The file from Enchor is damaged or isn't a Song SightKick can read. Try again, or choose another version of the Song.";
const NOT_STORED = "Couldn't save the Song in this browser. Try again.";
const NO_SPACE =
  'There isn\'t enough space for the Song in this browser. To free some up, choose "Remove download" in the menu of a Song in your Library.';

async function fetchArchive(url: string): Promise<Uint8Array> {
  let response: Response;
  let archive: ArrayBuffer;

  try {
    response = await fetch(url);
    archive = await response.arrayBuffer();
  } catch (error) {
    throw new DownloadError(LOST_CONNECTION, { cause: error });
  }

  if (!response.ok) {
    throw new DownloadError(
      `Enchor couldn't send the Song (error ${response.status}). Try again later.`,
    );
  }

  return new Uint8Array(archive);
}

async function unpack(archive: Uint8Array): Promise<UnpackedFiles> {
  try {
    const files = await unpackSng(archive);

    // A later file replaces an earlier one with the same name.
    return new Map(files.map(({ name, data }) => [name, data]));
  } catch (error) {
    throw new DownloadError(UNREADABLE, { cause: error });
  }
}

/** Downloads a Song into the Library, unless it is already there. */
export async function downloadSong(
  store: SongStore,
  { url, md5 }: IpcDownloadSongPayload,
): Promise<Song> {
  // Another tab may have downloaded it.
  const existing = await store.find(md5);

  if (existing) {
    return existing;
  }

  return store.add(md5, await unpack(await fetchArchive(url)));
}

/** What to tell the drummer about a failed download. */
export function describeFailure(error: unknown): string {
  if (error instanceof DownloadError) {
    return error.message;
  }

  if (error instanceof UnreadableSongError) {
    return UNREADABLE;
  }

  return error instanceof DOMException && error.name === 'QuotaExceededError'
    ? NO_SPACE
    : NOT_STORED;
}
