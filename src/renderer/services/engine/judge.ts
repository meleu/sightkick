import { DrumPart } from '../../../chart-parser/drum-part';
import { Drum } from '../../../chart-parser/kit';
import { DrawnNote } from '../../../chart-parser/types';
import { InputMapping } from '../../../types';
import { InputEvent } from '../../input/types';
import {
  JudgeContext,
  JudgeHitHandler,
  LoopRegion,
  NoteEntry,
  NotePos,
} from './types';
import {
  ACCENT_VALUE_THRESHOLD,
  GHOST_VALUE_THRESHOLD,
  HIT_TOLERANCE_SECONDS,
} from './constants';
import { lowerBound } from '../../../lowerBound';

function hitToleranceTicks(drumPart: DrumPart, tick: number): number {
  const latestHit = drumPart.tickToSeconds(tick) + HIT_TOLERANCE_SECONDS;

  return drumPart.secondsToTick(latestHit) - tick;
}

export class Judge {
  private drumPart: DrumPart | undefined;
  private noteIndex: NoteEntry[] = [];
  private mapping: InputMapping = {};
  private loopRegion: LoopRegion | undefined;
  private enabled = false;
  private currentTick: number | undefined;
  private hits = new Map<number, Set<Drum>>();
  private hitTotal = 0;
  private falseHitTicks: number[] = [];
  private hitListeners = new Set<JudgeHitHandler>();

