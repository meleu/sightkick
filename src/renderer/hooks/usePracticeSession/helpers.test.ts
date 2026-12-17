import { describe, expect, it } from 'vitest';
import { Measure, RenderData } from '../../../chart-parser/types';
import { makeDrumPart } from '../../../chart-parser/test-support';
import { nearestMeasureIndex, neighborIndex } from './helpers';

function makeRenderData(rowSizes: number[]): RenderData[] {
  const data: Partial<RenderData>[] = [];
  let yOffset = 0;

  rowSizes.forEach((size) => {
    for (let i = 0; i < size; i += 1) {
      const startTick = data.length * 100;

      data.push({
        yOffset,
        measure: {
          startTick,
          endTick: startTick + 100,
        } as RenderData['measure'],
      });
    }

    yOffset += 100;
  });

  return data as RenderData[];
}

const RENDER_DATA = makeRenderData([3, 3]);

describe('neighborIndex', () => {
  it('moves left and right within bounds', () => {
    expect(neighborIndex(RENDER_DATA, 2, 'right')).toBe(3);
    expect(neighborIndex(RENDER_DATA, 2, 'left')).toBe(1);
    expect(neighborIndex(RENDER_DATA, 0, 'left')).toBe(0);
    expect(neighborIndex(RENDER_DATA, 5, 'right')).toBe(5);
  });

  it('moves between rows keeping the column, clamped', () => {
    expect(neighborIndex(RENDER_DATA, 1, 'down')).toBe(4);
    expect(neighborIndex(RENDER_DATA, 4, 'up')).toBe(1);
    expect(neighborIndex(RENDER_DATA, 1, 'up')).toBe(1);
    expect(neighborIndex(RENDER_DATA, 4, 'down')).toBe(4);
  });
});

describe('nearestMeasureIndex', () => {
  const PART = makeDrumPart(RENDER_DATA.map((rd) => rd.measure));

  it('finds the measure containing the tick', () => {
    expect(nearestMeasureIndex(PART, 0)).toBe(0);
    expect(nearestMeasureIndex(PART, 250)).toBe(2);
    expect(nearestMeasureIndex(PART, 550)).toBe(5);
  });

  it('clamps ticks before the first and after the last measure', () => {
    expect(nearestMeasureIndex(PART, -50)).toBe(0);
    expect(nearestMeasureIndex(PART, 9999)).toBe(5);
  });

  it('returns 0 with no measures', () => {
    expect(nearestMeasureIndex(makeDrumPart(), 100)).toBe(0);
  });

  it('picks the later measure where two overlap', () => {
    const overlapping = makeDrumPart([
      { startTick: 0, endTick: 100 },
      { startTick: 50, endTick: 150 },
    ] as Measure[]);

    expect(nearestMeasureIndex(overlapping, 49)).toBe(0);
    expect(nearestMeasureIndex(overlapping, 50)).toBe(1);
  });
});
