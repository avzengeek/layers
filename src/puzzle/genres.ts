import type { GridKind } from './grids';
import type { SampleKind } from '../audio/synth';

/**
 * Genre templates. Patterns are strings, 'x' = hit, '.' = rest, one char per grid step.
 * The generator picks one variant per role and then applies seeded musical mutations.
 */
export interface Genre {
  id: string;
  name: string;
  grid: GridKind;
  bpm: [number, number];
  kick: string[];
  snare: string[];
  hat: string[];
  perc: string[];
  snareSamples: SampleKind[];
  hatSamples: SampleKind[];
  percSamples: SampleKind[];
}

export const GENRES: Genre[] = [
  // ---------- 1 bar of 16ths ----------
  {
    id: 'boombap', name: 'Boom Bap', grid: 'sixteenths', bpm: [86, 96],
    kick: ['x.........x.....', 'x.......x.x.....', 'x......x..x.....', 'x.x.......x..x..'],
    snare: ['....x.......x...'],
    hat: ['x.x.x.x.x.x.x.x.', 'x.x.x.x.x.x.x.xx'],
    perc: ['...x.......x....', '.......x......x.', '..x.......x...x.'],
    snareSamples: ['snare', 'snare', 'clap'], hatSamples: ['hatClosed'], percSamples: ['rim', 'shaker', 'cowbell'],
  },
  {
    id: 'house', name: 'House', grid: 'sixteenths', bpm: [120, 128],
    kick: ['x...x...x...x...'],
    snare: ['....x.......x...'],
    hat: ['..x...x...x...x.', 'x.xxx.xxx.xxx.xx'],
    perc: ['...x..x....x..x.', '.x.....x.x.....x', '..x..x....x..x..'],
    snareSamples: ['clap', 'clap', 'snare'], hatSamples: ['hatOpen', 'hatClosed'], percSamples: ['shaker', 'rim', 'cowbell', 'tom'],
  },
  {
    id: 'trap', name: 'Trap', grid: 'sixteenths', bpm: [130, 140],
    kick: ['x......x..x.....', 'x.....x...x..x..', 'x..x......x.....'],
    snare: ['........x.......'],
    hat: ['x.x.x.x.x.x.xxx.', 'x.x.x.xxx.x.x.x.', 'x.x.x.x.x.xxx.x.'],
    perc: ['...x.......x..x.', '.....x.......x..', '..x.....x.....x.'],
    snareSamples: ['clap', 'snare'], hatSamples: ['hatClosed'], percSamples: ['rim', 'tom', 'cowbell'],
  },
  {
    id: 'breakbeat', name: 'Breakbeat', grid: 'sixteenths', bpm: [128, 138],
    kick: ['x.x.......xx....', 'x.........x.x...', 'x.x.......x.....'],
    snare: ['....x..x.x..x...', '....x.......x..x', '....x..x....x...'],
    hat: ['x.x.x.x.x.x.x.x.', 'x.xxx.x.x.xxx.x.'],
    perc: ['..x.....x.....x.', '.....x.....x....'],
    snareSamples: ['snare'], hatSamples: ['hatClosed', 'hatOpen'], percSamples: ['tom', 'rim', 'shaker'],
  },
  {
    id: 'afrobeats', name: 'Afrobeats', grid: 'sixteenths', bpm: [100, 112],
    kick: ['x..x..x...x..x..', 'x.....x...x.....', 'x..x....x..x....'],
    snare: ['....x.......x...', '...x..x....x..x.'],
    hat: ['x.xxx.xxx.xxx.xx', 'x.x.x.x.x.x.x.x.'],
    perc: ['..x..x....x..x..', 'x..x..x...x.x...', '...x..x.x..x..x.'],
    snareSamples: ['rim', 'clap'], hatSamples: ['shaker', 'hatClosed'], percSamples: ['cowbell', 'tom', 'rim'],
  },
  {
    id: 'dembow', name: 'Dembow', grid: 'sixteenths', bpm: [108, 118],
    kick: ['x...x...x...x...'],
    snare: ['...x..x....x..x.'],
    hat: ['x.x.x.x.x.x.x.x.', '..x...x...x...x.'],
    perc: ['.x...x...x...x..', '..x.....x.x.....'],
    snareSamples: ['snare', 'rim'], hatSamples: ['hatClosed', 'shaker'], percSamples: ['tom', 'cowbell', 'rim'],
  },
  {
    id: 'reggaeton', name: 'Reggaeton', grid: 'sixteenths', bpm: [88, 98],
    kick: ['x...x...x...x...', 'x..x..x.x...x...'],
    snare: ['...x..x....x..x.', '...x..x....x....'],
    hat: ['x.x.x.x.x.x.x.x.', 'x.xxx.x.x.xxx.x.'],
    perc: ['......x.......x.', '.x.......x.x....'],
    snareSamples: ['snare', 'clap'], hatSamples: ['hatClosed', 'shaker'], percSamples: ['rim', 'tom', 'cowbell'],
  },
  {
    id: 'ukg', name: 'UK Garage', grid: 'sixteenths', bpm: [130, 136],
    kick: ['x.........x.....', 'x......x..x.....', 'x.........x..x..'],
    snare: ['....x.......x...'],
    hat: ['..x...x.x.x...x.', '..x.x.x...x.x.x.'],
    perc: ['.x.....x...x....', '...x.....x....x.'],
    snareSamples: ['clap', 'snare'], hatSamples: ['hatClosed', 'shaker'], percSamples: ['rim', 'cowbell'],
  },
  {
    id: 'funk', name: 'Funk', grid: 'sixteenths', bpm: [95, 110],
    kick: ['x.x....x..x.....', 'x......x.xx.....', 'x.x.......x..x..'],
    snare: ['....x..x.x..x...', '....x.......x...'],
    hat: ['xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx'],
    perc: ['..x.....x.....x.', '...x...x...x...x'],
    snareSamples: ['snare'], hatSamples: ['hatClosed'], percSamples: ['cowbell', 'tom', 'hatOpen'],
  },

  // ---------- 1 bar of 8th-note triplets (12 steps) ----------
  {
    id: 'shuffle', name: 'Shuffle', grid: 'triplets', bpm: [88, 112],
    kick: ['x.....x..x..', 'x.....x.....', 'x..x..x.....'],
    snare: ['...x.....x..'],
    hat: ['x.xx.xx.xx.x', 'x.xx.xx.xx.x'],
    perc: ['..x.....x..x', '.....x.....x'],
    snareSamples: ['snare', 'clap'], hatSamples: ['hatClosed'], percSamples: ['rim', 'tom'],
  },
  {
    id: 'afro68', name: '12/8 Afro', grid: 'triplets', bpm: [92, 120],
    kick: ['x.....x.....', 'x.....x..x..'],
    snare: ['...x.....x..', '...x..x..x..'],
    hat: ['x..x..x..x..', 'x.xx.xx.xx.x'],
    perc: ['x.x.xx.x.x.x', 'x.x.x.xx.x.x'],
    snareSamples: ['clap', 'rim'], hatSamples: ['shaker', 'hatClosed'], percSamples: ['cowbell'],
  },
  {
    id: 'traptrip', name: 'Triplet Trap', grid: 'triplets', bpm: [130, 140],
    kick: ['x.....x..x..', 'x....x...x..'],
    snare: ['......x.....'],
    hat: ['xxxx.xx.xxx.', 'x.xxxx.xx.xx'],
    perc: ['...x.....x..', '..x.....x...'],
    snareSamples: ['clap', 'snare'], hatSamples: ['hatClosed'], percSamples: ['rim', 'tom'],
  },
  {
    id: 'halftime', name: 'Swung Half-Time', grid: 'triplets', bpm: [85, 96],
    kick: ['x....x...x..', 'x.....x..x.x'],
    snare: ['......x.....'],
    hat: ['x.xx.xx.xx.x', 'x..x..x..x.x'],
    perc: ['..x.....x...', '.....x.....x'],
    snareSamples: ['snare', 'clap'], hatSamples: ['hatClosed', 'shaker'], percSamples: ['rim', 'cowbell'],
  },

  // ---------- 2 bars of 8ths (16 steps) ----------
  {
    id: 'rock', name: 'Rock', grid: 'eighths2bar', bpm: [100, 132],
    kick: ['x...xx..x..xx...', 'x...x...x...x.x.', 'x..x..x.x...xx..'],
    snare: ['..x...x...x...x.'],
    hat: ['xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.'],
    perc: ['.......x.......x', '...x.......x...x'],
    snareSamples: ['snare'], hatSamples: ['hatClosed', 'hatOpen'], percSamples: ['tom', 'cowbell'],
  },
  {
    id: 'onedrop', name: 'One Drop', grid: 'eighths2bar', bpm: [85, 96],
    kick: ['....x.......x...'],
    snare: ['....x.......x..x', '......x.......x.'],
    hat: ['.x.x.x.x.x.x.x.x', 'x.x.x.x.x.x.x.x.'],
    perc: ['.x...x...x...x..', '...x.......x....'],
    snareSamples: ['rim'], hatSamples: ['hatClosed', 'shaker'], percSamples: ['tom', 'cowbell', 'hatOpen'],
  },
  {
    id: 'boombap2', name: 'Two-Bar Boom Bap', grid: 'eighths2bar', bpm: [86, 96],
    kick: ['x....x..x..x.x..', 'x..x....x....x..', 'x....xx.x.......'],
    snare: ['..x...x...x...x.'],
    hat: ['xxxxxxxxxxxxxxxx', 'x.x.x.x.x.x.x.x.'],
    perc: ['.....x.......x..', '.x.......x.....x'],
    snareSamples: ['snare', 'clap'], hatSamples: ['hatClosed'], percSamples: ['rim', 'shaker'],
  },
  {
    id: 'cumbia', name: 'Cumbia', grid: 'eighths2bar', bpm: [90, 108],
    kick: ['x...x...x...x...', 'x..xx...x..xx...'],
    snare: ['..x...x...x...x.', '...x...x...x...x'],
    hat: ['xxxxxxxxxxxxxxxx', 'x.xxx.xxx.xxx.xx'],
    perc: ['.x.x...x.x.x...x', '...x...x...x...x'],
    snareSamples: ['rim', 'snare'], hatSamples: ['shaker'], percSamples: ['cowbell', 'tom'],
  },
];
