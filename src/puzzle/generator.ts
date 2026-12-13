import { CONFIG, BANDS } from '../config';
import { AUDIBLE_BANDS, FX_KINDS, randomParams, type SampleKind } from '../audio/synth';
import { hashString, createRng, type Rng } from './prng';
import { puzzleNumber, weekdayIndex } from './date';
import { GRIDS, metricStrength, type GridKind, type GridSpec } from './grids';
import { GENRES, type Genre } from './genres';
import type { EqSetting, Pattern, Puzzle, PuzzleLayer, Role } from './types';

export const LAYER_COLORS = ['#b6ff1a', '#ff2bd6', '#19e6ff', '#ffe81a', '#9d5cff'];
export const ROLES: Role[] = ['kick', 'snare', 'hat', 'perc', 'fx'];
const ROLE_GAIN: Record<Role, number> = { kick: 0.95, snare: 0.7, hat: 0.38, perc: 0.5, fx: 0.45 };

export const parsePattern = (s: string): Pattern => [...s].map((c) => c === 'x');
const count = (p: Pattern) => p.filter(Boolean).length;
const same = (a: Pattern, b: Pattern) => a.every((v, i) => v === b[i]);

/** Weekday difficulty: Monday 0.1 … Sunday 0.85, plus a little seeded wobble. */
function difficultyFor(date: string, rng: Rng): number {
  const base = 0.1 + weekdayIndex(date) * 0.125;
  return Math.min(1, Math.max(0, base + rng.range(-0.05, 0.05)));
}

function chooseGrid(difficulty: number, rng: Rng): GridKind {
  const hard = Math.max(0, difficulty - 0.35);
  return rng.weighted<GridKind>([
    { item: 'sixteenths', weight: 1 },
    { item: 'triplets', weight: hard * 0.9 },
    { item: 'eighths2bar', weight: hard * 0.7 },
  ]);
}

function emptyPositions(p: Pattern, filter: (i: number) => boolean): number[] {
  return p.map((v, i) => (!v && filter(i) ? i : -1)).filter((i) => i >= 0);
}

function mutate(role: Role, base: Pattern, grid: GridSpec, m: number, rng: Rng, kick?: Pattern): Pattern {
  const p = base.slice();
  const n = p.length;
  const strength = (i: number) => metricStrength(grid, i);
  switch (role) {
    case 'kick': {
      if (rng.chance(0.3 + 0.4 * m)) {
        const cand = emptyPositions(p, (i) => strength(i) <= 1 && !p[(i + n - 1) % n]);
        if (cand.length) p[rng.pick(cand)] = true;
      }
      if (rng.chance(0.25 * m)) {
        const removable = p.map((v, i) => (v && strength(i) < 3 ? i : -1)).filter((i) => i >= 0);
        if (removable.length && count(p) > 2) p[rng.pick(removable)] = false;
      }
      p[0] = true; // kick always anchors the downbeat
      break;
    }
    case 'snare': {
      if (rng.chance(0.25 + 0.45 * m)) {
        const cand = emptyPositions(p, (i) => strength(i) === 0 || (grid.stepsPerBeat === 2 && strength(i) === 1));
        if (cand.length) p[rng.pick(cand)] = true;
      }
      break;
    }
    case 'hat': {
      for (let i = 0; i < n; i++) {
        if (p[i] && strength(i) <= 1 && rng.chance(0.08 + 0.22 * m)) p[i] = false;
        else if (!p[i] && rng.chance(0.05 + 0.15 * m)) p[i] = true;
      }
      break;
    }
    case 'perc': {
      const hits = p.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
      const moves = rng.chance(0.4 + 0.5 * m) ? (rng.chance(m) ? 2 : 1) : 0;
      for (let k = 0; k < moves && hits.length; k++) {
        const from = rng.pick(hits);
        const to = (from + (rng.chance(0.5) ? 1 : n - 1)) % n;
        if (!p[to]) { p[from] = false; p[to] = true; }
      }
      if (rng.chance(0.3 * m)) {
        const cand = emptyPositions(p, (i) => strength(i) === 0);
        if (cand.length) p[rng.pick(cand)] = true;
      }
      break;
    }
    case 'fx': {
      // sparse syncopations on weak positions, away from the kick
      const hitsWanted = 2 + (rng.chance(0.4 + 0.4 * m) ? 1 : 0) + (m > 0.7 && rng.chance(0.4) ? 1 : 0);
      const weight = [4, 2.2, 0.6, 0.15];
      const out: Pattern = new Array(n).fill(false);
      for (let k = 0; k < hitsWanted; k++) {
        const items = out
          .map((v, i) => ({ item: i, weight: v || out[(i + 1) % n] || out[(i + n - 1) % n] || kick?.[i] ? 0 : weight[3 - strength(i)] }))
          .filter((x) => x.weight > 0);
        if (!items.length) break;
        out[rng.weighted(items)] = true;
      }
      return out;
    }
  }
  return p;
}

