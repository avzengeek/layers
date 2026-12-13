import { describe, expect, it } from 'vitest';
import { generatePuzzle } from '../src/puzzle/generator';
import { initialState, isValidState, reduce, type GameState } from '../src/game/state';
import { finalScore } from '../src/game/scoring';

const puzzle = generatePuzzle('2026-12-13');

describe('round state machine', () => {
  it('starts at round 0 with empty layers', () => {
    const s = initialState(puzzle);
    expect(s.round).toBe(0);
    expect(s.phase).toBe('playing');
    expect(s.layers.every((l) => l.pattern.every((v) => !v))).toBe(true);
  });

  it('toggles and sets EQ only on the current layer, immutably', () => {
    const s0 = initialState(puzzle);
    const s1 = reduce(s0, { type: 'toggle', step: 3 }, puzzle);
    expect(s1).not.toBe(s0);
    expect(s0.layers[0].pattern[3]).toBe(false);
    expect(s1.layers[0].pattern[3]).toBe(true);
    const s2 = reduce(s1, { type: 'setEq', band: 'low', value: 7 }, puzzle);
    expect(s2.layers[0].eq.low).toBe(6); // snapped to 3 dB grid
    expect(reduce(s2, { type: 'setEq', band: 'high', value: 99 }, puzzle).layers[0].eq.high).toBe(12);
    expect(reduce(s2, { type: 'toggle', step: 999 }, puzzle)).toBe(s2);
  });

  it('lock in scores the layer, freezes it and advances', () => {
    let s = initialState(puzzle);
    puzzle.layers[0].pattern.forEach((on, i) => { if (on) s = reduce(s, { type: 'toggle', step: i }, puzzle); });
    s = reduce(s, { type: 'lockIn' }, puzzle);
    expect(s.round).toBe(1);
    expect(s.results[0].rhythm).toBe(1);
    const frozen = s.layers[0];
    s = reduce(s, { type: 'toggle', step: 0 }, puzzle);
    expect(s.layers[0]).toBe(frozen); // earlier layer untouched
    expect(s.layers[1].pattern[0]).toBe(true);
  });

  it('a perfect run scores 1000 and ends in done; further actions are ignored', () => {
    let s: GameState = initialState(puzzle);
    for (const layer of puzzle.layers) {
      layer.pattern.forEach((on, i) => { if (on) s = reduce(s, { type: 'toggle', step: i }, puzzle); });
      for (const b of ['low', 'mid', 'high'] as const) s = reduce(s, { type: 'setEq', band: b, value: layer.eq[b] }, puzzle);
      s = reduce(s, { type: 'lockIn' }, puzzle);
    }
    expect(s.phase).toBe('done');
    expect(s.results).toHaveLength(5);
    expect(finalScore(s.results)).toBe(1000);
    expect(reduce(s, { type: 'lockIn' }, puzzle)).toBe(s);
    expect(isValidState(JSON.parse(JSON.stringify(s)), puzzle)).toBe(true);
  });

  it('an empty run scores only the EQ part', () => {
    let s = initialState(puzzle);
    for (let i = 0; i < 5; i++) s = reduce(s, { type: 'lockIn' }, puzzle);
    expect(s.phase).toBe('done');
    expect(s.results.every((r) => r.rhythm === 0)).toBe(true);
    expect(finalScore(s.results)).toBeLessThanOrEqual(200);
  });

  it('rejects saved state from another day or with the wrong shape', () => {
    const s = initialState(puzzle);
    expect(isValidState({ ...s, date: '2020-01-01' }, puzzle)).toBe(false);
    expect(isValidState({ ...s, round: 2 }, puzzle)).toBe(false);
    expect(isValidState(null, puzzle)).toBe(false);
  });
});
