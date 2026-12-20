import { IpcDiscardEditedDrumPartPayload } from '../../types';
import { appState } from '../AppState';

export function discardEditedDrumPart(
  event: Electron.IpcMainEvent,
  { id, difficulty }: IpcDiscardEditedDrumPartPayload,
) {
  try {
    event.reply(
      'discard-edited-drum-part',
      appState.catalog.discardEditedDrumPart(id, difficulty),
    );
  } catch (error) {
    event.reply('discard-edited-drum-part', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
