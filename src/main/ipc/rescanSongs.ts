import { IpcMainEvent, dialog } from 'electron';
import { appState } from '../AppState';

export async function rescanSongs(event: IpcMainEvent, newDir = true) {
  try {
    await runRescan(event, newDir);
  } catch (error) {
    event.reply('rescan-songs', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function runRescan(event: IpcMainEvent, newDir: boolean) {
  const { catalog } = appState;

  if (newDir) {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory', 'createDirectory'],
      title: 'Choose your Clone Hero library',
      message: 'Choose your Clone Hero library',
    });

    if (result.canceled) {
      return;
    }

    catalog.selectLibrary(result.filePaths[0]);
  }

  await catalog.rescan((progress) => event.reply('rescan-songs', progress));

  const { library, songs } = catalog.list();

  event.reply('rescan-songs', { songs, lastOpenedPath: library });
}
