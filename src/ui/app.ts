import { BANDS, CONFIG, type Band } from '../config';
import { AudioEngine, type Mode } from '../audio/engine';
import { loadSamples, type LoadedSamples } from '../audio/samples';
import { SAMPLE_LABELS } from '../audio/synth';
import { isBarStart, isBeatStart } from '../puzzle/grids';
import type { Puzzle } from '../puzzle/types';
import { generatePuzzle } from '../puzzle/generator';
import { addDays, CONFIG_EPOCH, toDateKey } from '../puzzle/date';
import { initialState, isValidState, reduce, type Action, type GameState } from '../game/state';
import { finalScore, type CellResult } from '../game/scoring';
import { liveStreak, loadRun, loadStats, recordCompletion, saveRun, type Stats } from '../game/storage';
import { shareText } from '../game/share';
import { shape, SVG_DEFS } from './poly';

type Screen = 'start' | 'loading' | 'play' | 'results';
type Zone = 'steps' | Band;
const ZONES: Zone[] = ['steps', 'low', 'mid', 'high'];
const ROLE_LABEL = { kick: 'KICK', snare: 'SNARE', hat: 'HATS', perc: 'PERC', fx: 'FX' } as const;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const db = (v: number) => (v > 0 ? `+${v}` : `${v}`);

/** Beat-position labels for the ruler ("1 e + a", triplets "1 ⋅ ⋅", 2-bar "1 + 2 + …"). */
function rulerLabel(puzzle: Puzzle, step: number): string {
  const { stepsPerBeat, beatsPerBar } = puzzle.grid;
  const sub = step % stepsPerBeat;
  const beat = (Math.floor(step / stepsPerBeat) % beatsPerBar) + 1;
  if (sub === 0) return String(beat);
  if (stepsPerBeat === 4) return ['', 'e', '+', 'a'][sub];
  if (stepsPerBeat === 3) return ['', 'tri', 'let'][sub];
  return '+';
}

export class App {
  private screen: Screen = 'start';
  private state: GameState;
  private engine: AudioEngine | null = null;
  private samples: LoadedSamples | null = null;
  private stats: Stats;
  private mode: Mode = 'target';
  private cursor = { zone: 'steps' as Zone, step: 0 };
  // one-shot animation flags, cleared after the render that uses them
  private popStep: number | null = null;
  private pulseLayer: number | null = null;
  private thunkLayer: number | null = null;
  private toast: { text: string; layer: number } | null = null;
  private toastTimer: number | undefined;
  private copied = false;
  private lastPlayhead = -2;
  private error: string | null = null;

