import { CONFIG } from '../config';
import { stepDuration } from '../puzzle/grids';
import type { EqSetting, Pattern, Puzzle } from '../puzzle/types';
import { EqChain } from './eq';

export type Mode = 'target' | 'mix';

export interface MixSource {
  /** player patterns/EQ for each layer, read at schedule time */
  layers(): { pattern: Pattern; eq: EqSetting }[];
  /** how many layers (from 0) are audible in TARGET and MY MIX right now */
  activeCount(): number;
}

/**
 * Lookahead scheduler (Chris Wilson's "A Tale of Two Clocks" pattern): a timer only wakes us up;
 * every note is placed on the audio clock with start(when). Both buses get every step, and the mode
 * switch is just a gain crossfade, so TARGET and MY MIX stay sample-locked.
 */
export class AudioEngine {
  readonly ctx: AudioContext;
  private master: GainNode;
  private buses: Record<Mode, GainNode>;
  private chains: Record<Mode, EqChain[]> = { target: [], mix: [] };
  private previewBus: GainNode;
  private buffers: AudioBuffer[] = [];
  private puzzle: Puzzle | null = null;
  private source: MixSource | null = null;
  private timer: number | null = null;
  private nextTime = 0;
  private nextStep = 0;
  private queue: { step: number; time: number }[] = [];
  private lastMixEq: string[] = [];
  mode: Mode = 'target';
  playing = false;

  constructor() {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = CONFIG.audio.masterGain;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    this.buses = { target: this.ctx.createGain(), mix: this.ctx.createGain() };
    this.buses.target.connect(this.master);
    this.buses.mix.connect(this.master);
    this.buses.mix.gain.value = 0;
    this.previewBus = this.ctx.createGain();
    this.previewBus.connect(this.master);
  }

  /** Must be called from a user gesture (tap to start). */
  async unlock() {
    if (this.ctx.state !== 'running') await this.ctx.resume();
    // iOS: play a silent buffer inside the gesture
    const b = this.ctx.createBufferSource();
    b.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    b.connect(this.ctx.destination);
    b.start();
  }

  load(puzzle: Puzzle, buffers: AudioBuffer[], source: MixSource) {
    this.puzzle = puzzle;
    this.buffers = buffers;
    this.source = source;
    for (const mode of ['target', 'mix'] as Mode[]) {
      this.chains[mode].forEach((c) => c.disconnect());
      this.chains[mode] = puzzle.layers.map((l) => new EqChain(this.ctx, this.buses[mode], l.gain));
    }
    puzzle.layers.forEach((l, i) => this.chains.target[i].set(l.eq, false));
    this.lastMixEq = [];
    this.syncMixEq();
  }

  private syncMixEq() {
    if (!this.source) return;
    this.source.layers().forEach((l, i) => {
      const key = `${l.eq.low},${l.eq.mid},${l.eq.high}`;
      if (this.lastMixEq[i] !== key) {
        this.chains.mix[i]?.set(l.eq);
        this.lastMixEq[i] = key;
      }
    });
  }

  /** Call when the player changes EQ so it's heard immediately (not just at the next step). */
  refreshMix() {
    this.syncMixEq();
  }

  setMode(mode: Mode) {
    this.mode = mode;
    const t = this.ctx.currentTime;
    const x = CONFIG.audio.crossfadeSec;
    for (const m of ['target', 'mix'] as Mode[]) {
      const g = this.buses[m].gain;
      g.cancelScheduledValues(t);
      g.setValueAtTime(g.value, t);
      g.linearRampToValueAtTime(m === mode ? 1 : 0, t + x);
    }
  }

  start() {
    if (this.playing || !this.puzzle) return;
    this.playing = true;
    this.nextStep = 0;
    this.nextTime = this.ctx.currentTime + 0.06;
    this.queue = [];
    this.tick();
  }

  stop() {
    this.playing = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.queue = [];
  }

  private tick = () => {
    if (!this.playing || !this.puzzle) return;
    const dur = stepDuration(this.puzzle.grid, this.puzzle.bpm);
    // if we fell far behind (tab throttled), re-anchor instead of firing a burst of late notes
    if (this.nextTime < this.ctx.currentTime - 0.05) this.nextTime = this.ctx.currentTime + 0.02;
    this.syncMixEq();
    while (this.nextTime < this.ctx.currentTime + CONFIG.audio.scheduleAheadSec) {
      this.scheduleStep(this.nextStep, this.nextTime);
      this.queue.push({ step: this.nextStep, time: this.nextTime });
      this.nextTime += dur;
      this.nextStep = (this.nextStep + 1) % this.puzzle.grid.steps;
    }
    if (this.queue.length > 64) this.queue.splice(0, this.queue.length - 64);
    this.timer = window.setTimeout(this.tick, CONFIG.audio.lookaheadMs);
  };

  private scheduleStep(step: number, when: number) {
    const puzzle = this.puzzle!;
    const active = this.source?.activeCount() ?? 0;
    const mix = this.source?.layers() ?? [];
    for (let i = 0; i < active; i++) {
      if (puzzle.layers[i].pattern[step]) this.fire(i, this.chains.target[i].input, when);
      if (mix[i]?.pattern[step]) this.fire(i, this.chains.mix[i].input, when);
    }
  }

  private fire(layer: number, dest: AudioNode, when: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[layer];
    src.connect(dest);
    src.start(when);
  }

  /** Raw (flat EQ) audition of a sample. */
  preview(layer: number) {
    if (!this.puzzle) return;
    const g = this.ctx.createGain();
    g.gain.value = this.puzzle.layers[layer].gain;
    g.connect(this.previewBus);
    this.fire(layer, g, this.ctx.currentTime + 0.005);
  }

  /** Step currently sounding (for the playhead), or -1. */
  currentStep(): number {
    if (!this.playing) return -1;
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    let cur = -1;
    for (const q of this.queue) {
      if (q.time <= now) cur = q.step;
      else break;
    }
    return cur;
  }
}
