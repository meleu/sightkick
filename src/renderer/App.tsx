import { ComponentType, ReactNode } from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { App as AntdApp, ConfigProvider, type ThemeConfig } from 'antd';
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

const stillTheme: ThemeConfig = {
  ...antdTheme,
  token: { ...antdTheme.token, motion: false },
};

function UpdateNotifier() {
  useAppUpdate();

  return undefined;
}

interface Props {
  capabilities?: Capabilities;
  /** For a version that stores Song files where no URL reaches them. */
  readSongFile?: ReadSongFile;
  /** Where the app keeps which view is open, such as the browser's history. */
  router?: ComponentType<{ children?: ReactNode }>;
}

export default function App({
  capabilities = DESKTOP_CAPABILITIES,
  readSongFile,
  router: Router = MemoryRouter,
}: Props) {
  return (
    <CapabilitiesProvider value={capabilities}>
      <SongFilesProvider value={readSongFile}>
        <ErrorBoundary>
          <ConfigProvider
            theme={capabilities.animatedControls ? antdTheme : stillTheme}
            // The ripple of a pressed button, which the theme doesn't turn off.
            wave={{ disabled: !capabilities.animatedControls }}
          >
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