  constructor(private root: HTMLElement, private puzzle: Puzzle, private overridden: boolean) {
    const saved = loadRun(puzzle.date);
    this.state = isValidState(saved, puzzle) ? saved : initialState(puzzle);
    this.stats = loadStats();
    document.body.insertAdjacentHTML('afterbegin', SVG_DEFS);
    root.addEventListener('click', this.onClick);
    window.addEventListener('hashchange', () => {
      const h = location.hash.slice(1);
      const target = /^\d{4}-\d{2}-\d{2}$/.test(h) ? h : toDateKey(new Date());
      if (target !== this.puzzle.date) void this.switchTo(target);
    });
    window.addEventListener('keydown', this.onKey);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.engine?.playing) {
        this.engine.stop();
        this.render();
      }
    });
    this.render();
    requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------------ actions

  private get activeCount() {
    return this.state.phase === 'done' ? this.puzzle.layers.length : this.state.round + 1;
  }

  private dispatch(action: Action) {
    const prev = this.state;
    this.state = reduce(this.state, action, this.puzzle);
    if (this.state === prev) return;
    saveRun(this.state);
    if (action.type === 'setEq') this.engine?.refreshMix();
    if (action.type === 'lockIn') this.afterLock(prev.round);
    this.render();
  }

  private afterLock(layer: number) {
    const res = this.state.results[layer];
    this.pulseLayer = layer;
    const tag = res.rhythm >= 0.999 ? 'NAILED IT' : res.rhythm >= 0.75 ? 'CLOSE!' : res.rhythm >= 0.4 ? 'GETTING THERE' : 'OOF';
    this.showToast(`${tag} · ${ROLE_LABEL[this.puzzle.layers[layer].role]} ${Math.round(res.score * 100)} — ✓${res.hits} ✕${res.fp} ○${res.misses} · EQ ${pct(res.eq)}`, layer);
    this.cursor = { zone: 'steps', step: 0 };
    if (this.state.phase === 'done') {
      // archive days are practice: they don't touch the streak or history
      if (!this.overridden) this.stats = recordCompletion(this.puzzle.date, finalScore(this.state.results));
      const date = this.puzzle.date;
      window.setTimeout(() => {
        if (this.puzzle.date !== date) return;
        this.screen = 'results';
        this.mode = 'target';
        this.engine?.setMode('target');
        this.render();
      }, CONFIG.ui.roundFeedbackMs);
    } else {
      this.thunkLayer = this.state.round;
      // new layer: listen to the target first
      this.setMode('target', false);
    }
  }

  private showToast(text: string, layer: number) {
    this.toast = { text, layer };
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toast = null;
      this.render();
    }, CONFIG.ui.roundFeedbackMs + 600);
  }

  private setMode(mode: Mode, rerender = true) {
    this.mode = mode;
    this.engine?.setMode(mode);
    if (rerender) this.render();
  }

  private togglePlay() {
    if (!this.engine) return;
    if (this.engine.playing) this.engine.stop();
    else this.engine.start();
    this.render();
  }

  private async begin() {
    if (this.screen !== 'start') return;
    this.screen = 'loading';
    this.render();
    try {
      this.engine = new AudioEngine();
      await this.engine.unlock();
      this.samples = await loadSamples(this.engine.ctx, this.puzzle);
      this.engine.load(this.puzzle, this.samples.buffers, {
        layers: () => this.state.layers,
        activeCount: () => this.activeCount,
      });
      this.engine.setMode(this.mode);
      this.screen = this.state.phase === 'done' ? 'results' : 'play';
      this.thunkLayer = this.state.phase === 'done' ? null : this.state.round;
      this.engine.start();
    } catch (e) {
      this.error = `Audio couldn't start: ${(e as Error).message}`;
      this.screen = 'start';
    }
    this.render();
  }

  /** A random past day that hasn't been finished yet (falls back to any past day). */
  private randomPastDay(): string {
    const today = toDateKey(new Date());
    const days: string[] = [];
    for (let d = CONFIG_EPOCH; d < today; d = addDays(d, 1)) if (d !== this.puzzle.date) days.push(d);
    const fresh = days.filter((d) => loadRun(d)?.phase !== 'done');
    const pool = fresh.length ? fresh : days;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /** Load another day's puzzle in place, keeping the audio context alive. */
  private async switchTo(date: string) {
    const today = toDateKey(new Date());
    this.engine?.stop();
    this.puzzle = generatePuzzle(date);
    this.overridden = date !== today;
    const wantHash = this.overridden ? `#${date}` : '';
    if (location.hash !== wantHash) history.replaceState(null, '', location.pathname + location.search + wantHash);
    const saved = loadRun(date);
    this.state = isValidState(saved, this.puzzle) ? saved : initialState(this.puzzle);
    this.mode = 'target';
    this.cursor = { zone: 'steps', step: 0 };
    this.toast = null;
    this.copied = false;
    if (!this.engine) {
      this.screen = 'start';
      this.render();
      return;
    }
    this.screen = 'loading';
    this.render();
    this.samples = await loadSamples(this.engine.ctx, this.puzzle);
    this.engine.load(this.puzzle, this.samples.buffers, {
      layers: () => this.state.layers,
      activeCount: () => this.activeCount,
    });
    this.engine.setMode('target');
    this.screen = this.state.phase === 'done' ? 'results' : 'play';
    this.thunkLayer = this.state.phase === 'done' ? null : this.state.round;
    this.engine.start();
    this.render();
    window.scrollTo(0, 0);
  }

  private async share() {
    const text = shareText(this.puzzle, this.state.results, location.origin + location.pathname);
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      this.copied = true;
    } catch {
      this.copied = false;
      window.prompt('Copy your result:', text);
    }
    this.render();
  }

  // ------------------------------------------------------------------ input

  private onClick = (e: MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el || el.hasAttribute('disabled')) return;
    const a = el.dataset.action!;
    // mouse/touch clicks shouldn't leave focus on a control, or Space/Enter would re-press it
    if (e.detail > 0 && a !== 'toggle') el.blur();
    switch (a) {
      case 'start': void this.begin(); break;
      case 'toggle': {
        const step = Number(el.dataset.step);
        this.cursor = { zone: 'steps', step };
        this.popStep = step;
        this.dispatch({ type: 'toggle', step });
        break;
      }
      case 'eq': {
        const band = el.dataset.band as Band;
        const delta = Number(el.dataset.delta);
        this.cursor = { ...this.cursor, zone: band };
        this.dispatch({ type: 'setEq', band, value: this.state.layers[this.state.round].eq[band] + delta });
        break;
      }
      case 'eq-flat':
        for (const b of BANDS) this.dispatch({ type: 'setEq', band: b, value: 0 });
        break;
      case 'lock': this.dispatch({ type: 'lockIn' }); break;
      case 'mode': this.setMode(el.dataset.mode as Mode); break;
      case 'play': this.togglePlay(); break;
      case 'preview': this.engine?.preview(Number(el.dataset.layer)); break;
      case 'share': void this.share(); break;
      case 'another': void this.switchTo(this.randomPastDay()); break;
      case 'today': void this.switchTo(toDateKey(new Date())); break;
    }
  };

  private onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (this.screen === 'start' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      void this.begin();
      return;
    }
    if (this.screen !== 'play' && this.screen !== 'results') return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === 't') { this.setMode(this.mode === 'target' ? 'mix' : 'target'); return; }
    if (key === 'p') { this.togglePlay(); return; }
    if (this.screen !== 'play' || this.state.phase === 'done') return;

    // let Space/Enter activate a focused ordinary button (EQ, transport…) natively
    const focused = document.activeElement as HTMLElement | null;
    const onPlainButton = focused?.tagName === 'BUTTON' && focused.dataset.action !== 'toggle';
    const steps = this.puzzle.grid.steps;
    const zi = ZONES.indexOf(this.cursor.zone);

    switch (key) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        e.preventDefault();
        const d = key === 'ArrowLeft' ? -1 : 1;
        if (this.cursor.zone === 'steps') {
          this.cursor.step = (this.cursor.step + d + steps) % steps;
          this.render();
          this.focusCursor();
        } else {
          const band = this.cursor.zone;
          this.dispatch({ type: 'setEq', band, value: this.state.layers[this.state.round].eq[band] + d * CONFIG.eq.stepDb });
        }
        break;
      }
      case 'ArrowUp':
      case 'ArrowDown': {
        e.preventDefault();
        const nz = Math.min(ZONES.length - 1, Math.max(0, zi + (key === 'ArrowUp' ? -1 : 1)));
        this.cursor.zone = ZONES[nz];
        this.render();
        this.focusCursor();
        break;
      }
      case ' ':
        if (onPlainButton) return;
        e.preventDefault();
        if (this.cursor.zone === 'steps') {
          this.popStep = this.cursor.step;
          this.dispatch({ type: 'toggle', step: this.cursor.step });
          this.focusCursor();
        }
        break;
      case 'Enter':
        e.preventDefault();
        this.dispatch({ type: 'lockIn' });
        break;
    }
  };

  private focusCursor() {
    const sel = this.cursor.zone === 'steps' ? `[data-key="cell-${this.cursor.step}"]` : `[data-key="band-${this.cursor.zone}"]`;
    this.root.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ playhead

  private frame = () => {
    const step = this.engine?.currentStep() ?? -1;
    if (step !== this.lastPlayhead) {
      this.root.querySelectorAll('.ph').forEach((n) => n.classList.remove('ph'));
      if (step >= 0) this.root.querySelectorAll(`[data-col="${step}"]`).forEach((n) => n.classList.add('ph'));
      this.lastPlayhead = step;
    }
    requestAnimationFrame(this.frame);
  };

  // ------------------------------------------------------------------ render

  private render() {
    const focusKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    let html = '';
    if (this.screen === 'start' || this.screen === 'loading') html = this.renderStart();
    else if (this.screen === 'play') html = this.renderPlay();
    else html = this.renderResults();
    this.root.innerHTML = html;
    this.root.dataset.screen = this.screen;
    this.lastPlayhead = -2;
    if (focusKey) this.root.querySelector<HTMLElement>(`[data-key="${focusKey}"]`)?.focus({ preventScroll: true });
    this.popStep = null;
    this.pulseLayer = null;
    this.thunkLayer = null;
  }

  private header(): string {
    const p = this.puzzle;
    return `<header class="top">
      <h1 class="logo" aria-label="Layers">${'LAYERS'.split('').map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</h1>
      <div class="meta">#${p.number} · ${p.date}${this.overridden ? ' <em>(archive)</em>' : ''}</div>
    </header>`;
  }

  private renderStart(): string {
    const p = this.puzzle;
    const done = this.state.phase === 'done';
    const streak = liveStreak(this.stats, toDateKey(new Date()));
    const loading = this.screen === 'loading';
    return `${this.header()}
    <main class="start">
      <div class="panel intro">${shape('intro', { jitter: 3 })}
        <p class="tag">Hear the beat. Rebuild it. Layer by layer.</p>
        <ol class="how">
          <li><b>Listen</b> to the TARGET loop. Each round adds one more instrument.</li>
          <li><b>Program</b> the new layer's steps and nudge its EQ until MY MIX sounds the same.</li>
          <li><b>LOCK IN</b>. 5 rounds, one score, same beat for everyone today.</li>
        </ol>
        <div class="facts"><span>${p.bpm} BPM</span><span>${p.grid.label}</span><span>${'★'.repeat(1 + Math.round(p.difficulty * 4))}${'☆'.repeat(4 - Math.round(p.difficulty * 4))}</span></div>
      </div>
      <button class="btn big go" data-action="start" ${loading ? 'disabled' : ''}>${shape('go', { jitter: 5 })}<span>${loading ? 'WARMING UP…' : done ? 'SEE TODAY’S RESULT' : this.state.round > 0 ? 'TAP TO CONTINUE' : 'TAP TO START'}</span></button>
      <p class="hint">Turn your sound on 🔊 · Headphones help</p>
      ${streak ? `<p class="streak">🔥 ${streak}-day streak</p>` : ''}
      ${this.error ? `<p class="err">${esc(this.error)}</p>` : ''}
      ${this.screen === 'start' ? `<button class="btn linkish" data-action="${this.overridden ? 'today' : 'another'}" data-key="start-alt">${shape('start-alt', { jitter: 6 })}<span>${this.overridden ? 'Back to today’s beat' : '🎲 Play a random past day'}</span></button>` : ''}
    </main>`;
  }

  private transport(): string {
    const playing = this.engine?.playing ?? false;
    return `<div class="transport">
      <button class="btn playbtn" data-action="play" data-key="play" aria-label="${playing ? 'Pause' : 'Play'} (P)">${shape('play', { jitter: 6 })}<span>${playing ? '❚❚' : '▶'}</span></button>
      <div class="seg" role="radiogroup" aria-label="Listen to (T)">
        ${(['target', 'mix'] as Mode[]).map((m) => `<button class="btn seg-btn ${this.mode === m ? 'on' : ''}" role="radio" aria-checked="${this.mode === m}" data-action="mode" data-mode="${m}" data-key="mode-${m}">${shape(`mode-${m}`, { jitter: 5 })}<span>${m === 'target' ? '🎯 TARGET' : '🎧 MY MIX'}</span></button>`).join('')}
      </div>
      <span class="key-hint">T</span>
    </div>`;
  }

  private bank(): string {
    const cards = this.puzzle.layers.map((l, i) => {
      const revealed = i < this.activeCount;
      const cls = ['card', revealed ? 'revealed' : 'hidden', i === this.thunkLayer ? 'thunk' : '', i === this.state.round && this.state.phase !== 'done' ? 'current' : ''].join(' ');
      return `<button class="${cls}" style="--c:${l.color};animation-delay:${i === this.thunkLayer ? 0 : -(performance.now() % 1800)}ms" ${revealed ? `data-action="preview" data-layer="${i}" aria-label="Preview ${esc(this.sampleName(i))}"` : 'disabled aria-label="Locked sample"'}>
        ${shape(`card-${this.puzzle.date}-${i}`, { jitter: 7 })}
        <span class="card-n">${i + 1}</span>
        <span class="card-name">${revealed ? esc(this.sampleName(i)) : '?'}</span>
        <span class="card-role">${revealed ? ROLE_LABEL[l.role] : ''}</span>
      </button>`;
    });
    return `<section class="bank" aria-label="Sample bank">${cards.join('')}</section>`;
  }

  private sampleName(i: number): string {
    return this.samples?.names[i] ?? SAMPLE_LABELS[this.puzzle.layers[i].sample];
  }

  private ruler(): string {
    const g = this.puzzle.grid;
    return `<div class="row ruler" style="--steps:${g.steps}"><div class="row-label"></div><div class="cells">${Array.from({ length: g.steps }, (_, s) =>
      `<div class="rcell ${this.divClass(s)}" data-col="${s}">${rulerLabel(this.puzzle, s)}</div>`).join('')}</div></div>`;
  }

  private divClass(step: number) {
    const g = this.puzzle.grid;
    return isBarStart(g, step) ? 'bar-start' : isBeatStart(g, step) ? 'beat-start' : '';
  }

  private lockedCell(i: number, s: number, r: CellResult, pulse: boolean, delay = s * 35): string {
    const glyph = r === 'hit' ? '✓' : r === 'fp' ? '✕' : r === 'miss' ? '○' : '';
    const label = r === 'hit' ? 'correct' : r === 'fp' ? 'wrong extra hit' : r === 'miss' ? 'missed' : 'rest';
    return `<div class="cell res-${r} ${this.divClass(s)} ${pulse && r !== 'off' ? 'pulse' : ''}" data-col="${s}" style="animation-delay:${delay}ms" role="img" aria-label="Step ${s + 1}: ${label}">
      ${shape(`cell-${i}-${s}`, { jitter: 9, inset: 6 })}<span class="g">${glyph}</span></div>`;
  }

  private gridRows(): string {
    const p = this.puzzle;
    const rows = p.layers.map((l, i) => {
      const style = `--c:${l.color};--steps:${p.grid.steps};--half:${p.grid.steps / 2}`;
      const label = (extra = '') => `<div class="row-label">${shape(`lab-${i}`, { jitter: 6 })}<b>${ROLE_LABEL[l.role]}</b>${extra}</div>`;
      if (i < this.state.results.length) {
        const res = this.state.results[i];
        const cells = res.cells.map((r, s) => this.lockedCell(i, s, r, this.pulseLayer === i)).join('');
        return `<div class="row locked" style="${style}">${label(`<small>${Math.round(res.score * 100)}</small>`)}<div class="cells">${cells}</div></div>`;
      }
      if (i === this.state.round && this.state.phase === 'playing') {
        const pat = this.state.layers[i].pattern;
        const cells = pat.map((on, s) => {
          const cur = this.cursor.zone === 'steps' && this.cursor.step === s;
          return `<button class="cell edit ${on ? 'on' : ''} ${this.divClass(s)} ${this.popStep === s ? 'pop' : ''} ${cur ? 'cursor' : ''}" data-action="toggle" data-step="${s}" data-col="${s}" data-key="cell-${s}" aria-pressed="${on}" aria-label="Step ${s + 1}" tabindex="${cur ? 0 : -1}">${shape(`cell-${i}-${s}`, { jitter: 9, inset: 6 })}</button>`;
        }).join('');
        return `<div class="row active" style="${style}">${label('<small>NOW</small>')}<div class="cells">${cells}</div></div>`;
      }
      return `<div class="row future" style="${style}">${label()}<div class="cells">${Array.from({ length: p.grid.steps }, (_, s) => `<div class="cell ghost-row ${this.divClass(s)}" data-col="${s}">${shape(`cell-${i}-${s}`, { jitter: 9, inset: 6 })}</div>`).join('')}</div></div>`;
    });
    return `<section class="grid" aria-label="Step grid">${this.ruler()}${rows.join('')}</section>`;
  }

  private eqPanel(): string {
    const i = this.state.round;
    const eq = this.state.layers[i].eq;
    const { minDb, maxDb, stepDb } = CONFIG.eq;
    const segs = (v: number) => {
      const n = (maxDb - minDb) / stepDb + 1;
      return Array.from({ length: n }, (_, k) => {
        const d = minDb + k * stepDb;
        const lit = (v >= 0 && d >= 0 && d <= v) || (v <= 0 && d <= 0 && d >= v);
        return `<i class="${lit ? 'lit' : ''} ${d === 0 ? 'zero' : ''}"></i>`;
      }).join('');
    };
    const names = { low: 'LOW', mid: 'MID', high: 'HIGH' };
    const hz = { low: '200 Hz', mid: '1 kHz', high: '5 kHz' };
    return `<section class="panel eq" style="--c:${this.puzzle.layers[i].color}" aria-label="EQ for layer ${i + 1}">${shape(`eq-${i}`, { jitter: 3 })}
      <div class="eq-head"><b>EQ</b><span>${ROLE_LABEL[this.puzzle.layers[i].role]}</span><button class="btn tiny" data-action="eq-flat" data-key="eq-flat">${shape('flat', { jitter: 8 })}<span>FLAT</span></button></div>
      ${BANDS.map((b) => `<div class="band ${this.cursor.zone === b ? 'cursor' : ''}" data-key="band-${b}" tabindex="-1" role="group" aria-label="${names[b]} band ${db(eq[b])} dB">
        <span class="bname">${names[b]}<small>${hz[b]}</small></span>
        <button class="btn step" data-action="eq" data-band="${b}" data-delta="-${stepDb}" data-key="eq-${b}-dn" ${eq[b] <= minDb ? 'disabled' : ''} aria-label="${names[b]} down">${shape(`eqd-${b}`, { jitter: 9 })}<span>−</span></button>
        <span class="meter" aria-hidden="true">${segs(eq[b])}</span>
        <button class="btn step" data-action="eq" data-band="${b}" data-delta="${stepDb}" data-key="eq-${b}-up" ${eq[b] >= maxDb ? 'disabled' : ''} aria-label="${names[b]} up">${shape(`equ-${b}`, { jitter: 9 })}<span>+</span></button>
        <span class="dbv">${db(eq[b])}<small>dB</small></span>
      </div>`).join('')}
    </section>`;
  }

  private renderPlay(): string {
    const p = this.puzzle;
    const r = this.state.round;
    const done = this.state.phase === 'done';
    return `${this.header()}
    <main class="play">
      <div class="status"><span class="round">ROUND <b>${Math.min(r + 1, 5)}</b>/5</span><span>${p.bpm} BPM · ${p.grid.label}</span></div>
      ${this.transport()}
      ${this.bank()}
      ${this.gridRows()}
      <div class="controls">
        ${done ? '<div class="panel eq"><p class="wrap-up">That’s all five. Tallying up…</p></div>' : this.eqPanel()}
        <button class="btn big lock" data-action="lock" data-key="lock" ${done ? 'disabled' : ''} style="--c:${p.layers[Math.min(r, 4)].color}">${shape(`lock-${r}`, { jitter: 6 })}<span>LOCK IN ${done ? '' : ROLE_LABEL[p.layers[r].role]}</span></button>
      </div>
      <p class="keys">← → move · ↑ ↓ steps/EQ · Space toggle · Enter lock in · T target/mix · P play</p>
      ${this.toast ? `<div class="toast" role="status" style="--c:${p.layers[this.toast.layer].color}">${shape('toast', { jitter: 5 })}<span>${esc(this.toast.text)}</span></div>` : ''}
    </main>`;
  }

  private renderResults(): string {
    const p = this.puzzle;
    const res = this.state.results;
    const total = finalScore(res);
    const streak = liveStreak(this.stats, toDateKey(new Date()));
    const played = Object.keys(this.stats.history).length;
    const verdict = total >= 950 ? 'PERFECT EARS' : total >= 800 ? 'BIG GROOVE ENERGY' : total >= 600 ? 'SOLID BEATMAKER' : total >= 400 ? 'NODDING ALONG' : 'CAVE DRUMMER';
    const text = shareText(p, res);
    const reveal = p.layers.map((l, i) => {
      const style = `--c:${l.color};--steps:${p.grid.steps};--half:${p.grid.steps / 2}`;
      const r = res[i];
      const target = l.pattern.map((on, s) => `<div class="cell res-${on ? 'hit' : 'off'} ${this.divClass(s)}" data-col="${s}">${shape(`cell-${i}-${s}`, { jitter: 9, inset: 6 })}</div>`).join('');
      const mine = r.cells.map((c, s) => this.lockedCell(i, s, c, false)).join('');
      const eqRow = BANDS.map((b) => {
        const t = l.eq[b], m = this.state.layers[i].eq[b];
        return `<span class="${t === m ? 'ok' : 'bad'}">${b.toUpperCase()} ${db(t)}${t === m ? ' ✓' : ` <small>(you ${db(m)})</small>`}</span>`;
      }).join('');
      return `<div class="reveal-layer" style="${style}">
        <div class="rl-head"><b>${ROLE_LABEL[l.role]}</b> <span>${esc(this.sampleName(i))}</span><span class="rl-score">${Math.round(r.score * 100)}</span></div>
        <div class="rl-stats">Rhythm ${pct(r.rhythm)} (✓${r.hits} ✕${r.fp} ○${r.misses}) · EQ ${pct(r.eq)}</div>
        <div class="row reveal-row"><div class="row-label small">ANSWER</div><div class="cells">${target}</div></div>
        <div class="row reveal-row"><div class="row-label small">YOU</div><div class="cells">${mine}</div></div>
        <div class="eq-cmp">${eqRow}</div>
      </div>`;
    }).join('');
    const credits = this.samples?.credits.length
      ? `<p class="credits">Samples from Freesound (CC0): ${this.samples.credits.map((c) => `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.name)}</a> by ${esc(c.username)}`).join(', ')}</p>` : '';
    return `${this.header()}
    <main class="results">
      <div class="panel score-card">${shape('score', { jitter: 3 })}
        <div class="final"><span class="num">${total}</span><span class="of">/1000</span></div>
        <div class="verdict">${verdict}</div>
        <div class="facts"><span>${p.genreName}</span><span>${p.bpm} BPM</span><span>${p.grid.label}</span></div>
        <div class="stats"><span>🔥 ${streak} streak</span><span>🏆 best streak ${this.stats.maxStreak}</span><span>🎛️ ${played} played</span></div>
      </div>
      ${this.transport()}
      <pre class="share-text" aria-label="Share preview">${esc(text)}</pre>
      <button class="btn big share" data-action="share" data-key="share">${shape('share', { jitter: 5 })}<span>${this.copied ? 'COPIED! 📋' : 'SHARE RESULT'}</span></button>
      <div class="more">
        <button class="btn big another" data-action="another" data-key="another">${shape('another', { jitter: 5 })}<span>🎲 PLAY ANOTHER</span></button>
        ${this.overridden ? `<button class="btn today" data-action="today" data-key="today">${shape('today', { jitter: 6 })}<span>BACK TO TODAY</span></button>` : ''}
      </div>
      <h2>The full beat</h2>
      <p class="legend"><span class="lg hit">✓ hit</span><span class="lg fp">✕ extra</span><span class="lg miss">○ missed</span></p>
      <section class="reveal">${reveal}</section>
      ${credits}
      <p class="next">${this.overridden ? 'Archive day: practice only, it doesn’t count toward your streak.' : 'New beat at midnight. Come back tomorrow, or play a past day above.'}</p>
    </main>`;
  }
}
