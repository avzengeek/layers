import { describe, expect, it } from 'vitest';
import { compareCells, eqScore, finalScore, rhythmCounts, rhythmScore, scoreLayer } from '../src/game/scoring';
import { applyCompletion } from '../src/game/storage';
import { shareText } from '../src/game/share';
import { generatePuzzle } from '../src/puzzle/generator';

const P = (s: string) => [...s].map((c) => c === 'x');
const flat = { low: 0, mid: 0, high: 0 };

describe('rhythm F1', () => {
  it('counts hits, misses, false positives', () => {
    expect(rhythmCounts(P('x.x.'), P('xx..'))).toEqual({ hits: 1, misses: 1, fp: 1 });
    expect(compareCells(P('x.x.'), P('xx..'))).toEqual(['hit', 'fp', 'miss', 'off']);
  });
  it('perfect = 1, nothing = 0', () => {
    expect(rhythmScore(rhythmCounts(P('x...x...'), P('x...x...')))).toBe(1);
    expect(rhythmScore(rhythmCounts(P('x...x...'), P('........')))).toBe(0);
    expect(rhythmScore(rhythmCounts(P('x...x...'), P('.x...x..')))).toBe(0);
  });
  it('does not reward spamming every step', () => {
    const target = P('x...x...x...x...');
    const spam = rhythmScore(rhythmCounts(target, P('xxxxxxxxxxxxxxxx')));
    expect(spam).toBeCloseTo((2 * 4) / (2 * 4 + 0 + 12)); // 0.4
    const half = rhythmScore(rhythmCounts(target, P('x.......x.......')));
    expect(half).toBeGreaterThan(spam);
  });
  it('F1 is the harmonic mean of precision and recall', () => {
    const { hits, misses, fp } = rhythmCounts(P('xx.xx...'), P('x..xxx.x'));
    const prec = hits / (hits + fp), rec = hits / (hits + misses);
    expect(rhythmScore({ hits, misses, fp })).toBeCloseTo((2 * prec * rec) / (prec + rec));
  });
});

describe('EQ accuracy', () => {
  it('exact = 1, opposite extremes = 0', () => {
    expect(eqScore({ low: 6, mid: 0, high: -9 }, { low: 6, mid: 0, high: -9 })).toBe(1);
    expect(eqScore({ low: 12, mid: 12, high: 12 }, { low: -12, mid: -12, high: -12 })).toBe(0);
  });
  it('is 1 - sum|diff| / 72', () => {
    expect(eqScore({ low: 9, mid: 0, high: 0 }, flat)).toBeCloseTo(1 - 9 / 72);
    expect(eqScore({ low: 6, mid: -6, high: 0 }, { low: 3, mid: 0, high: 3 })).toBeCloseTo(1 - 12 / 72);
  });
});

describe('layer + final score', () => {
  it('weights rhythm 80 / EQ 20', () => {
    const r = scoreLayer(P('x...'), { low: 12, mid: 0, high: 0 }, P('x...'), { low: -12, mid: 0, high: 0 });
    expect(r.rhythm).toBe(1);
    expect(r.eq).toBeCloseTo(1 - 24 / 72);
    expect(r.score).toBeCloseTo(0.8 + 0.2 * (1 - 24 / 72));
  });
  it('final is the mean scaled to 1000', () => {
    expect(finalScore([{ score: 1 }, { score: 1 }, { score: 0.5 }, { score: 0.5 }, { score: 0 }])).toBe(600);
    expect(finalScore([])).toBe(0);
  });
});

describe('streaks', () => {
  const empty = { streak: 0, maxStreak: 0, lastCompleted: null, history: {} };
  it('extends on consecutive days and resets after a gap', () => {
    let s = applyCompletion(empty, '2026-12-10', 500);
    s = applyCompletion(s, '2026-12-11', 600);
    expect(s.streak).toBe(2);
    expect(applyCompletion(s, '2026-12-11', 999)).toBe(s); // idempotent
    s = applyCompletion(s, '2026-12-13', 700);
    expect(s.streak).toBe(1);
    expect(s.maxStreak).toBe(2);
    expect(Object.keys(s.history)).toHaveLength(3);
  });
});

describe('share text', () => {
  it('is spoiler-free (no step positions) and has one row per layer', () => {
    const p = generatePuzzle('2026-12-13');
    const results = p.layers.map((l) => scoreLayer(l.pattern, l.eq, l.pattern, flat));
    const text = shareText(p, results);
    const lines = text.split('\n');
    expect(lines[0]).toMatch(/^LAYERS #\d+ · \d+\/1000$/);
    expect(lines).toHaveLength(6);
    for (const line of lines.slice(1)) expect([...line.matchAll(/🟩|🟨|🟥|⬛/gu)]).toHaveLength(5);
  });
});
