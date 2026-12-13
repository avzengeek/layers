import { addDays } from '../puzzle/date';
import type { GameState } from './state';

const PREFIX = 'layers:v1:';

export interface Stats {
  streak: number;
  maxStreak: number;
  lastCompleted: string | null;
  history: Record<string, number>; // date -> score
}

const defaultStats = (): Stats => ({ streak: 0, maxStreak: 0, lastCompleted: null, history: {} });

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

export const loadRun = (date: string) => read<GameState>(`run:${date}`);
export const saveRun = (state: GameState) => write(`run:${state.date}`, state);
export const loadStats = (): Stats => ({ ...defaultStats(), ...(read<Stats>('stats') ?? {}) });

/** Pure streak update so it can be tested; idempotent for the same date. */
export function applyCompletion(stats: Stats, date: string, score: number): Stats {
  if (stats.history[date] !== undefined) return stats;
  const history = { ...stats.history, [date]: score };
  let streak = stats.streak;
  if (stats.lastCompleted === addDays(date, -1)) streak += 1;
  else if (stats.lastCompleted !== date) streak = 1;
  const isLatest = !stats.lastCompleted || stats.lastCompleted < date;
  return {
    history,
    streak: isLatest ? streak : stats.streak,
    maxStreak: Math.max(stats.maxStreak, isLatest ? streak : 0),
    lastCompleted: isLatest ? date : stats.lastCompleted,
  };
}

export function recordCompletion(date: string, score: number): Stats {
  const next = applyCompletion(loadStats(), date, score);
  write('stats', next);
  return next;
}

/** Streak shown to the player: broken if they skipped yesterday. */
export function liveStreak(stats: Stats, today: string): number {
  if (!stats.lastCompleted) return 0;
  return stats.lastCompleted === today || stats.lastCompleted === addDays(today, -1) ? stats.streak : 0;
}
