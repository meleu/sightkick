import { noteFlags } from 'scan-chart';
import { DrumPart } from '../../../chart-parser/drum-part';
import { ParsedChart, Measure } from '../../../chart-parser/types';
import { Cell, DslBlock, Lane, NoteEvent } from './types';
import { CYMBAL_LANES, LANE_BY_TYPE, TYPE_BY_LANE } from './constants';

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b;
}

function cellToken({ lane, tom, accent }: Cell): string {
  const parts: string[] = [lane];

  if (CYMBAL_LANES.has(lane) && tom) {
    parts.push('tom');
  }

  if (accent) {
    parts.push('accent');
  }

  return parts.join(':');
}

function parseCell(token: string): Cell | undefined {
  const [lane, ...flags] = token.split(':') as [Lane, ...string[]];

  if (!(lane in TYPE_BY_LANE)) {
    return undefined;
  }

  return {
    lane,
    tom: flags.includes('tom'),
    ...(flags.includes('accent') ? { accent: true } : {}),
  };
}

function cellFlags({ lane, tom, accent }: Cell): number {
  return (
    (CYMBAL_LANES.has(lane) && !tom ? noteFlags.cymbal : 0) |
    (accent ? noteFlags.accent : 0)
  );
}

function measureTicks([numerator, denominator]: [number, number], ppq: number) {
  return numerator * ((ppq * 4) / denominator);
}

/** Ticks per quarter note, the inverse of `measureTicks`. */
function measurePpq({ startTick, endTick, timeSig }: Measure) {
  const [numerator, denominator] = timeSig;

  return Math.round(((endTick - startTick) * denominator) / (numerator * 4));
}

export function parseDsl(text: string): DslBlock[] {
  return text
    .split(/\n\s*\n/)
    .map((chunk) =>
      chunk
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('#')),
    )
    .filter((lines) => lines.length > 0)
    .map((lines) => {
      const [header, ...noteLines] = lines;
      const resMatch = header.match(/res=(\d+)/);
      const tsMatch = header.match(/ts=(\d+)\/(\d+)/);

      if (!resMatch) {
        throw new Error(`DSL block missing res=: "${header}"`);
      }

      return {
        resolution: Number(resMatch[1]),
        timeSig: tsMatch
          ? ([Number(tsMatch[1]), Number(tsMatch[2])] as [number, number])
          : undefined,
        hits: noteLines.map((line) => {
          const [tick, ...tokens] = line.split(/\s+/);

          return {
            tick: Number(tick),
            cells: tokens
              .map(parseCell)
              .filter((cell): cell is Cell => cell !== undefined),
          };
        }),
      };
    });
}

export function buildParsedChartFromDsl(text: string): ParsedChart {
  const blocks = parseDsl(text);
  const target = blocks.reduce((acc, block) => lcm(acc, block.resolution), 1);
  const noteEventGroups: NoteEvent[][] = [];
  const timeSignatures: {
    tick: number;
    numerator: number;
    denominator: number;
  }[] = [];
  let absStart = 0;
  let prevSig: [number, number] = [4, 4];

  blocks.forEach((block, index) => {
    const scale = target / block.resolution;
    const sig = block.timeSig ?? prevSig;

    if (index === 0 || sig[0] !== prevSig[0] || sig[1] !== prevSig[1]) {
      timeSignatures.push({
        tick: absStart,
        numerator: sig[0],
        denominator: sig[1],
      });
    }

    block.hits.forEach(({ tick, cells }) => {
      if (cells.length === 0) {
        return;
      }

      const at = absStart + tick * scale;

      noteEventGroups.push(
        cells.map((cell) => ({
          tick: at,
          type: TYPE_BY_LANE[cell.lane],
          flags: cellFlags(cell),
          length: 0,
        })),
      );
    });
    absStart += measureTicks(sig, target);
    prevSig = sig;
  });

  noteEventGroups.sort((a, b) => a[0].tick - b[0].tick);

  return {
    resolution: target,
    timeSignatures,
    tempos: [],
    trackData: [
      {
        instrument: 'drums',
        difficulty: 'expert',
        noteEventGroups,
      },
    ],
  } as unknown as ParsedChart;
}

function eventToCell(type: number, flags: number): Cell | undefined {
  const lane = LANE_BY_TYPE[type];

  if (!lane) {
    return undefined;
  }

  const accent = (flags & noteFlags.accent) !== 0;

  return {
    lane,
    tom: CYMBAL_LANES.has(lane) && (flags & noteFlags.cymbal) === 0,
    ...(accent ? { accent: true } : {}),
  };
}

export function serializeMeasureToDsl(
  drumPart: DrumPart,
  measure: Measure,
): string {
  const byTick = new Map<number, string[]>();

  drumPart.notesIn(measure).forEach((note) => {
    const cell = eventToCell(note.type, note.flags);

    if (!cell) {
      return;
    }

    // Negative for a Note charted slightly before its measure's barline.
    const rel = note.tick - measure.startTick;
    const tokens = byTick.get(rel) ?? [];

    tokens.push(cellToken(cell));
    byTick.set(rel, tokens);
  });

  const header = `res=${measurePpq(measure)} ts=${measure.timeSig[0]}/${
    measure.timeSig[1]
  }`;
  const lines = [...byTick.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tick, tokens]) => `${tick} ${tokens.join(' ')}`);

  return [header, ...lines].join('\n');
}
