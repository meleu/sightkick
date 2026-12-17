import { Difficulty, parseChartFile } from 'scan-chart';
import { ChartParser } from './parser';
import { secondsToTicks, ticksToSeconds } from './timing';
import { ChartedNote, Measure, ParsedChart } from './types';

export interface DrumPartFile {
  fileData: Buffer | Uint8Array;
  format: 'mid' | 'chart';
  proDrums: boolean;
  fiveLaneDrums: boolean;
  difficulty: Difficulty;
}

interface DrumPartData {
  resolution: number;
  tempos: ParsedChart['tempos'];
  measures: readonly Measure[];
  notes?: ReadonlyMap<Measure, readonly ChartedNote[]>;
}

/**
 * What the drummer plays in a Chart at one difficulty. It never changes in
 * place: to update anything, replace the whole Drum part. Times count from its
 * own start, so they don't include the Song's audio delay.
 */
export class DrumPart {
  readonly measures: readonly Measure[];
  readonly endSeconds: number;
  /** Only for the engine and practice session, until they take a Drum part. */
  readonly timing: Pick<ParsedChart, 'resolution' | 'tempos'>;
  private readonly notes: ReadonlyMap<Measure, readonly ChartedNote[]>;

  constructor({ resolution, tempos, measures, notes }: DrumPartData) {
    this.timing = { resolution, tempos };
    this.measures = measures;
    this.notes = notes ?? new Map();

    const lastMeasure = measures[measures.length - 1];

    this.endSeconds = lastMeasure ? this.tickToSeconds(lastMeasure.endTick) : 0;
  }

  /**
   * Throws if the file can't be parsed, or has no drum part at this difficulty.
   */
  static open({
    fileData,
    format,
    proDrums,
    fiveLaneDrums,
    difficulty,
  }: DrumPartFile): DrumPart {
    try {
      const chart = parseChartFile(new Uint8Array(fileData), format, {
        pro_drums: proDrums,
        five_lane_drums: fiveLaneDrums,
      });

      return DrumPart.fromChart(chart, fiveLaneDrums, difficulty);
    } catch (cause) {
      throw new Error('Could not open the drum part', { cause });
    }
  }

  static fromChart(
    chart: ParsedChart,
    fiveLaneDrums: boolean,
    difficulty: Difficulty = 'expert',
  ): DrumPart {
    const parser = new ChartParser(chart, fiveLaneDrums, difficulty);
    const notes = new Map<Measure, ChartedNote[]>();

    chart.trackData
      .find((t) => t.instrument === 'drums' && t.difficulty === difficulty)
      ?.noteEventGroups.flat()
      .forEach((note) => {
        const index = parser.measureIndexForNote(note.tick);

        if (index === undefined) {
          return;
        }

        const measure = parser.measures[index];
        const measureNotes = notes.get(measure) ?? [];

        measureNotes.push(note);
        notes.set(measure, measureNotes);
      });

    return new DrumPart({
      resolution: chart.resolution,
      tempos: chart.tempos,
      measures: parser.measures,
      notes,
    });
  }

  tickToSeconds(tick: number): number {
    return ticksToSeconds(tick, this.timing.resolution, this.timing.tempos);
  }

  secondsToTick(seconds: number): number {
    return secondsToTicks(seconds, this.timing.resolution, this.timing.tempos);
  }

  /**
   * The index of the measure at this tick, or undefined outside the Drum part.
   * Where a time signature change makes measures overlap, the later one wins.
   */
  measureIndexAt(tick: number): number | undefined {
    let low = 0;
    let high = this.measures.length;

    while (low < high) {
      const mid = Math.floor((low + high) / 2);

      if (this.measures[mid].startTick <= tick) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }

    const index = low - 1;

    return index >= 0 && tick < this.measures[index].endTick
      ? index
      : undefined;
  }

  measureAt(tick: number): Measure | undefined {
    const index = this.measureIndexAt(tick);

    return index === undefined ? undefined : this.measures[index];
  }

  /** The Notes drawn in one of this Drum part's measures. */
  notesIn(measure: Measure): readonly ChartedNote[] {
    return this.notes.get(measure) ?? [];
  }
}
