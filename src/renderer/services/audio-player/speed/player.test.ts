import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  FakeAudioBuffer,
  FakeAudioContext,
  installFetchByByteLength,
  installWebAudio,
} from '../test-support';
import { SpeedAudioPlayer } from './player';
import { TrackConfig } from '../types';

const trimSpy = vi.hoisted(() => vi.fn((buffer: unknown) => buffer));

vi.mock('../helpers', () => ({ trimTrailingSilence: trimSpy }));

interface MockStream {
  channels: Float32Array[];
  init: ReturnType<typeof vi.fn>;
  setSpeed: ReturnType<typeof vi.fn>;
  seek: ReturnType<typeof vi.fn>;
  produce: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
  hold: () => () => void;
}

const { streams } = vi.hoisted(() => ({ streams: [] as MockStream[] }));

// Like the real stream, a new speed rewinds it to the start of the Song, and
// messages take effect in the order they are sent. Every sample it produces
// holds the Song time, in seconds, that its block starts at.
vi.mock('./stretch-stream', () => {
  class StretchStream {
    channels: Float32Array[] = [];
    speed = 1;
    sampleRate = 1;
    outputSample = 0;
    held: Promise<void> | undefined;

    init = vi.fn(
      (
        channels: Float32Array[],
        speed: number,
        _groups: unknown,
        sampleRate: number,
      ) => {
        this.channels = channels;
        this.speed = speed;
        this.sampleRate = sampleRate;
      },
    );

    setSpeed = vi.fn((speed: number) => {
      this.speed = speed;
      this.outputSample = 0;
    });

    seek = vi.fn((outputSample: number) => {
      this.outputSample = outputSample;
    });

    produce = vi.fn(async (frames: number) => {
      const songTime = (this.outputSample / this.sampleRate) * this.speed;
      const blocks = this.channels.map(() =>
        new Float32Array(frames * 512).fill(songTime),
      );

      this.outputSample += frames * 512;
      await this.held;

      return blocks;
    });

    destroy = vi.fn();

    /** Keeps produced blocks from arriving until the returned release. */
    hold() {
      let release = () => {};

      this.held = new Promise<void>((resolve) => {
        release = () => {
          this.held = undefined;
          resolve();
        };
      });

      return release;
    }

    constructor() {
      streams.push(this as unknown as MockStream);
    }
  }

  return { StretchStream };
});

let context: FakeAudioContext;
const TRACKS: TrackConfig[] = [{ name: 'drums', urls: ['d.ogg'] }];

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await Promise.resolve();
  }
}

async function makePlayer(onEnded = vi.fn()) {
  const player = new SpeedAudioPlayer(TRACKS, onEnded);

  await player.ready;
  await flush();

  return { player, onEnded, stream: streams[0] };
}

/** The chunks that will sound: when, and from which Song time. */
function scheduledChunks() {
  return context.bufferSources
    .filter((source) => !source.stopped)
    .map((source) => ({
      at: source.starts[0].at,
      songTime: (source.buffer as FakeAudioBuffer).getChannelData(0)[0],
    }));
}

function expectAudioToMatchPosition(player: SpeedAudioPlayer) {
  const chunks = scheduledChunks();

  expect(chunks.length).toBeGreaterThan(1);

  const { currentTime } = context;

  chunks.forEach(({ at, songTime }) => {
    // Just inside the chunk, as one can start right where the Loop wraps.
    context.currentTime = at + 0.001;
    expect(songTime).toBeCloseTo(player.currentTime, 2);
  });
  context.currentTime = currentTime;
}

