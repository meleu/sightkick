import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import {
  BelowStaff,
  SheetMusicOptions,
  StemDirection,
} from '../../chart-parser/renderer';
import { PlayheadStyle, PLAYHEAD_STYLES } from '../types';
import { readPersisted, usePersisted } from '../hooks/usePersisted';
import { useApp } from './AppContext';

interface SongViewSettingsValue {
  /** Keeps its identity until one of its own fields changes. */
  sheetMusicOptions: SheetMusicOptions;
  playheadStyle: PlayheadStyle;
  setPlayheadStyle: (s: PlayheadStyle) => void;
  setEnableColors: (v: boolean) => void;
  setShowBarNumbers: (v: boolean) => void;
  setShowTempo: (v: boolean) => void;
  setBelowStaff: (v: BelowStaff) => void;
  showReference: boolean;
  setShowReference: (v: boolean) => void;
  countIn: boolean;
  setCountIn: (v: boolean) => void;
  zoom: number;
  setZoom: (z: number) => void;
  setStemDirection: (d: StemDirection) => void;
}

const SongViewSettingsContext = createContext<SongViewSettingsValue | null>(
  null,
);

export function SongViewSettingsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { isDev } = useApp();
  const [playheadStyle, setPlayheadStyle] = usePersisted<PlayheadStyle>(
    'settings.playheadStyle',
    PLAYHEAD_STYLES[0],
  );
  const [enableColors, setEnableColors] = usePersisted(
    'settings.enableColors',
    true,
  );
  const [showBarNumbers, setShowBarNumbers] = usePersisted(
    'settings.showBarNumbers',
    false,
  );
  const [showTempo, setShowTempo] = usePersisted('settings.showTempo', false);
  const [belowStaff, setBelowStaff] = usePersisted<BelowStaff>(
    'settings.belowStaff',
    // Settings from earlier versions: first Counts alone could be shown, and then
    // Lyrics too, when both were in another place.
    readPersisted<BelowStaff>(
      'settings.aboveNotes',
      readPersisted('settings.showCounts', false) ? 'counts' : 'nothing',
    ),
  );
  const [showReference, setShowReference] = usePersisted(
    'settings.showReference',
    true,
  );
  const [countIn, setCountIn] = usePersisted('settings.countIn', true);
  const [zoom, setZoom] = usePersisted<number>('settings.zoom', 1);
  const [stemDirection, setStemDirection] = usePersisted<StemDirection>(
    'settings.stemDirection',
    -1,
  );

  useEffect(() => {
    if (!PLAYHEAD_STYLES.includes(playheadStyle)) {
      setPlayheadStyle(PLAYHEAD_STYLES[0]);
    }
  }, [playheadStyle, setPlayheadStyle]);

  // Only developer builds draw bar numbers, whatever the stored setting says.
  const drawBarNumbers = isDev && showBarNumbers;
  const sheetMusicOptions = useMemo(
    () => ({
      showBarNumbers: drawBarNumbers,
      enableColors,
      showTempo,
      belowStaff,
      stemDirection,
    }),
    [drawBarNumbers, enableColors, showTempo, belowStaff, stemDirection],
  );
  const value = useMemo(
    () => ({
      sheetMusicOptions,
      playheadStyle,
      setPlayheadStyle,
      setEnableColors,
      setShowBarNumbers,
      setShowTempo,
      setBelowStaff,
      showReference,
      setShowReference,
      countIn,
      setCountIn,
      zoom,
      setZoom,
      setStemDirection,
    }),
    [
      sheetMusicOptions,
      playheadStyle,
      setPlayheadStyle,
      setEnableColors,
      setShowBarNumbers,
      setShowTempo,
      setBelowStaff,
      showReference,
      setShowReference,
      countIn,
      setCountIn,
      zoom,
      setZoom,
      setStemDirection,
    ],
  );

  return (
    <SongViewSettingsContext.Provider value={value}>
      {children}
    </SongViewSettingsContext.Provider>
  );
}

export function useSongViewSettings(): SongViewSettingsValue {
  const ctx = useContext(SongViewSettingsContext);

  if (!ctx) {
    throw new Error(
      'useSongViewSettings must be used within SongViewSettingsProvider',
    );
  }

  return ctx;
}
