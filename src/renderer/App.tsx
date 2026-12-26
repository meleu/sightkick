import { MemoryRouter as Router, Routes, Route } from 'react-router-dom';
import { App as AntdApp, ConfigProvider } from 'antd';
import './App.css';
import { SongListView } from './views/SongListView';
import { SongView } from './views/SongView';
import { antdTheme } from './antdTheme';
import { Capabilities, DESKTOP_CAPABILITIES } from './capabilities';
import { AppProvider } from './context/AppContext';
import { CapabilitiesProvider } from './context/CapabilitiesContext';
import { InputProvider } from './context/InputContext';
import { ReadSongFile, SongFilesProvider } from './context/SongFilesContext';
import { SongViewSettingsProvider } from './context/SongViewSettingsContext';
import { useAppUpdate } from './hooks/useAppUpdate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NoteColorsProvider } from './context/NoteColorsContext';

function UpdateNotifier() {
  useAppUpdate();

  return undefined;
}

interface Props {
  capabilities?: Capabilities;
  /** For a version that stores Song files where no URL reaches them. */
  readSongFile?: ReadSongFile;
}

export default function App({
  capabilities = DESKTOP_CAPABILITIES,
  readSongFile,
}: Props) {
  return (
    <CapabilitiesProvider value={capabilities}>
      <SongFilesProvider value={readSongFile}>
        <ErrorBoundary>
          <ConfigProvider theme={antdTheme}>
            <AntdApp>
              {capabilities.appUpdates && <UpdateNotifier />}
              <AppProvider>
                <InputProvider>
                  <SongViewSettingsProvider>
                    <NoteColorsProvider>
                      <Router>
                        <Routes>
                          <Route path="/" element={<SongListView />}>
                            <Route path=":id" element={<SongView />} />
                          </Route>
                        </Routes>
                      </Router>
                    </NoteColorsProvider>
                  </SongViewSettingsProvider>
                </InputProvider>
              </AppProvider>
            </AntdApp>
          </ConfigProvider>
        </ErrorBoundary>
      </SongFilesProvider>
    </CapabilitiesProvider>
  );
}
