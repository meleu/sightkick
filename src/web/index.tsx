import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from '../renderer/App';
import { BROWSER_CAPABILITIES } from '../renderer/capabilities';
import { createIpcRenderer } from './ipcRenderer';
import { SongStore } from './songStore';

const store = new SongStore();
const readSongFile = (link: string) => store.readFile(link);

window.electron = { ipcRenderer: createIpcRenderer(store) };

createRoot(document.getElementById('root') as HTMLElement).render(
  <App
    capabilities={BROWSER_CAPABILITIES}
    readSongFile={readSongFile}
    // The server only has the app's own address, so views are told apart after #.
    router={HashRouter}
  />,
);
