import { DrumPart } from '../../../chart-parser/drum-part';
import { RenderData } from '../../../chart-parser/types';

export type PracticeNavDirection = 'up' | 'down' | 'left' | 'right';

function rowsOf(renderData: RenderData[]): number[][] {
  const rows: number[][] = [];

  renderData.forEach((rd, index) => {
    const row = rows[rows.length - 1];

    if (row && renderData[row[0]].yOffset === rd.yOffset) {
      row.push(index);
    } else {
      rows.push([index]);
    }
  });

  return rows;
}

export function neighborIndex(
  renderData: RenderData[],
  index: number,
  direction: PracticeNavDirection,
): number {
  const last = renderData.length - 1;

  if (direction === 'left') {
    return Math.max(0, index - 1);
  }

  if (direction === 'right') {
    return Math.min(last, index + 1);
  }

  const rows = rowsOf(renderData);
  const rowIndex = rows.findIndex((row) => row.includes(index));
  const column = rows[rowIndex].indexOf(index);
  const targetRow = direction === 'up' ? rowIndex - 1 : rowIndex + 1;

  if (targetRow < 0 || targetRow >= rows.length) {
    return index;
  }

  const row = rows[targetRow];

  return row[Math.min(column, row.length - 1)];
}

/**
 * The measure at this tick, falling back to the first or last measure outside
 * the Drum part.
 */
export function nearestMeasureIndex(drumPart: DrumPart, tick: number): number {
  const { measures } = drumPart;
  const index = drumPart.measureIndexAt(tick);

  if (index !== undefined) {
    return index;
  }

  if (measures.length === 0 || tick < measures[0].startTick) {
    return 0;
  }

  return measures.length - 1;
}
