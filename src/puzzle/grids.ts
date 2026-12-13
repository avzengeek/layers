export type GridKind = 'sixteenths' | 'triplets' | 'eighths2bar';

export interface GridSpec {
  kind: GridKind;
  steps: number;
  stepsPerBeat: number;
  beatsPerBar: number;
  bars: number;
  label: string;
}

export const GRIDS: Record<GridKind, GridSpec> = {
  sixteenths: { kind: 'sixteenths', steps: 16, stepsPerBeat: 4, beatsPerBar: 4, bars: 1, label: '1 bar · 16th notes' },
  triplets: { kind: 'triplets', steps: 12, stepsPerBeat: 3, beatsPerBar: 4, bars: 1, label: '1 bar · 8th-note triplets' },
  eighths2bar: { kind: 'eighths2bar', steps: 16, stepsPerBeat: 2, beatsPerBar: 4, bars: 2, label: '2 bars · 8th notes' },
};

export function stepDuration(grid: GridSpec, bpm: number): number {
  return 60 / bpm / grid.stepsPerBeat;
}

/** Metric strength of a step: 3 = bar downbeat, 2 = beat, 1 = 8th offbeat, 0 = weakest subdivision. */
export function metricStrength(grid: GridSpec, step: number): number {
  const stepsPerBar = grid.stepsPerBeat * grid.beatsPerBar;
  if (step % stepsPerBar === 0) return 3;
  if (step % grid.stepsPerBeat === 0) return 2;
  if (grid.stepsPerBeat === 4 && step % 2 === 0) return 1;
  if (grid.stepsPerBeat === 2) return 1;
  return 0;
}

export function isBeatStart(grid: GridSpec, step: number): boolean {
  return step % grid.stepsPerBeat === 0;
}

export function isBarStart(grid: GridSpec, step: number): boolean {
  return step % (grid.stepsPerBeat * grid.beatsPerBar) === 0;
}
