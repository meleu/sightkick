import { appState } from '../AppState';

export function likeSong(
  _event: Electron.IpcMainEvent,
  id: string,
  liked: boolean,
) {
  appState.catalog.setLike(id, liked);
}
