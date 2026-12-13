import { BANDS, CONFIG, EQ_MAX_DIFF } from '../config';
import type { EqSetting, Pattern } from '../puzzle/types';

export type CellResult = 'hit' | 'miss' | 'fp' | 'off';

export interface RhythmCounts { hits: number; misses: number; fp: number }

export interface LayerResult extends RhythmCounts {
  rhythm: number; // 0..1
  eq: number; // 0..1
  score: number; // 0..1
  cells: CellResult[];
}

export function compareCells(target: Pattern, player: Pattern): CellResult[] {
  return target.map((t, i) => (t && player[i] ? 'hit' : t ? 'miss' : player[i] ? 'fp' : 'off'));
}

export function rhythmCounts(target: Pattern, player: Pattern): RhythmCounts {
  const c = { hits: 0, misses: 0, fp: 0 };
  for (const r of compareCells(target, player)) {
    if (r === 'hit') c.hits++;
    else if (r === 'miss') c.misses++;
    else if (r === 'fp') c.fp++;
  }
  return c;
}

/** F1 = 2TP / (2TP + FN + FP). Both empty counts as perfect. */
export function rhythmScore({ hits, misses, fp }: RhythmCounts): number {
  const denom = 2 * hits + misses + fp;
  return denom === 0 ? 1 : (2 * hits) / denom;
}

export function eqScore(target: EqSetting, player: EqSetting): number {
  const diff = BANDS.reduce((s, b) => s + Math.abs(target[b] - player[b]), 0);
  return Math.max(0, 1 - diff / EQ_MAX_DIFF);
}

export function scoreLayer(target: Pattern, targetEq: EqSetting, player: Pattern, playerEq: EqSetting): LayerResult {
  const counts = rhythmCounts(target, player);
  const rhythm = rhythmScore(counts);
  const eq = eqScore(targetEq, playerEq);
  const { rhythmWeight, eqWeight } = CONFIG.scoring;
  return {
    ...counts,
    rhythm,
    eq,
    score: (rhythm * rhythmWeight + eq * eqWeight) / (rhythmWeight + eqWeight),
    cells: compareCells(target, player),
  };
}

export function finalScore(results: { score: number }[]): number {
  if (!results.length) return 0;
  const mean = results.reduce((s, r) => s + r.score, 0) / results.length;
  return Math.round(mean * CONFIG.scoring.maxScore);
}
