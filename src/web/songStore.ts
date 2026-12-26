import { readSongDetails, SongFiles } from '../songFiles';
import { readStoredSong, toRecord } from '../storedSong';
import { FolderData, PlayerData, Song } from '../types';

const DATABASE = 'sightkick';
/** One entry per downloaded Song: the Library. */
const SONGS = 'songs';
/** Song files, by Song id and file name. */
const FILES = 'files';
/** Player data by Song id. It never goes when a download does. */
const PLAYER_DATA = 'player-data';

type StoredFolder = FolderData & { id: string };

/** The downloaded files aren't a Song that SightKick can open. */
export class UnreadableSongError extends Error {}

function resultOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Resolves once everything the transaction wrote is stored. */
function completed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);

  request.onupgradeneeded = () => {
    request.result.createObjectStore(SONGS, { keyPath: 'id' });
    request.result.createObjectStore(FILES);
    request.result.createObjectStore(PLAYER_DATA);
  };

  return resultOf(request);
}

/** A Song's record holds these links, which `readFile` finds the files by. */
function toLink(id: string, name: string): string {
  return `${id}/${name}`;
}

function fromLink(link: string): [id: string, name: string] {
  const slash = link.indexOf('/');

  return [link.slice(0, slash), link.slice(slash + 1)];
}

function unpackedFiles(
  id: string,
  files: Map<string, Uint8Array<ArrayBuffer>>,
): SongFiles {
  return {
    has: (name) => files.has(name),
    read: (name) => {
      const data = files.get(name);

      if (!data) {
        throw new Error(`No file "${name}"`);
      }

      return data;
    },
    names: () => [...files.keys()],
    link: (name) => toLink(id, name),
  };
}

function toSong(folder: StoredFolder, playerData?: PlayerData): Song {
  // Only Edited Drum parts need the files, and the browser can't save any yet.
  return readStoredSong(
    toRecord(folder.id, folder, playerData),
    unpackedFiles(folder.id, new Map()),
  );
}

/** The browser version's Library and Player data, in the browser's storage. */
export class SongStore {
  private database: Promise<IDBDatabase> | undefined;

  async list(): Promise<Song[]> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const playerData = transaction.objectStore(PLAYER_DATA);
    const [folders, ids, values] = await Promise.all([
      resultOf<StoredFolder[]>(transaction.objectStore(SONGS).getAll()),
      resultOf(playerData.getAllKeys()),
      resultOf<PlayerData[]>(playerData.getAll()),
    ]);
    const byId = new Map(ids.map((id, i) => [id, values[i]]));

    return folders.map((folder) => toSong(folder, byId.get(folder.id)));
  }

  async find(id: string): Promise<Song | undefined> {
    const transaction = await this.begin([SONGS, PLAYER_DATA], 'readonly');
    const [folder, playerData] = await Promise.all([
      resultOf<StoredFolder | undefined>(
        transaction.objectStore(SONGS).get(id),
      ),
      resultOf<PlayerData | undefined>(
        transaction.objectStore(PLAYER_DATA).get(id),
      ),
    ]);

    return folder && toSong(folder, playerData);
  }

  /**
   * Stores a downloaded Song, recovering its Player data. Its files and its
   * place in the Library are one transaction, so an interruption leaves neither.
   */
  async add(
    id: string,
    files: Map<string, Uint8Array<ArrayBuffer>>,
  ): Promise<Song> {
    const details = readSongDetails(unpackedFiles(id, files));

    if (!details?.drumDifficulties) {
      throw new UnreadableSongError('The files have no readable chart');
    }

    const folder: StoredFolder = {
      ...details,
      id,
      dir: '',
      updatedAt: new Date().toISOString(),
    };
    const transaction = await this.begin(
      [SONGS, FILES, PLAYER_DATA],
      'readwrite',
    );
    const stored = completed(transaction);

    files.forEach((data, name) =>
      transaction.objectStore(FILES).put(new Blob([data]), [id, name]),
    );
    transaction.objectStore(SONGS).put(folder);

    const playerData = resultOf<PlayerData | undefined>(
      transaction.objectStore(PLAYER_DATA).get(id),
    );
    const [kept] = await Promise.all([playerData, stored]);

    return toSong(folder, kept);
  }

  async setLike(id: string, liked: boolean): Promise<void> {
    const transaction = await this.begin([PLAYER_DATA], 'readwrite');
    const stored = completed(transaction);
    const store = transaction.objectStore(PLAYER_DATA);
    const request: IDBRequest<PlayerData | undefined> = store.get(id);

    request.onsuccess = () => store.put({ ...request.result, liked }, id);

    await stored;
  }

  /** The file a Song's record links to, such as its album cover. */
  async readFile(link: string): Promise<Blob | undefined> {
    const transaction = await this.begin([FILES], 'readonly');

    return resultOf(transaction.objectStore(FILES).get(fromLink(link)));
  }

  /**
   * Asks the browser not to clear what is stored here when space runs low. It
   * may refuse now and agree later, once the drummer has used the app more.
   */
  async protect(): Promise<void> {
    // Missing outside a secure context.
    await navigator.storage?.persist?.();
  }

  private async begin(
    stores: string[],
    mode: IDBTransactionMode,
  ): Promise<IDBTransaction> {
    this.database ??= openDatabase();

    try {
      return (await this.database).transaction(stores, mode);
    } catch (error) {
      // So that the next attempt opens it again.
      this.database = undefined;

      throw error;
    }
  }
}
