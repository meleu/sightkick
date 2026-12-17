import { appState } from '../AppState';

export async function loadSongList(event: Electron.IpcMainEvent) {
  try {
    const { library, songs } = appState.catalog.list();

    event.reply('load-song-list', { songs, lastOpenedPath: library });
  } catch (error) {
    event.reply('load-song-list', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
