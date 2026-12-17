import { IpcRecordScorePayload } from '../../types';
import { appState } from '../AppState';

export function recordScore(
  event: Electron.IpcMainEvent,
  { id, difficulty, score }: IpcRecordScorePayload,
) {
  try {
    event.reply(
      'record-score',
      appState.catalog.recordScore(id, difficulty, score),
    );
  } catch (error) {
    event.reply('record-score', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
