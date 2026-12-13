import type { Band } from '../config';
import type { SampleKind, SynthParams } from '../audio/synth';
import type { GridSpec } from './grids';

export type Role = 'kick' | 'snare' | 'hat' | 'perc' | 'fx';
export type Pattern = boolean[];
export type EqSetting = Record<Band, number>;

export interface PuzzleLayer {
  index: number;
  role: Role;
  sample: SampleKind;
  params: SynthParams;
  /** seed for noise inside the synth renderer */
  sampleSeed: number;
  pattern: Pattern;
  eq: EqSetting;
  color: string;
  /** level so layers sit together in the mix */
  gain: number;
}

export interface Puzzle {
  date: string;
  number: number;
  seed: number;
  difficulty: number; // 0..1
  genreId: string;
  genreName: string;
  bpm: number;
  grid: GridSpec;
  layers: PuzzleLayer[];
}
