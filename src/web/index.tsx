import { createRoot } from 'react-dom/client';
import App from '../renderer/App';
import { BROWSER_CAPABILITIES } from '../renderer/capabilities';
import { createIpcRenderer } from './ipcRenderer';

window.electron = { ipcRenderer: createIpcRenderer() };

createRoot(document.getElementById('root') as HTMLElement).render(
  <App capabilities={BROWSER_CAPABILITIES} />,
);
