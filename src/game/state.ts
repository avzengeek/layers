import { CONFIG, type Band } from '../config';
import type { EqSetting, Pattern, Puzzle } from '../puzzle/types';
import { scoreLayer, type LayerResult } from './scoring';

export interface PlayerLayer { pattern: Pattern; eq: EqSetting }

export interface GameState {
  date: string;
  round: number; // index of layer being programmed (0..4); equals layers.length when done
  layers: PlayerLayer[]; // one per layer; locked ones are frozen
  results: LayerResult[]; // one per locked layer
  phase: 'playing' | 'done';
}

export type Action =
  | { type: 'toggle'; step: number }
  | { type: 'setEq'; band: Band; value: number }
  | { type: 'lockIn' };

const clampEq = (v: number) => {
  const { minDb, maxDb, stepDb } = CONFIG.eq;
  return Math.min(maxDb, Math.max(minDb, Math.round(v / stepDb) * stepDb));
};

export function initialState(puzzle: Puzzle): GameState {
  return {
    date: puzzle.date,
    round: 0,
    layers: puzzle.layers.map(() => ({ pattern: new Array(puzzle.grid.steps).fill(false), eq: { low: 0, mid: 0, high: 0 } })),
    results: [],
    phase: 'playing',
  };
}

/** Pure reducer: returns a new state, never mutates the input. Locked layers can't change. */
export function reduce(state: GameState, action: Action, puzzle: Puzzle): GameState {
  if (state.phase === 'done') return state;
  const r = state.round;
  const cur = state.layers[r];
  const withLayer = (layer: PlayerLayer): GameState => ({
    ...state,
    layers: state.layers.map((l, i) => (i === r ? layer : l)),
  });

  switch (action.type) {
    case 'toggle': {
      if (action.step < 0 || action.step >= cur.pattern.length) return state;
      return withLayer({ ...cur, pattern: cur.pattern.map((v, i) => (i === action.step ? !v : v)) });
    }
    case 'setEq': {
      const value = clampEq(action.value);
      if (cur.eq[action.band] === value) return state;
      return withLayer({ ...cur, eq: { ...cur.eq, [action.band]: value } });
    }
    case 'lockIn': {
      const target = puzzle.layers[r];
      const result = scoreLayer(target.pattern, target.eq, cur.pattern, cur.eq);
      const results = [...state.results, result];
      const done = results.length >= puzzle.layers.length;
      return { ...state, results, round: r + 1, phase: done ? 'done' : 'playing' };
    }
  }
}

/** Validate something loaded from storage against the puzzle shape. */
export function isValidState(s: unknown, puzzle: Puzzle): s is GameState {
  const st = s as GameState;
  return (
    !!st && st.date === puzzle.date &&
    Array.isArray(st.layers) && st.layers.length === puzzle.layers.length &&
    st.layers.every((l) => Array.isArray(l.pattern) && l.pattern.length === puzzle.grid.steps && l.eq) &&
    Array.isArray(st.results) && st.results.length === st.round &&
    (st.phase === 'playing' || st.phase === 'done')
  );
}