  setContext(context: JudgeContext): void {
    const drumPartChanged = this.drumPart !== context.drumPart;

    this.drumPart = context.drumPart;
    this.mapping = context.mapping;

    if (drumPartChanged) {
      this.buildNoteIndex();
      this.reset();
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setLoopRegion(region: LoopRegion | undefined): void {
    this.loopRegion = region;
    this.buildNoteIndex();
  }

  setTick(tick: number | undefined): void {
    if (tick === undefined) {
      this.currentTick = undefined;

      return;
    }

    const effectiveTick = this.wrapLoopTick(tick);

    if (
      this.loopRegion &&
      this.currentTick !== undefined &&
      effectiveTick < this.currentTick
    ) {
      this.rewindTo(effectiveTick);

      return;
    }

    this.currentTick = effectiveTick;
  }

  rewindTo(tick: number): void {
    for (const [hitTick, drums] of this.hits) {
      if (hitTick >= tick) {
        this.hitTotal -= drums.size;
        this.hits.delete(hitTick);
      }
    }

    this.falseHitTicks = this.falseHitTicks.filter((t) => t < tick);
    this.currentTick = tick;
  }

  onHit(listener: JudgeHitHandler): () => void {
    this.hitListeners.add(listener);

    return () => {
      this.hitListeners.delete(listener);
    };
  }

  isHit(tick: number, drum: Drum): boolean {
    return this.hits.get(tick)?.has(drum) ?? false;
  }

  get hitCount(): number {
    return this.hitTotal;
  }

  get falseHitCount(): number {
    return this.falseHitTicks.length;
  }

  reset(): void {
    this.hits.clear();
    this.hitTotal = 0;
    this.falseHitTicks = [];
  }

  private buildNoteIndex(): void {
    const index: NoteEntry[] = [];
    const loop = this.loopRegion;
    const hasLoop = loop !== undefined && loop.endTick > loop.startTick;

    this.drumPart?.measures.forEach((measure, measureIdx) => {
      measure.notes.forEach((note, noteIdx) => {
        if (
          !note.isRest &&
          (!hasLoop ||
            (note.tick >= loop.startTick && note.tick < loop.endTick))
        ) {
          index.push({ tick: note.tick, note, pos: { measureIdx, noteIdx } });
        }
      });
    });

    index.sort((a, b) => a.tick - b.tick);
    this.noteIndex = index;
  }

  private wrapLoopTick(tick: number): number {
    const loop = this.loopRegion;
    const drumPart = this.drumPart;

    if (
      !loop ||
      !drumPart ||
      loop.endTick <= loop.startTick ||
      this.noteIndex.length === 0 ||
      tick < loop.startTick ||
      tick >= loop.endTick
    ) {
      return tick;
    }

    const toleranceTicks = hitToleranceTicks(drumPart, tick);
    const nextFirstTick =
      loop.endTick + (this.noteIndex[0].tick - loop.startTick);
    const lastTick = this.noteIndex[this.noteIndex.length - 1].tick;
    const seamTick = Math.max(
      nextFirstTick - toleranceTicks,
      (lastTick + nextFirstTick) / 2,
    );

    return tick >= seamTick ? tick - (loop.endTick - loop.startTick) : tick;
  }

  private firstNoteAtOrAfter(tick: number): number {
    return lowerBound(
      this.noteIndex.length,
      (index) => this.noteIndex[index].tick >= tick,
    );
  }

  private recordHit(tick: number, drum: Drum): void {
    let drums = this.hits.get(tick);

    if (!drums) {
      drums = new Set();
      this.hits.set(tick, drums);
    }

    if (!drums.has(drum)) {
      drums.add(drum);
      this.hitTotal += 1;
    }
  }

  private isInSilentRegion(tick: number): boolean {
    const containing = this.drumPart?.measureAt(tick);

    if (!containing) {
      return true;
    }

    return containing.notes.every((note) => note.isRest);
  }

  private hasScoreableNoteNear(tick: number, toleranceTicks: number): boolean {
    const entry =
      this.noteIndex[this.firstNoteAtOrAfter(tick - toleranceTicks)];

    return entry !== undefined && entry.tick <= tick + toleranceTicks;
  }

  private maybeRecordFalseHit(tick: number, toleranceTicks: number): void {
    if (
      !this.isInSilentRegion(tick) ||
      this.hasScoreableNoteNear(tick, toleranceTicks)
    ) {
      this.falseHitTicks.push(tick);
    }
  }

  handleInput({ controlId, value }: InputEvent): void {
    if (value === 0 || !this.enabled) {
      return;
    }

    const struckDrums = new Set(
      (Object.entries(this.mapping) as [Drum, string[] | undefined][])
        .filter(([, controls]) => controls?.includes(controlId))
        .map(([drum]) => drum),
    );

    if (struckDrums.size === 0) {
      return;
    }

    const tick = this.currentTick;
    const drumPart = this.drumPart;

    if (tick === undefined || drumPart === undefined) {
      return;
    }

    const toleranceTicks = hitToleranceTicks(drumPart, tick);
    let bestDist = Infinity;
    let bestNote: DrawnNote | undefined;
    let bestPos: NotePos | undefined;

    for (
      let i = this.firstNoteAtOrAfter(tick - toleranceTicks);
      i < this.noteIndex.length;
      i += 1
    ) {
      const entry = this.noteIndex[i];

      if (entry.tick > tick + toleranceTicks) {
        break;
      }

      const dist = Math.abs(entry.tick - tick);

      if (dist >= bestDist) {
        continue;
      }

      if (entry.note.drums.some((drum) => struckDrums.has(drum))) {
        bestDist = dist;
        bestNote = entry.note;
        bestPos = entry.pos;
      }
    }

    if (!bestNote || !bestPos) {
      this.maybeRecordFalseHit(tick, toleranceTicks);

      return;
    }

    const hit = bestNote;
    const pos = bestPos;
    const passesVelocity = (drum: Drum) => {
      if (hit.accentedDrums?.includes(drum)) {
        return value > ACCENT_VALUE_THRESHOLD;
      }

      if (hit.ghostedDrums?.includes(drum)) {
        return value < GHOST_VALUE_THRESHOLD;
      }

      return true;
    };
    const newDrums = hit.drums.filter(
      (drum) =>
        struckDrums.has(drum) &&
        !this.isHit(hit.tick, drum) &&
        passesVelocity(drum),
    );

    if (newDrums.length === 0) {
      this.maybeRecordFalseHit(tick, toleranceTicks);

      return;
    }

    newDrums.forEach((drum) => this.recordHit(hit.tick, drum));
    this.hitListeners.forEach((listener) => listener(pos, newDrums));
  }
}
