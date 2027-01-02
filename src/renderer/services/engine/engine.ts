import { DrumPart } from '../../../chart-parser/drum-part';
import { InputMapping, ScoreData } from '../../../types';
import { TimeStore } from '../time-store';
import { AudioPlayer } from '../audio-player/types';
import { playerFactoryForMode } from '../audio-player/factories';
import { Transport } from './transport';
import { Judge } from './judge';
import { GameRenderer } from './game-renderer';
import {
  EngineContext,
  EngineOptions,
  GameRendererRefs,
  EngineSettings,
  LoopRegion,
  PlaybackSnapshot,
} from './types';

export class Engine {
  private transport: Transport;
  private player: AudioPlayer | undefined;
  private judge = new Judge();
  private renderer = new GameRenderer((tick, drum) =>
    this.judge.isHit(tick, drum),
  );
  private onEndedCb: (score: ScoreData) => void;
  private drumPart: DrumPart | undefined;
  private delaySeconds = 0;
  private mapping: InputMapping = {};
  private timeUnsub: () => void;
  private transportUnsub: () => void;
  private inputUnsub: () => void;
  private hitUnsub: () => void;

  constructor(options: EngineOptions) {
    this.onEndedCb = options.onEnded;

    const createPlayer = playerFactoryForMode(options.player);

    this.transport = new Transport({
      trackData: options.trackData,
      isDev: options.isDev,
      createPlayer: (trackConfigs, onEnded, getMinDurationSeconds) => {
        this.player = createPlayer(
          trackConfigs,
          onEnded,
          getMinDurationSeconds,
        );

        return this.player;
      },
      onEnded: () => this.handleEnded(),
      onError: options.onError,
      onSeek: (tick) => this.judge.rewindTo(tick),
    });
    this.timeUnsub = this.transport.timeStore.subscribe(this.handleFrame);
    this.transportUnsub = this.transport.subscribe(this.handleTransportChange);
    this.inputUnsub = options.subscribeInput((event) =>
      this.judge.handleInput(event),
    );
    this.hitUnsub = this.judge.onHit((pos, drums) =>
      this.renderer.paintHit(pos, drums),
    );
  }

  get timeStore(): TimeStore {
    return this.transport.timeStore;
  }

  /** Where the playhead is in the Drum part. */
  get currentTick(): number | undefined {
    return this.drumPart?.secondsToTick(this.drumPartSeconds);
  }

  private get drumPartSeconds(): number {
    return this.transport.timeStore.get() - this.delaySeconds;
  }

  subscribe = (listener: () => void): (() => void) =>
    this.transport.subscribe(listener);

  getSnapshot = (): PlaybackSnapshot => this.transport.getSnapshot();

  setContext(context: EngineContext): void {
    const { isPlaying } = this.transport.getSnapshot();

    this.drumPart = context.drumPart;
    this.delaySeconds = context.delaySeconds;
    this.mapping = context.mapping;
    this.renderer.setContext(
      {
        drumPart: context.drumPart,
        renderData: context.renderData,
      },
      isPlaying,
    );
    this.transport.setContext({
      drumPart: context.drumPart,
      delaySeconds: context.delaySeconds,
      countInEnabled: context.countInEnabled,
      finishAfterLastNote: context.finishAfterLastNote,
    });
    this.judge.setContext({
      drumPart: context.drumPart,
      mapping: context.mapping,
    });

    this.renderFrame();
  }

  setSettings(settings: EngineSettings): void {
    this.renderer.setSettings(settings.playheadStyle);
    this.renderFrame();
  }

  setClickSettings(volume: number, tone: number): void {
    this.transport.setClickSettings(volume, tone);
  }

  setMapping(mapping: InputMapping): void {
    this.mapping = mapping;
    this.judge.setContext({
      drumPart: this.drumPart,
      mapping,
    });
  }

  setRendererRefs(rendererRefs: GameRendererRefs): void {
    this.renderer.setRefs(rendererRefs);
    this.renderFrame();
  }

  setDev(isDev: boolean): void {
    this.transport.setDev(isDev);
  }

  setLoopRegion(region: LoopRegion | undefined): void {
    this.judge.setLoopRegion(region);
    this.transport.setLoopRegion(region);
  }

  play(): void {
    this.transport.play();
  }

  playFromTick(tick: number): void {
    this.transport.playFromTick(tick);
  }

  pause(): void {
    this.transport.pause();
  }

  cancel(): void {
    this.transport.cancel();
  }

  seekSeconds(seconds: number): void {
    this.transport.seekSeconds(seconds);
  }

  setStemVolume(name: string, gain: number): void {
    this.transport.setStemVolume(name, gain);
  }

  setMasterVolume(gain: number): void {
    this.transport.setMasterVolume(gain);
  }

  setPlaybackSpeed(speed: number): void {
    this.transport.setPlaybackSpeed(speed);
  }

  renderFrame(): void {
    const tick = this.currentTick;

    if (tick === undefined) {
      return;
    }

    this.judge.setTick(tick);
    this.renderer.render(this.drumPartSeconds, tick);
  }

  dispose(): void {
    this.timeUnsub();
    this.transportUnsub();
    this.inputUnsub();
    this.hitUnsub();
    this.transport.dispose();
  }

  private handleFrame = (): void => {
    this.renderFrame();
  };

  private handleTransportChange = (): void => {
    this.judge.setEnabled(this.transport.getSnapshot().isPlaying);
  };

  private handleEnded(): void {
    this.onEndedCb({
      hitNotes: this.judge.hitCount,
      falseHits: this.judge.falseHitCount,
      totalNotes: this.totalNotes(),
    });
  }

  private totalNotes(): number {
    return (this.drumPart?.measures ?? [])
      .flatMap((measure) => measure.notes)
      .filter((note) => !note.isRest)
      .reduce((sum, note) => sum + note.drums.length, 0);
  }
}
