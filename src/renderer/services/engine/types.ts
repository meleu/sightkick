import { DrumPart } from '../../../chart-parser/drum-part';
import { Drum } from '../../../chart-parser/kit';
import { DrawnNote, RenderData } from '../../../chart-parser/types';
import { InputMapping, ScoreData } from '../../../types';
import { PlayheadStyle, SheetFit } from '../../types';
import { InputEvent } from '../../input/types';
import { AudioPlayerFactory, PlayerMode, TrackConfig } from '../audio-player';

export interface EngineOptions {
  trackData: TrackConfig[];
  isDev: boolean;
  player: PlayerMode;
  subscribeInput: (listener: (event: InputEvent) => void) => () => void;
  onEnded: (score: ScoreData) => void;
  onError: () => void;
}

export interface EngineContext {
  drumPart: DrumPart | undefined;
  renderData: RenderData[];
  delaySeconds: number;
  countInEnabled: boolean;
  finishAfterLastNote?: boolean;
  mapping: InputMapping;
}

export interface EngineSettings {
  playheadStyle: PlayheadStyle;
}

export type JudgeHitHandler = (pos: NotePos, drums: Drum[]) => void;

export interface JudgeContext {
  drumPart: DrumPart | undefined;
  mapping: InputMapping;
}

export type IsHit = (tick: number, drum: Drum) => boolean;

export interface GameRendererContext {
  drumPart: DrumPart | undefined;
  renderData: RenderData[];
}

export interface GameRendererRefs {
  cursorEl: HTMLElement | undefined;
  highlightEls: (HTMLElement | undefined)[];
  /** How the sheet was fitted to the screen: a new object for each new fit. */
  fit?: SheetFit;
}

export interface NotePos {
  measureIdx: number;
  noteIdx: number;
}

export interface NoteEntry {
  tick: number;
  note: DrawnNote;
  pos: NotePos;
}

export interface ActiveNote extends NotePos {
  noteHeadEls: SVGElement[];
}

export type PlaybackState =
  | 'idle'
  | 'parked'
  | 'counting-in'
  | 'playing'
  | 'ended';

export interface LoopRegion {
  startTick: number;
  endTick: number;
}

export interface TransportContext {
  drumPart: DrumPart | undefined;
  delaySeconds: number;
  countInEnabled: boolean;
  finishAfterLastNote?: boolean;
}

export interface PlaybackSnapshot {
  state: PlaybackState;
  isPlaying: boolean;
  isCounting: boolean;
  isStarted: boolean;
  isEnded: boolean;
  countInBeat: number | undefined;
  countInBeatMs: number | undefined;
  isReady: boolean;
  duration: number;
}

export interface TransportOptions {
  trackData: TrackConfig[];
  isDev: boolean;
  createPlayer: AudioPlayerFactory;
  onEnded: () => void;
  onError: () => void;
  onSeek?: (tick: number) => void;
}
