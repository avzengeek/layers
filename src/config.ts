/** All tunable numbers in one place. */
export const CONFIG = {
  scoring: {
    rhythmWeight: 0.8,
    eqWeight: 0.2,
    maxScore: 1000,
  },
  eq: {
    minDb: -12,
    maxDb: 12,
    stepDb: 3,
    /** Target EQ moves are drawn from these magnitudes (noticeable by ear). */
    targetMoves: [6, 9, 12],
    twoBandChance: 0.35,
    lowShelfHz: 200,
    peakHz: 1000,
    peakQ: 0.9,
    highShelfHz: 5000,
  },
  audio: {
    lookaheadMs: 25,
    scheduleAheadSec: 0.12,
    crossfadeSec: 0.015,
    masterGain: 0.8,
  },
  puzzle: {
    bpmMin: 85,
    bpmMax: 140,
    epoch: '2026-01-01',
    layers: 5,
  },
  ui: {
    roundFeedbackMs: 1600,
  },
} as const;

export const BANDS = ['low', 'mid', 'high'] as const;
export type Band = (typeof BANDS)[number];
export const EQ_MAX_DIFF = BANDS.length * (CONFIG.eq.maxDb - CONFIG.eq.minDb);
