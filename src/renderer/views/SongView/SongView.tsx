import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Divider, InputNumber, Layout, Spin, Switch } from 'antd';
import { Content } from 'antd/es/layout/layout';
import { useParams, useSearchParams } from 'react-router-dom';
import { Playback } from '../../components/Playback';
import { SettingsButton } from '../../components/SettingsButton';
import { SheetMusic } from '../../components/SheetMusic';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowLeft,
  faPause,
  faPlay,
} from '@fortawesome/free-solid-svg-icons';
import { useCapabilities } from '../../context/CapabilitiesContext';
import { useApp } from '../../context/AppContext';
import { useInput } from '../../context/InputContext';
import { useSongViewSettings } from '../../context/SongViewSettingsContext';
import { ClickControls } from '../../components/ClickControls';
import { usePersisted } from '../../hooks/usePersisted';
import { useSongLoader } from '../../hooks/useSongLoader';
import { useEngine } from '../../hooks/useEngine';
import { useVolumeControls } from '../../hooks/useVolumeControls';
import { useMuteToggle } from '../../hooks/useMuteToggle';
import { usePracticeSession } from '../../hooks/usePracticeSession';
import { useDrumPart } from '../../hooks/useDrumPart';
import { useEditSession } from '../../hooks/useEditSession';
import { useEditedDrumPart } from '../../hooks/useEditedDrumPart';
import { useOutdatedEditsNotice } from '../../hooks/useOutdatedEditsNotice';
import { useReturnToLibrary } from '../../hooks/useReturnToLibrary';
import { cn } from '../../cn';
import { useContentWidth } from '../../hooks/useContentWidth';
import { useSheetMusic } from '../../hooks/useSheetMusic';
import { useInputControls } from '../../hooks/useInputControls';
import { ScoreSummary } from '../../components/ScoreSummary';
import { CountIn } from '../../components/CountIn';
import { MeasureGridPanel } from '../../components/MeasureGridPanel';
import { IpcRecordScorePayload, ScoreData } from '../../../types';
import { buildSheetPdfHtml } from '../../services/pdf-export';
import {
  fitSheetMusic,
  serializeMeasureToDsl,
} from '../../components/SheetMusic';
import { AudioVolume } from '../../components/AudioVolume';
import { GameMode } from '../../types';
import { readLyrics } from '../../../chart-parser/lyrics';
import { resolveModePolicy } from '../../modes';

/** `count` things, such as "1 Measure" or "2 Measures". */
const counted = (count: number, thing: string) =>
  `${count} ${thing}${count === 1 ? '' : 's'}`;

