import { describe, expect, it } from 'vitest';
import { createRng, hashString } from '../src/puzzle/prng';
import { generatePuzzle } from '../src/puzzle/generator';
import { GENRES } from '../src/puzzle/genres';
import { GRIDS } from '../src/puzzle/grids';
import { addDays, isDateKey, puzzleNumber, resolveDateKey } from '../src/puzzle/date';
import { AUDIBLE_BANDS, renderSample } from '../src/audio/synth';
import { CONFIG, BANDS } from '../src/config';

describe('seeded PRNG', () => {
  it('produces the same sequence for the same seed', () => {
    const a = createRng('2026-12-13'), b = createRng('2026-12-13');
    expect(Array.from({ length: 50 }, a.next)).toEqual(Array.from({ length: 50 }, b.next));
  });
  it('produces different sequences for different seeds', () => {
    const a = createRng('2026-12-13'), b = createRng('2026-12-14');
    expect(Array.from({ length: 10 }, a.next)).not.toEqual(Array.from({ length: 10 }, b.next));
  });
  it('stays in [0,1) and forks deterministically', () => {
    const r = createRng(1);
    for (let i = 0; i < 1000; i++) { const v = r.next(); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
    expect(createRng(5).fork('x').next()).toBe(createRng(5).fork('x').next());
    expect(hashString('abc')).toBe(hashString('abc'));
  });
});

describe('daily puzzle', () => {
  it('same date → identical puzzle', () => {
    expect(generatePuzzle('2026-12-13')).toEqual(generatePuzzle('2026-12-13'));
  });
  it('different date → different puzzle', () => {
    const a = generatePuzzle('2026-12-13'), b = generatePuzzle('2026-12-14');
    expect(a.layers.map((l) => l.pattern)).not.toEqual(b.layers.map((l) => l.pattern));
  });
  it('is well-formed for a whole year of dates', () => {
    const grids = new Set<string>(), genres = new Set<string>();
    let d = '2026-01-01';
    for (let i = 0; i < 400; i++, d = addDays(d, 1)) {
      const p = generatePuzzle(d);
      grids.add(p.grid.kind); genres.add(p.genreId);
      expect(p.bpm).toBeGreaterThanOrEqual(CONFIG.puzzle.bpmMin);
      expect(p.bpm).toBeLessThanOrEqual(CONFIG.puzzle.bpmMax);
      expect(p.layers).toHaveLength(5);
      expect(p.layers.map((l) => l.role)).toEqual(['kick', 'snare', 'hat', 'perc', 'fx']);
      const keys = p.layers.map((l) => l.pattern.join());
      expect(new Set(keys).size).toBe(5);
      for (const l of p.layers) {
        expect(l.pattern).toHaveLength(p.grid.steps);
        const hits = l.pattern.filter(Boolean).length;
        expect(hits).toBeGreaterThanOrEqual(2);
        expect(hits).toBeLessThanOrEqual(p.grid.steps - 2);
        const changed = BANDS.filter((b) => l.eq[b] !== 0);
        expect(changed.length).toBeGreaterThanOrEqual(1);
        expect(changed.length).toBeLessThanOrEqual(2);
        for (const b of BANDS) expect(Math.abs(l.eq[b]) % CONFIG.eq.stepDb).toBe(0);
        for (const b of changed) expect(AUDIBLE_BANDS[l.sample]).toContain(b);
      }
      expect(p.layers[0].pattern[0]).toBe(true); // kick on the downbeat
    }
    expect(grids.size).toBe(3);
    expect(genres.size).toBeGreaterThan(10);
  });
  it('genre templates match their grid length', () => {
    for (const g of GENRES) for (const role of ['kick', 'snare', 'hat', 'perc'] as const)
      for (const t of g[role]) expect(t, `${g.id}.${role}`).toHaveLength(GRIDS[g.grid].steps);
  });
});

describe('dates', () => {
  it('validates and numbers dates', () => {
    expect(isDateKey('2026-02-30')).toBe(false);
    expect(isDateKey('2026-12-13')).toBe(true);
    expect(puzzleNumber('2026-01-01')).toBe(1);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(resolveDateKey('?date=2026-05-05').key).toBe('2026-05-05');
    expect(resolveDateKey('?date=bogus', new Date(2026, 11, 13, 9)).key).toBe('2026-12-13');
  });
});

describe('synth samples', () => {
  it('renders deterministic, finite, normalized audio', () => {
    const p = generatePuzzle('2026-12-13');
    for (const l of p.layers) {
      const a = renderSample(l.sample, l.params, 44100, l.sampleSeed);
      const b = renderSample(l.sample, l.params, 44100, l.sampleSeed);
      expect(a).toEqual(b);
      expect(a.every(Number.isFinite)).toBe(true);
      expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(0.9001);
    }
  });
});

describe('archive days via hash', () => {
  const now = new Date(2026, 11, 13, 9);
  it('reads #YYYY-MM-DD, ignores junk and today', () => {
    expect(resolveDateKey('', now, '#2026-11-05')).toEqual({ key: '2026-11-05', overridden: true });
    expect(resolveDateKey('', now, '#nope')).toEqual({ key: '2026-12-13', overridden: false });
    expect(resolveDateKey('', now, '#2026-12-13').overridden).toBe(false);
  });
});