beforeEach(() => {
  streams.length = 0;
  context = installWebAudio();
  installFetchByByteLength(() => 100);
  trimSpy.mockClear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('SpeedAudioPlayer', () => {
  it('initialises the stream with one voice per channel and the speed', async () => {
    const { stream } = await makePlayer();

    expect(stream.init).toHaveBeenCalledTimes(1);
    expect(stream.init.mock.calls[0][0]).toHaveLength(1);
    expect(stream.init.mock.calls[0][1]).toBe(1);
  });

  it('leaves the stream alone when destroyed while the audio is loading', async () => {
    const decode = vi.spyOn(context, 'decodeAudioData');
    const player = new SpeedAudioPlayer(TRACKS, vi.fn());

    player.destroy();
    await player.ready.catch(() => {});
    await flush();

    expect(streams[0].init).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
  });

  it('drops the audio when destroyed while it is being decoded', async () => {
    const player = new SpeedAudioPlayer(TRACKS, vi.fn());

    vi.spyOn(context, 'decodeAudioData').mockImplementation(async () => {
      player.destroy();

      return {} as never;
    });
    await player.ready.catch(() => {});

    expect(trimSpy).not.toHaveBeenCalled();
    expect(player.audioTracks).toEqual([]);
  });

  it('seeks to the output sample and schedules a first chunk on start', async () => {
    const { player, stream } = await makePlayer();

    await player.start(10);

    expect(stream.seek).toHaveBeenCalledWith(
      Math.round(10 * context.sampleRate),
    );
    expect(player.isInitialised).toBe(true);
    expect(context.bufferSources.length).toBeGreaterThan(0);
  });

  it('reports currentTime scaled by speed, floored at offset and capped at duration', async () => {
    const { player } = await makePlayer();

    player.setPlaybackSpeed(0.5);
    await flush();
    await player.start(4);

    context.currentTime = 10;
    expect(player.currentTime).toBeCloseTo(8.95, 5);

    context.currentTime = 0.05;
    expect(player.currentTime).toBe(4);

    context.currentTime = 1000;
    expect(player.currentTime).toBe(100);
  });

  it('sets the stream speed when changed while stopped', async () => {
    const { player, stream } = await makePlayer();

    stream.setSpeed.mockClear();
    player.setPlaybackSpeed(0.5);
    await flush();

    expect(stream.setSpeed).toHaveBeenCalledWith(0.5);
    expect(stream.seek).not.toHaveBeenCalled();
  });

  it('restarts from the current position when speed changes mid-playback', async () => {
    const { player, stream } = await makePlayer();

    await player.start(0);
    stream.seek.mockClear();
    stream.setSpeed.mockClear();

    player.setPlaybackSpeed(0.5);
    await flush();

    expect(stream.setSpeed).toHaveBeenCalledWith(0.5);
    expect(stream.seek).toHaveBeenCalled();
  });

  it('keeps the deferred start when speed changes before playback begins', async () => {
    const { player } = await makePlayer();
    const deferredStart = context.currentTime + 5;

    await player.start(0, deferredStart);
    await flush();

    const before = context.bufferSources.length;

    player.setPlaybackSpeed(0.5);
    await flush();

    const scheduled = context.bufferSources
      .slice(before)
      .flatMap((source) => source.starts.map((start) => start.at));

    expect(scheduled.length).toBeGreaterThan(0);
    scheduled.forEach((at) => expect(at).toBeCloseTo(deferredStart, 5));
  });

  it('stops tracks and clears initialisation on stop', async () => {
    const { player } = await makePlayer();

    await player.start(0);
    player.stop();

    expect(player.isInitialised).toBe(false);
    context.bufferSources.forEach((source) =>
      expect(source.stopped).toBe(true),
    );
  });

  it('destroys the stream and closes the context on destroy', async () => {
    const { player, stream } = await makePlayer();

    player.destroy();

    expect(stream.destroy).toHaveBeenCalledTimes(1);
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  it('fires onEnded once the whole song has been scheduled and played', async () => {
    installFetchByByteLength(() => 1);

    const onEnded = vi.fn();
    const { player } = await makePlayer(onEnded);

    player.setPlaybackSpeed(2);
    await flush();
    await player.start(0);

    context.currentTime = 5;
    await vi.advanceTimersByTimeAsync(150);

    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(player.isInitialised).toBe(false);
  });

  it('schedules loop iterations back-to-back with zero gap and wraps currentTime', async () => {
    const onEnded = vi.fn();
    const { player, stream } = await makePlayer(onEnded);

    player.setLoop({ start: 1, end: 2 });
    await player.start(1);

    await vi.advanceTimersByTimeAsync(150);

    expect(stream.seek).toHaveBeenCalledWith(
      Math.round(1 * context.sampleRate),
    );
    expect(stream.seek.mock.calls.length).toBeGreaterThanOrEqual(2);

    const chunks = context.bufferSources.map((source) => {
      const buf = source.buffer as { length: number };

      return {
        at: source.starts[0].at,
        duration: buf.length / context.sampleRate,
      };
    });

    expect(chunks.length).toBeGreaterThanOrEqual(3);

    for (let i = 1; i < chunks.length; i += 1) {
      expect(chunks[i].at).toBeCloseTo(
        chunks[i - 1].at + chunks[i - 1].duration,
        6,
      );
    }

    context.currentTime = 0.1 + 1.3;
    expect(player.currentTime).toBeCloseTo(1.3, 5);

    context.currentTime = 0.1 + 2.7;
    expect(player.currentTime).toBeCloseTo(1.7, 5);
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('rebases playback from the wrapped position when loop is cleared after wrapping', async () => {
    const { player, stream } = await makePlayer();

    player.setLoop({ start: 1, end: 2 });
    await player.start(1);
    await vi.advanceTimersByTimeAsync(150);

    context.currentTime = 0.1 + 1.4;
    stream.seek.mockClear();

    player.setLoop(undefined);
    await flush();

    expect(stream.seek).toHaveBeenCalledWith(
      Math.round(1.4 * context.sampleRate),
    );
    expect(player.currentTime).toBeCloseTo(1.4, 5);
  });

  describe('when the speed changes again before the last change took effect', () => {
    it('continues from the position shown, at the last speed', async () => {
      const { player, stream } = await makePlayer();

      await player.start(40);
      context.currentTime = 10.1;

      const release = stream.hold();

      for (const speed of [0.9, 0.8, 0.5]) {
        player.setPlaybackSpeed(speed);
        await flush();
      }

      release();
      await vi.advanceTimersByTimeAsync(150);

      expect(player.currentTime).toBeCloseTo(50, 5);
      expect(player.playbackSpeed).toBe(0.5);
      expectAudioToMatchPosition(player);
    });

    it('stays in the Loop', async () => {
      const { player, stream } = await makePlayer();

      player.setLoop({ start: 40, end: 42 });
      await player.start(40);
      context.currentTime = 1.1;

      const release = stream.hold();

      player.setPlaybackSpeed(0.9);
      await flush();
      player.setPlaybackSpeed(0.5);
      await flush();
      release();
      await vi.advanceTimersByTimeAsync(150);

      expect(player.currentTime).toBeCloseTo(41, 5);

      context.currentTime += 2;
      await vi.advanceTimersByTimeAsync(150);
      expect(scheduledChunks().map(({ songTime }) => songTime)).toContain(40);
      expectAudioToMatchPosition(player);
    });

    it('still waits for the end of the count-in', async () => {
      const { player, stream } = await makePlayer();
      const release = stream.hold();

      void player.start(40, 5);
      await flush();
      player.setPlaybackSpeed(0.9);
      await flush();
      player.setPlaybackSpeed(0.5);
      await flush();
      release();
      await vi.advanceTimersByTimeAsync(150);

      expect(scheduledChunks()[0].at).toBe(5);
      context.currentTime = 4;
      await vi.advanceTimersByTimeAsync(150);
      expectAudioToMatchPosition(player);
    });

    it('keeps the position to pause at, and stays paused', async () => {
      const { player, stream } = await makePlayer();

      await player.start(40);
      context.currentTime = 10.1;

      const release = stream.hold();

      player.setPlaybackSpeed(0.9);
      await flush();
      expect(player.currentTime).toBeCloseTo(50, 5);

      player.pause();
      player.setPlaybackSpeed(0.5);
      await flush();
      release();
      await vi.advanceTimersByTimeAsync(150);

      expect(context.state).toBe('suspended');
      expect(scheduledChunks()).toEqual([]);
    });

    it('stays paused when paused before the new speed is ready', async () => {
      const { player } = await makePlayer();

      await player.start(40);
      player.setPlaybackSpeed(0.9);
      player.pause();
      await flush();

      expect(context.state).toBe('suspended');
      expect(scheduledChunks()).toEqual([]);
    });
  });

  it('stays paused when the speed changes while the browser is still pausing', async () => {
    const { player } = await makePlayer();

    await player.start(40);
    context.suspend.mockImplementation(async () => {
      await Promise.resolve();
      context.state = 'suspended';
    });

    player.pause();
    player.setPlaybackSpeed(0.5);
    await flush();

    expect(context.state).toBe('suspended');
    expect(scheduledChunks()).toEqual([]);
  });
});