function makeEq(sample: SampleKind, rng: Rng): EqSetting {
  const eq: EqSetting = { low: 0, mid: 0, high: 0 };
  const audible = BANDS.filter((b) => AUDIBLE_BANDS[sample].includes(b));
  const bands = rng.shuffle(audible).slice(0, rng.chance(CONFIG.eq.twoBandChance) ? 2 : 1);
  for (const b of bands) eq[b] = rng.pick(CONFIG.eq.targetMoves) * (rng.chance(0.5) ? 1 : -1);
  return eq;
}

function pickSample(role: Role, genre: Genre, rng: Rng): SampleKind {
  switch (role) {
    case 'kick': return 'kick';
    case 'snare': return rng.pick(genre.snareSamples);
    case 'hat': return rng.pick(genre.hatSamples);
    case 'perc': return rng.pick(genre.percSamples);
    case 'fx': return rng.pick(FX_KINDS);
  }
}

/** Deterministic: same date string → identical puzzle. */
export function generatePuzzle(date: string): Puzzle {
  const seed = hashString(`LAYERS:${date}`);
  const rng = createRng(seed);
  const difficulty = difficultyFor(date, rng.fork('difficulty'));
  const gridKind = chooseGrid(difficulty, rng.fork('grid'));
  const grid = GRIDS[gridKind];
  const genre = rng.fork('genre').pick(GENRES.filter((g) => g.grid === gridKind));
  const bpmRng = rng.fork('bpm');
  const bpm = Math.round(Math.min(CONFIG.puzzle.bpmMax, Math.max(CONFIG.puzzle.bpmMin, bpmRng.range(genre.bpm[0], genre.bpm[1] + 1))));

  const patterns: Pattern[] = [];
  const layers: PuzzleLayer[] = ROLES.map((role, index) => {
    const lr = rng.fork(`layer${index}`);
    // variation grows with layer index and with the day's difficulty
    const m = Math.min(1, difficulty * 0.7 + index * 0.08);
    const templates = role === 'fx' ? [''.padEnd(grid.steps, '.')] : genre[role];
    let pattern = mutate(role, parsePattern(lr.pick(templates)), grid, m, lr, patterns[0]);

    // constraints: 2 ≤ hits ≤ steps-2, unique vs earlier layers
    let guard = 0;
    while (guard++ < 20) {
      const c = count(pattern);
      if (c < 2) { const e = emptyPositions(pattern, () => true); pattern[lr.pick(e)] = true; continue; }
      if (c > grid.steps - 2) { const on = pattern.map((v, i) => (v && i !== 0 ? i : -1)).filter((i) => i >= 0); pattern[lr.pick(on)] = false; continue; }
      if (patterns.some((q) => same(q, pattern))) {
        const weak = emptyPositions(pattern, (i) => metricStrength(grid, i) === 0);
        pattern[lr.pick(weak.length ? weak : emptyPositions(pattern, () => true))] = true;
        continue;
      }
      break;
    }
    patterns.push(pattern);

    const sample = pickSample(role, genre, lr);
    return {
      index,
      role,
      sample,
      params: randomParams(sample, lr.fork('params')),
      sampleSeed: hashString(`${seed}:sample:${index}`),
      pattern,
      eq: makeEq(sample, lr.fork('eq')),
      color: LAYER_COLORS[index],
      gain: ROLE_GAIN[role],
    };
  });

  return {
    date,
    number: puzzleNumber(date),
    seed,
    difficulty: +difficulty.toFixed(3),
    genreId: genre.id,
    genreName: genre.name,
    bpm,
    grid,
    layers,
  };
}
