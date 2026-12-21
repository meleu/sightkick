import { IpcLoadSongResponse } from '../../types';
import { appState } from '../AppState';

export function loadSong(event: Electron.IpcMainEvent, id: string) {
  try {
    const { song, fileData, fingerprint } = appState.catalog.open(id);
    const response: IpcLoadSongResponse = { data: song, fileData, fingerprint };

    event.reply('load-song', response);
  } catch (error) {
    event.reply('load-song', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