export function SongView() {
  const { difficulty, isDev } = useApp();
  const { performMode, pdfExport, editing, fitToScreen } = useCapabilities();
  const { inputMapping, controlMapping, kitControlIds } = useInput();
  const { sheetMusicOptions, playheadStyle, countIn, showReference, zoom } =
    useSongViewSettings();
  const { notification, message, modal } = App.useApp();
  const [scoreData, setScoreData] = useState<ScoreData>();
  const [isScoreModalOpen, setIsScoreModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const exportPdfOffRef = useRef<(() => void) | undefined>(undefined);
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const gameMode = useMemo<GameMode | undefined>(() => {
    // In a browser anyone can write the address, so it can't bring back a mode.
    return performMode
      ? (searchParams.get('gameMode') as GameMode) ?? undefined
      : 'practice';
  }, [searchParams, performMode]);
  const policy = useMemo(() => {
    const modePolicy = resolveModePolicy(gameMode);

    return { ...modePolicy, editing: modePolicy.editing && editing };
  }, [gameMode, editing]);
  const returnToLibrary = useReturnToLibrary();
  const { fileData, format, songData, fingerprint, trackData } =
    useSongLoader(id);
  const originalDrumPart = useDrumPart({
    fileData,
    format,
    fiveLaneDrums: songData?.fiveLaneDrums ?? false,
    proDrums: songData?.proDrums ?? false,
    difficulty,
  });
  const lyrics = useMemo(
    () => (fileData ? readLyrics(fileData, format) : []),
    [fileData, format],
  );
  // Everything shows and plays the edited Drum part, in every mode, so the
  // sheet music and Hit feedback follow each edit. Each edit is saved at once.
  // An Outdated Edited Drum part is kept but not played, until discarded.
  const {
    stored: storedEdits,
    outdated: editsOutdated,
    save: saveEdits,
    discard: discardEdits,
  } = useEditedDrumPart({
    id,
    difficulty,
    song: songData,
    fingerprint,
  });

  useOutdatedEditsNotice(editsOutdated, discardEdits);

  const {
    drumPart,
    addNote,
    removeNote,
    writeArticulation,
    toggleDoubleKick,
    undo,
    redo,
    canUndo,
    canRedo,
    copyMeasure,
    pasteMeasure,
    pasteBlockerFor,
    revertMeasure,
    revertDrumPart,
    convertTomSnarePairsToFlams,
    tomSnarePairCount,
    flamConversionBlocker,
    convertTom2ToTom3,
    tom2NoteCount,
    tom2ConversionBlocker,
    isMeasureEdited,
    isDrumPartEdited,
  } = useEditSession(originalDrumPart, {
    stored: storedEdits,
    onChange: saveEdits,
  });
  const contentRef = useRef<HTMLDivElement>(null);
  const contentWidth = useContentWidth(contentRef, fitToScreen);
  const fit = useMemo(
    () => (fitToScreen ? fitSheetMusic(contentWidth ?? Infinity) : undefined),
    [fitToScreen, contentWidth],
  );
  const { renderData, drawnFit, vexflowContainerRef } = useSheetMusic({
    drumPart,
    lyrics,
    options: sheetMusicOptions,
    fit,
  });
  const delaySeconds = songData?.delaySeconds ?? 0;
  const {
    engine,
    isReady,
    duration,
    timeStore,
    isPlaying,
    isCounting,
    isEnded,
    countInBeat,
    countInBeatMs,
    play,
    playFromTick,
    pause,
    cancel,
    seekSeconds,
    setStemVolume,
    setMasterVolume: setEngineMasterVolume,
  } = useEngine({
    trackData,
    isDev,
    drumPart,
    renderData,
    delaySeconds,
    countInEnabled: countIn,
    finishAfterLastNote: policy.finishAfterLastNote,
    player: policy.player,
    playheadStyle: policy.playheadOverride ?? playheadStyle,
    mapping: inputMapping,
    onEnded: (score) => {
      if (!policy.scoring) {
        return;
      }

      setScoreData(score);
      setIsScoreModalOpen(true);

      if (id) {
        // A run on the Edited Drum part counts only for its own High score.
        const payload: IpcRecordScorePayload = {
          id,
          difficulty,
          score,
          drumPart:
            isDrumPartEdited && fingerprint
              ? { kind: 'edited', fingerprint }
              : { kind: 'original' },
        };

        window.electron.ipcRenderer.sendMessage('record-score', payload);
      }
    },
  });
  const { volumeSliders } = useVolumeControls(
    trackData,
    setStemVolume,
    isReady,
  );
  const [clickVolume, setClickVolume] = usePersisted('settings.clickVolume', 0);
  const [clickTone, setClickTone] = usePersisted('settings.clickTone', 50);
  const [masterVolume, setMasterVolume] = usePersisted(
    'settings.masterVolume',
    100,
  );
  const {
    isMuted: isMasterMuted,
    toggleMute: handleMasterMute,
    handleChange: handleMasterChange,
  } = useMuteToggle(masterVolume, setMasterVolume, 100);
  const audioLoading = trackData.length > 0 && !isReady;
  const isLoading = !songData || audioLoading;
  const onNextSong = () => {
    setIsScoreModalOpen(false);
    returnToLibrary();
  };
  const onRetry = () => {
    setIsScoreModalOpen(false);
    playFromTick(0);
  };
  const onExportPdf = useCallback(() => {
    if (!vexflowContainerRef.current || !songData) {
      return;
    }

    const html = buildSheetPdfHtml({
      name: songData.name,
      artist: songData.artist,
      charter: songData.charter,
      vexflowContainer: vexflowContainerRef.current,
    });
    const fileName = `${songData.name} - ${songData.artist}.pdf`.replace(
      /[/\\:*?"<>|]/g,
      '-',
    );

    setIsExporting(true);
    exportPdfOffRef.current?.();
    exportPdfOffRef.current = window.electron.ipcRenderer.once<{
      ok?: boolean;
      canceled?: boolean;
      filePath?: string;
      error?: string;
    }>('export-pdf', (result) => {
      exportPdfOffRef.current = undefined;
      setIsExporting(false);

      if (result.error) {
        notification.error({
          title: 'Export failed',
          description: result.error,
          placement: 'bottomRight',
        });

        return;
      }

      if (result.ok) {
        notification.success({
          title: 'PDF exported',
          description: result.filePath,
          placement: 'bottomRight',
        });
      }
    });
    window.electron.ipcRenderer.sendMessage('export-pdf', { html, fileName });
  }, [vexflowContainerRef, songData, notification]);
  const {
    controlHandlers: practiceControlHandlers,
    focusIndex,
    practiceRange,
    playbackSpeed,
    setPlaybackSpeed,
    isLooping,
    setIsLooping,
    onPracticeRangeChange,
    clearSelection,
  } = usePracticeSession({
    engine,
    policy,
    drumPart,
    renderData,
    delaySeconds,
    isEnded,
    onExit: returnToLibrary,
  });
  // Editing is kept for the Song it was turned on in, so it is off whenever a
  // Song opens. It is off too while the edits are outdated, so new edits are
  // never mixed with ones for an older Chart.
  const [editingSongId, setEditingSongId] = useState<string>();
  const isEditing =
    !editsOutdated && editingSongId !== undefined && editingSongId === id;
  // Switching difficulty closes the panel, so it always shows a Measure of the
  // Drum part on screen. Each opening is counted, so opening a Measure starts
  // a fresh panel even when that Measure is already open.
  const [openMeasure, setOpenMeasure] = useState<{
    difficulty: string;
    index: number;
    opening: number;
  }>();

  if (openMeasure && openMeasure.difficulty !== difficulty) {
    setOpenMeasure(undefined);
  }

  const openMeasureIndex =
    openMeasure?.difficulty === difficulty ? openMeasure.index : undefined;
  const confirmRevertDrumPart = useCallback(() => {
    void modal.confirm({
      title: 'Revert the whole Drum part?',
      content:
        'Every edited Measure of this difficulty goes back to the Original Drum part. You can undo this.',
      okText: 'Revert',
      okButtonProps: { danger: true },
      onOk: revertDrumPart,
    });
  }, [modal, revertDrumPart]);
  const confirmConvertTomSnarePairsToFlams = useCallback(() => {
    const { pairs, measures } = tomSnarePairCount;
    const pairsText = counted(pairs, 'tom 1 + snare pair');
    const measuresText = counted(measures, 'Measure');
    const flamsText = pairs === 1 ? 'a Flam' : 'Flams';

    void modal.confirm({
      title: `Convert ${pairsText} in ${measuresText} to ${flamsText}?`,
      content:
        'Each pair in the Drum part of this difficulty becomes one Flam on the snare. You can undo this.',
      okText: 'Convert',
      onOk: convertTomSnarePairsToFlams,
    });
  }, [modal, tomSnarePairCount, convertTomSnarePairsToFlams]);
  const confirmConvertTom2ToTom3 = useCallback(() => {
    const { moving, measures, staying, existingTom3 } = tom2NoteCount;
    const movingText = counted(moving, 'tom 2 Note');
    const measuresText = counted(measures, 'Measure');

    void modal.confirm({
      title: `Convert ${movingText} in ${measuresText} to tom 3?`,
      content: (
        <>
          <div>
            Tom 2 Notes in the Drum part of this difficulty move to tom 3. You
            can undo this.
          </div>
          {existingTom3 > 0 && (
            <div>
              {`This Drum part already has ${counted(
                existingTom3,
                'tom 3 Note',
              )}, so it may use three toms.`}
            </div>
          )}
          {staying > 0 && (
            <div>
              {`${counted(
                staying,
                'tom 2 Note',
              )} will stay, because a crash or tom 3 is written at the same moment.`}
            </div>
          )}
        </>
      ),
      okText: 'Convert',
      onOk: convertTom2ToTom3,
    });
  }, [modal, tom2NoteCount, convertTom2ToTom3]);
  const openGridMeasure = useCallback(
    (index: number) => {
      setOpenMeasure((current) => ({
        difficulty,
        index,
        opening: (current?.opening ?? 0) + 1,
      }));
      setIsLooping(true);
      onPracticeRangeChange({ start: index, end: index });
    },
    [difficulty, setIsLooping, onPracticeRangeChange],
  );

  useInputControls(
    controlMapping,
    policy.scoring
      ? {
          confirm: () => {
            if (isReady && !isPlaying && !isEnded && !isCounting) {
              play();

              return;
            }

            if (isEnded && isScoreModalOpen) {
              onNextSong();
            }
          },
          pause: () => {
            if (isCounting) {
              cancel();

              return;
            }

            if (!isEnded && isPlaying) {
              pause();
            }
          },
          back: () => {
            if (isEnded && isScoreModalOpen) {
              onRetry();

              return;
            }

            cancel();
            pause();
            returnToLibrary();
          },
        }
      : practiceControlHandlers,
    !isLoading,
    isPlaying || isCounting ? kitControlIds : undefined,
  );

  useEffect(() => {
    window.electron.ipcRenderer.sendMessage('prevent-sleep');

    return () => {
      window.electron.ipcRenderer.sendMessage('resume-sleep');
    };
  }, []);

  useEffect(() => () => exportPdfOffRef.current?.(), []);

  useEffect(() => {
    engine?.setClickSettings(clickVolume / 100, clickTone / 100);
  }, [engine, clickVolume, clickTone]);

  useEffect(() => {
    if (isReady) {
      setEngineMasterVolume(masterVolume / 100);
    }
  }, [setEngineMasterVolume, masterVolume, isReady]);

  // The Measure open in the Grid view, while the Grid view is shown.
  const gridMeasureIndex = isEditing && drumPart ? openMeasureIndex : undefined;

  return (
    <Layout className="h-full pointer-events-auto">
      <ScoreSummary
        isOpen={isScoreModalOpen}
        onNextSong={onNextSong}
        onRetry={onRetry}
        songData={songData}
        difficulty={difficulty}
        scoreData={scoreData}
      />
      <div
        // Narrow screens give the playback slider a row of its own.
        className="flex items-center p-4 gap-5 max-lg:flex-wrap max-lg:gap-x-3 max-lg:gap-y-2 short:p-2 short:gap-y-0"
        style={{ background: 'var(--gradient-header)' }}
      >
        <Button
          icon={<FontAwesomeIcon icon={faArrowLeft} />}
          data-testid="back-button"
          onClick={() => {
            cancel();
            pause();
            returnToLibrary();
          }}
          size="large"
        />

        <Button
          type="primary"
          icon={<FontAwesomeIcon icon={isPlaying ? faPause : faPlay} />}
          loading={audioLoading}
          data-testid="play-toggle"
          onClick={() => {
            if (isCounting) {
              cancel();

              return;
            }

            if (isPlaying) {
              pause();

              return;
            }

            play();
          }}
          shape="circle"
          size="large"
          className="w-[50px]! h-[50px]! short:w-10! short:h-10!"
        />

        <div className="max-lg:grow max-lg:basis-0 max-lg:min-w-0">
          <div className="text-text-body font-ui text-[18px] max-lg:truncate">
            {songData?.name}
          </div>
          <div className="text-text-faint flex items-center gap-1">
            <div className="max-lg:truncate">{songData?.artist}</div>
            <div>·</div>
            <div className="capitalize">{difficulty}</div>
            {policy.scoring && isDrumPartEdited && (
              <>
                <div>·</div>
                <div data-testid="edited-tag" className="text-accent-text">
                  Edited
                </div>
              </>
            )}
          </div>
        </div>

        <Playback
          timeStore={timeStore}
          disabled={!isReady}
          duration={duration}
          allowScrubbing={isDev || policy.allowScrubbing}
          onChange={(value) => {
            if (!isReady) {
              return;
            }

            seekSeconds((value / 100) * duration);
          }}
        />
        {(policy.speedControl || policy.looping || policy.editing) && (
          <div className="flex items-center gap-2 max-sm:order-1 max-sm:w-full max-sm:flex-wrap">
            {policy.speedControl && (
              <div className="flex gap-2 items-center">
                <div className="text-text-faint">Speed:</div>

                <InputNumber
                  mode="spinner"
                  size="medium"
                  min={0.3}
                  max={2}
                  step={0.1}
                  value={playbackSpeed}
                  onChange={(newValue) => {
                    if (newValue === null) {
                      return;
                    }

                    setPlaybackSpeed(newValue);
                  }}
                  styles={{
                    input: {
                      width: '7ch',
                    },
                  }}
                />
              </div>
            )}

            {policy.speedControl && policy.looping && (
              <Divider vertical className="max-md:hidden!" />
            )}

            {policy.looping && (
              <div className="flex gap-2 items-center">
                <div className="text-text-faint">Loop:</div>

                <Switch
                  size="medium"
                  data-testid="loop-toggle"
                  checked={isLooping}
                  onChange={(checked) => {
                    setIsLooping(checked);
                    clearSelection();
                  }}
                />
              </div>
            )}

            {policy.looping && policy.editing && (
              <Divider vertical className="max-md:hidden!" />
            )}

            {policy.editing && (
              <div className="flex gap-2 items-center">
                <div className="text-text-faint">Edit:</div>

                <Switch
                  size="medium"
                  data-testid="edit-toggle"
                  checked={isEditing}
                  disabled={editsOutdated}
                  onChange={(checked) => {
                    setEditingSongId(checked ? id : undefined);
                    setOpenMeasure(undefined);

                    // Editing starts on the Loop the drummer can see, so its
                    // first Measure opens straight away.
                    if (checked && isLooping && practiceRange) {
                      openGridMeasure(practiceRange.start);
                    }
                  }}
                />
              </div>
            )}
          </div>
        )}
        <SettingsButton
          page="song-view"
          volumeSliders={volumeSliders}
          gameMode={gameMode}
          hasLyrics={fileData && lyrics.length > 0}
          clickControls={
            <ClickControls
              volume={clickVolume}
              onVolumeChange={setClickVolume}
              tone={clickTone}
              onToneChange={setClickTone}
            />
          }
          masterVolumeControl={
            <AudioVolume
              name="Master"
              volume={masterVolume}
              onChange={handleMasterChange}
              canSolo={false}
              onMuteClick={handleMasterMute}
              isMuted={isMasterMuted}
            />
          }
          onExportPdf={pdfExport ? onExportPdf : undefined}
          isExporting={isExporting}
        />
      </div>

      <div className="relative grow flex flex-col min-h-0">
        <Content
          ref={contentRef}
          className={cn(
            'grow min-h-0 p-6 compact:p-2 m-0 overflow-auto flex flex-col items-center font-display text-ink',
            // Room for a scrollbar, so that one appearing doesn't fit the sheet
            // music again.
            fitToScreen && '[scrollbar-gutter:stable]',
          )}
        >
          {songData && drumPart && (
            <SheetMusic
              engine={engine}
              isLooping={isLooping}
              renderData={renderData}
              practiceRange={practiceRange}
              focusIndex={focusIndex}
              revealIndex={gridMeasureIndex}
              onPracticeRangeChange={onPracticeRangeChange}
              policy={policy}
              songData={songData}
              isDev={isDev}
              zoom={zoom}
              fit={drawnFit}
              enableColors={sheetMusicOptions.enableColors}
              showReference={showReference}
              vexflowContainerRef={vexflowContainerRef}
              isEditing={isEditing}
              onMeasureClick={(intent, index, event) => {
                if (event.ctrlKey || event.metaKey) {
                  navigator.clipboard.writeText(
                    serializeMeasureToDsl(drumPart, index),
                  );
                  message.success('Measure DSL copied');

                  return;
                }

                if (intent === 'edit') {
                  openGridMeasure(index);
                } else if (intent === 'play-from-here') {
                  playFromTick(drumPart.measures[index].startTick);
                }
              }}
            />
          )}
        </Content>
        {drumPart && gridMeasureIndex !== undefined && (
          <MeasureGridPanel
            key={openMeasure?.opening}
            drumPart={drumPart}
            measureIndex={gridMeasureIndex}
            onMeasureChange={openGridMeasure}
            onAddNote={(tick, drum) => addNote(gridMeasureIndex, tick, drum)}
            onRemoveNote={(note) => removeNote(gridMeasureIndex, note)}
            onWriteArticulation={(tick, drum, articulation) =>
              writeArticulation(gridMeasureIndex, tick, drum, articulation)
            }
            onToggleDoubleKick={(note) =>
              toggleDoubleKick(gridMeasureIndex, note)
            }
            onUndo={undo}
            onRedo={redo}
            canUndo={canUndo}
            canRedo={canRedo}
            onCopyMeasure={() => copyMeasure(gridMeasureIndex)}
            onPasteMeasure={() => pasteMeasure(gridMeasureIndex)}
            pasteBlocker={pasteBlockerFor(gridMeasureIndex)}
            onRevertMeasure={() => revertMeasure(gridMeasureIndex)}
            onRevertDrumPart={confirmRevertDrumPart}
            onConvertTomSnarePairsToFlams={confirmConvertTomSnarePairsToFlams}
            flamConversionBlocker={flamConversionBlocker}
            onConvertTom2ToTom3={confirmConvertTom2ToTom3}
            tom2ConversionBlocker={tom2ConversionBlocker}
            isMeasureEdited={isMeasureEdited(gridMeasureIndex)}
            isDrumPartEdited={isDrumPartEdited}
            onClose={() => setOpenMeasure(undefined)}
          />
        )}
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 z-10 backdrop-blur-xs">
            <Spin size="large" />
          </div>
        )}
        <CountIn count={countInBeat} beatMs={countInBeatMs} />
      </div>
    </Layout>
  );
}
