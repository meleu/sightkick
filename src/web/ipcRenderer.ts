import type { Channels, ElectronHandler } from '../preload';
import {
  parsePlayerDataFile,
  PlayerDataFile,
  PlayerDataFileError,
} from '../playerDataFile';
import {
  IpcCheckPlayerDataFileResponse,
  IpcCountWaitingDrumPartsResponse,
  IpcDiscardEditedDrumPartPayload,
  IpcDownloadSongPayload,
  IpcDownloadSongResponse,
  IpcImportPlayerDataResponse,
  IpcLoadSongListResponse,
  IpcLoadSongResponse,
  IpcRemoveDownloadResponse,
  IpcResult,
  IpcSaveEditedDrumPartPayload,
  Song,
} from '../types';
import { describeFailure, downloadSong } from './downloadSong';
import { saveFile } from './saveFile';
import { ScreenLock } from './screenLock';
import { SongStore } from './songStore';

type IpcRenderer = ElectronHandler['ipcRenderer'];

type Listener = (payload: unknown) => void;

type Handler = (reply: Listener, ...args: never[]) => void | Promise<void>;

/** Named after today's date where the drummer is, as in 2026-01-31. */
function playerDataFileName(): string {
  return `sightkick-player-data-${new Date().toLocaleDateString('sv-SE')}.json`;
}

/**
 * What the browser version does on each channel, answering in the shapes the
 * desktop app uses. Channels of features it doesn't have get no answer.
 */
function createHandlers(store: SongStore): Partial<Record<Channels, Handler>> {
  const screenLock = new ScreenLock();
  let latestOpening = 0;
  let earlierAnswers = Promise.resolve();

  /**
   * Answers with a Song whose edits changed, in the order the changes were
   * asked for: the Library shows the last answer, and some take longer.
   */
  function answerInOrder(
    reply: (payload: IpcResult<Song>) => void,
    change: Promise<Song>,
  ): Promise<void> {
    const answer = change.catch((error) => ({ error: String(error) }));

    earlierAnswers = earlierAnswers.then(async () => reply(await answer));

    return earlierAnswers;
  }

  return {
    'check-dev': (reply) => reply(false),

    'load-song-list': async (
      reply: (payload: IpcResult<IpcLoadSongListResponse>) => void,
    ) => {
      try {
        reply({
          songs: await store.list(),
          lastOpenedPath: null,
          downloadedEncoreMd5s: [],
        });
      } catch (error) {
        reply({ error: String(error) });
      }
    },

    'load-song': async (
      reply: (payload: IpcResult<IpcLoadSongResponse>) => void,
      id: string,
    ) => {
      latestOpening += 1;

      const opening = latestOpening;
      const answer = await store.open(id).then(
        ({ song, fileData, fingerprint }) => ({
          data: song,
          fileData,
          fingerprint,
        }),
        (error) => ({ error: String(error) }),
      );

      // An answer doesn't say which Song was asked for, so a late one would be
      // taken for the Song opened since.
      if (opening === latestOpening) {
        reply(answer);
      }
    },

    'download-song': async (
      reply: (payload: IpcDownloadSongResponse) => void,
      song: IpcDownloadSongPayload,
    ) => {
      const { md5 } = song;

      // Songs can be stored without it, so the download doesn't wait for it.
      store.protect().catch(() => {});

      try {
        reply({ success: true, md5, song: await downloadSong(store, song) });
      } catch (error) {
        reply({ success: false, md5, error: describeFailure(error) });
      }
    },

    'remove-download': async (
      reply: (payload: IpcResult<IpcRemoveDownloadResponse>) => void,
      id: string,
    ) => {
      try {
        await store.remove(id);
        reply({ id });
      } catch (error) {
        reply({ error: String(error) });
      }
    },

    'like-song': (_reply, id: string, liked: boolean) =>
      store.setLike(id, liked),

    'save-edited-drum-part': (
      reply: (payload: IpcResult<Song>) => void,
      { id, difficulty, editedDrumPart }: IpcSaveEditedDrumPartPayload,
    ) =>
      answerInOrder(
        reply,
        store.saveEditedDrumPart(id, difficulty, editedDrumPart),
      ),

    'discard-edited-drum-part': (
      reply: (payload: IpcResult<Song>) => void,
      { id, difficulty }: IpcDiscardEditedDrumPartPayload,
    ) => answerInOrder(reply, store.discardEditedDrumPart(id, difficulty)),

    'export-player-data': async (
      reply: (payload: IpcResult<object>) => void,
    ) => {
      try {
        const file = await store.exportPlayerData();

        saveFile(
          playerDataFileName(),
          new Blob([JSON.stringify(file)], { type: 'application/json' }),
        );
        reply({});
      } catch (error) {
        reply({ error: String(error) });
      }
    },

    'check-player-data-file': async (
      reply: (payload: IpcResult<IpcCheckPlayerDataFileResponse>) => void,
      chosen: File,
    ) => {
      try {
        const file = parsePlayerDataFile(await chosen.text());

        reply({
          file,
          replacedDrumParts: await store.countReplacedDrumParts(file),
        });
      } catch (error) {
        reply({
          error:
            error instanceof PlayerDataFileError
              ? error.message
              : "The file couldn't be read. Try again.",
        });
      }
    },

    'import-player-data': async (
      reply: (payload: IpcResult<IpcImportPlayerDataResponse>) => void,
      file: PlayerDataFile,
    ) => {
      try {
        await store.importPlayerData(file);
      } catch (error) {
        reply({ error: String(error) });

        return;
      }

      // By now it is imported, even if the Library can't be read.
      reply({ songs: await store.list().catch(() => undefined) });
    },

    'count-waiting-drum-parts': async (
      reply: (payload: IpcResult<IpcCountWaitingDrumPartsResponse>) => void,
    ) => {
      try {
        reply({ waitingDrumParts: await store.countWaitingDrumParts() });
      } catch (error) {
        reply({ error: String(error) });
      }
    },

    'prevent-sleep': () => screenLock.keepOn(),

    'resume-sleep': () => screenLock.letSleep(),
  };
}

/** The browser version's own `window.electron.ipcRenderer`. */
export function createIpcRenderer(store: SongStore): IpcRenderer {
  const handlers = createHandlers(store);
  const listeners = new Map<Channels, Set<Listener>>();

  function on<T>(channel: Channels, func: (payload: T) => void) {
    const forChannel = listeners.get(channel) ?? new Set();
    // Wrapped, so that a function added twice is also removed separately.
    const listener: Listener = (payload) => func(payload as T);

    listeners.set(channel, forChannel.add(listener));

    return () => {
      forChannel.delete(listener);
    };
  }

  return {
    on,

    once<T>(channel: Channels, func: (payload: T) => void) {
      const off = on<T>(channel, (payload) => {
        off();
        func(payload);
      });

      return off;
    },

    sendMessage(channel, ...args) {
      // Later, as on desktop: the renderer may only start listening for the
      // answer after it asks.
      queueMicrotask(
        () =>
          handlers[channel]?.(
            (payload) =>
              [...(listeners.get(channel) ?? [])].forEach((listener) =>
                listener(payload),
              ),
            ...(args as never[]),
          ),
      );
    },
  };
}
