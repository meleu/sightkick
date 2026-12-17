import { appState } from '../AppState';

export function loadSong(event: Electron.IpcMainEvent, id: string) {
  try {
    const { song, fileData } = appState.catalog.open(id);

    event.reply('load-song', { data: song, fileData });
  } catch (error) {
    event.reply('load-song', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
