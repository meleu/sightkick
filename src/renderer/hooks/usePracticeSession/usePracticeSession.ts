import {
  Dispatch,
  SetStateAction,
  useCallback,
  useEffect,
  useState,
} from 'react';
import { clamp } from 'es-toolkit';
import { DrumPart } from '../../../chart-parser/drum-part';
import { RenderData } from '../../../chart-parser/types';
import { PracticeRange } from '../../types';
import { ModePolicy } from '../../modes';
import { Engine } from '../../services/engine';
import { InputControlHandlers } from '../useInputControls';
import {
  PracticeNavDirection,
  nearestMeasureIndex,
  neighborIndex,
} from './helpers';

const MIN_SPEED = 0.3;
const MAX_SPEED = 2;

interface UsePracticeSessionParams {
  engine: Engine | undefined;
  policy: ModePolicy;
  drumPart: DrumPart | undefined;
  renderData: RenderData[];
  delaySeconds: number;
  isEnded: boolean;
  onExit: () => void;
}

interface UsePracticeSessionResult {
  focusIndex: number | undefined;
  controlHandlers: InputControlHandlers;
  practiceRange: PracticeRange | undefined;
  playbackSpeed: number;
  setPlaybackSpeed: Dispatch<SetStateAction<number>>;
  isLooping: boolean;
  setIsLooping: Dispatch<SetStateAction<boolean>>;
  onPracticeRangeChange: (range?: PracticeRange) => void;
  clearSelection: () => void;
}

export function usePracticeSession({
  engine,
  policy,
  drumPart,
  renderData,
  delaySeconds,
  isEnded,
  onExit,
}: UsePracticeSessionParams): UsePracticeSessionResult {
  const [focusIndex, setFocusIndex] = useState<number>();
  const [loopAnchor, setLoopAnchor] = useState<number>();
  const [practiceRange, setPracticeRange] = useState<PracticeRange>();
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [isLooping, setIsLooping] = useState(true);

  useEffect(() => {
    if (!policy.speedControl) {
      return;
    }

    engine?.setPlaybackSpeed(playbackSpeed);
  }, [engine, policy.speedControl, playbackSpeed]);

  useEffect(() => {
    if (policy.parkAtStartOnEnd && isEnded) {
      engine?.seekSeconds(delaySeconds);
    }
  }, [engine, policy.parkAtStartOnEnd, isEnded, delaySeconds]);

  useEffect(() => {
    const measures = drumPart?.measures ?? [];

    if (!policy.looping || !isLooping || measures.length === 0) {
      engine?.setLoopRegion(undefined);

      return;
    }

    const startMeasure =
      (practiceRange && measures[practiceRange.start]) ?? measures[0];
    const endMeasure =
      (practiceRange && measures[practiceRange.end]) ??
      measures[measures.length - 1];

    engine?.setLoopRegion({
      startTick: startMeasure.startTick,
      endTick: endMeasure.endTick,
    });
  }, [engine, policy.looping, isLooping, practiceRange, drumPart]);

  const clearSelection = useCallback(() => {
    setFocusIndex(undefined);
    setLoopAnchor(undefined);
  }, []);
  const measureAtPlayhead = () => {
    const tick = engine?.currentTick;

    if (!drumPart || tick === undefined) {
      return 0;
    }

    return nearestMeasureIndex(drumPart, tick);
  };
  const moveFocus = (direction: PracticeNavDirection) => {
    if (focusIndex === undefined) {
      setFocusIndex(measureAtPlayhead());

      if (isLooping) {
        setPracticeRange(undefined);
      }

      return;
    }

    const next = neighborIndex(renderData, focusIndex, direction);

    setFocusIndex(next);

    if (isLooping && loopAnchor !== undefined) {
      setPracticeRange({
        start: Math.min(loopAnchor, next),
        end: Math.max(loopAnchor, next),
      });
    }
  };
  const confirm = () => {
    if (focusIndex === undefined) {
      engine?.play();

      return;
    }

    if (isLooping && loopAnchor !== undefined) {
      engine?.play();
      clearSelection();

      return;
    }

    if (!isLooping) {
      const measure = drumPart?.measures[focusIndex];

      if (measure) {
        engine?.playFromTick(measure.startTick);
      }

      return;
    }

    setLoopAnchor(focusIndex);
    setPracticeRange({ start: focusIndex, end: focusIndex });
  };
  const back = () => {
    if (!isLooping) {
      if (focusIndex !== undefined) {
        setFocusIndex(undefined);
      } else {
        onExit();
      }

      return;
    }

    if (
      focusIndex !== undefined ||
      loopAnchor !== undefined ||
      practiceRange !== undefined
    ) {
      clearSelection();
      setPracticeRange(undefined);

      return;
    }

    onExit();
  };
  const togglePause = () => {
    const snapshot = engine?.getSnapshot();

    if (snapshot?.isCounting) {
      engine?.cancel();
    } else if (snapshot?.isPlaying) {
      engine?.pause();
    }
  };
  const changeSpeed = (delta: number) => {
    setPlaybackSpeed((speed) =>
      clamp(Math.round((speed + delta) * 10) / 10, MIN_SPEED, MAX_SPEED),
    );
  };
  const controlHandlers: InputControlHandlers = {
    up: () => moveFocus('up'),
    down: () => moveFocus('down'),
    left: () => moveFocus('left'),
    right: () => moveFocus('right'),
    confirm,
    back,
    pause: togglePause,
    faster: () => changeSpeed(0.1),
    slower: () => changeSpeed(-0.1),
  };
  const onPracticeRangeChange = useCallback((range?: PracticeRange) => {
    setPracticeRange(range);
    setFocusIndex(undefined);
    setLoopAnchor(undefined);
  }, []);

  return {
    focusIndex,
    controlHandlers,
    practiceRange,
    playbackSpeed,
    setPlaybackSpeed,
    isLooping,
    setIsLooping,
    onPracticeRangeChange,
    clearSelection,
  };
}
