import { IpcSaveEditedDrumPartPayload } from '../../types';
import { appState } from '../AppState';

export function saveEditedDrumPart(
  event: Electron.IpcMainEvent,
  { id, difficulty, editedDrumPart }: IpcSaveEditedDrumPartPayload,
) {
  try {
    event.reply(
      'save-edited-drum-part',
      appState.catalog.saveEditedDrumPart(id, difficulty, editedDrumPart),
    );
  } catch (error) {
    event.reply('save-edited-drum-part', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
