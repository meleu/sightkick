import type { Channels, ElectronHandler } from '../preload';
import { IpcLoadSongListResponse } from '../types';

type IpcRenderer = ElectronHandler['ipcRenderer'];

type Listener = (payload: unknown) => void;

/**
 * What the browser version answers on each channel, in the shapes the desktop
 * app uses. Channels of features it doesn't have get no answer.
 */
const REPLIES: Partial<Record<Channels, () => unknown>> = {
  'check-dev': () => false,
  // Without an answer no input device is ever listed, not even the keyboard.
  'midi-device-list': () => [],
  'load-song-list': (): IpcLoadSongListResponse => ({
    songs: [],
    lastOpenedPath: null,
    downloadedEncoreMd5s: [],
  }),
};

/** The browser version's own `window.electron.ipcRenderer`. */
export function createIpcRenderer(): IpcRenderer {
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

    sendMessage(channel) {
      const reply = REPLIES[channel];

      if (!reply) {
        return;
      }

      // Later, as on desktop: the renderer may only start listening for the
      // answer after it asks.
      queueMicrotask(() => {
        const payload = reply();

        [...(listeners.get(channel) ?? [])].forEach((listener) =>
          listener(payload),
        );
      });
    },
  };
}
