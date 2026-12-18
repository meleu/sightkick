export type Lane = 'kick' | 'snare' | 'yellow' | 'blue' | 'green';

export interface Cell {
  lane: Lane;
  tom: boolean;
  accent?: boolean;
}

export interface DslBlock {
  resolution: number;
  timeSig?: [number, number];
  hits: { tick: number; cells: Cell[] }[];
}
