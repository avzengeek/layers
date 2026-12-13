import { createRng, type Rng } from '../puzzle/prng';

/**
 * Built-in sample library. Every sound is rendered sample-by-sample in JS from a small
 * parameter set, so it's deterministic for a given (kind, params, seed) and needs no network.
 */
export type SampleKind =
  | 'kick' | 'snare' | 'clap' | 'hatClosed' | 'hatOpen' | 'rim' | 'tom' | 'cowbell' | 'shaker'
  | 'laser' | 'vinyl' | 'ping' | 'formant' | 'bubble';

export const FX_KINDS: SampleKind[] = ['laser', 'vinyl', 'ping', 'formant', 'bubble'];

export const SAMPLE_LABELS: Record<SampleKind, string> = {
  kick: 'Kick', snare: 'Snare', clap: 'Clap', hatClosed: 'Closed Hat', hatOpen: 'Open Hat',
  rim: 'Rim', tom: 'Tom', cowbell: 'Cowbell', shaker: 'Shaker',
  laser: 'Laser Zap', vinyl: 'Vinyl Crackle', ping: 'Metal Ping', formant: 'Vox Blip', bubble: 'Bubble Drop',
};

export type SynthParams = Record<string, number>;

/** Seeded per-day variation around each sound's character. */
export function randomParams(kind: SampleKind, rng: Rng): SynthParams {
  const r = (a: number, b: number) => +rng.range(a, b).toFixed(4);
  switch (kind) {
    case 'kick': return { f0: r(120, 190), f1: r(42, 58), pitchDecay: r(0.03, 0.07), decay: r(0.28, 0.55), click: r(0.1, 0.5), drive: r(1, 2.2) };
    case 'snare': return { tone: r(170, 240), toneMix: r(0.25, 0.5), decay: r(0.12, 0.24), noiseHp: r(1200, 2500), snap: r(0.5, 1) };
    case 'clap': return { bp: r(900, 1600), spread: r(0.008, 0.014), decay: r(0.12, 0.22), q: r(0.8, 1.6) };
    case 'hatClosed': return { hp: r(6000, 9000), decay: r(0.03, 0.07), metal: r(0.2, 0.6) };
    case 'hatOpen': return { hp: r(5500, 8000), decay: r(0.22, 0.4), metal: r(0.3, 0.7) };
    case 'rim': return { f: r(1600, 2400), decay: r(0.025, 0.05), body: r(380, 520) };
    case 'tom': return { f0: r(140, 230), drop: r(0.55, 0.75), decay: r(0.2, 0.38) };
    case 'cowbell': return { f1: r(530, 600), ratio: r(1.45, 1.52), decay: r(0.16, 0.3) };
    case 'shaker': return { bp: r(5000, 8000), attack: r(0.012, 0.03), decay: r(0.05, 0.1) };
    case 'laser': return { f0: r(2200, 4200), f1: r(120, 300), dur: r(0.14, 0.26), wobble: r(0, 18) };
    case 'vinyl': return { crackles: r(10, 22), thump: r(70, 110), dur: r(0.18, 0.3), bp: r(1500, 3000) };
    case 'ping': return { f: r(700, 1500), decay: r(0.25, 0.5), inharm: r(0.9, 1.1) };
    case 'formant': return { pitch: r(140, 260), glide: r(0.7, 1.4), f1: r(600, 850), f2: r(1000, 1900), dur: r(0.12, 0.2) };
    case 'bubble': return { f0: r(300, 500), rise: r(2.2, 4), dur: r(0.08, 0.14) };
  }
}

// ---------- tiny DSP helpers ----------
class Biquad {
  private b0 = 0; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  constructor(type: 'lp' | 'hp' | 'bp', freq: number, q: number, sr: number) {
    const w = (2 * Math.PI * Math.min(freq, sr * 0.45)) / sr;
    const cos = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    let b0: number, b1: number, b2: number;
    if (type === 'lp') { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = b0; }
    else { b0 = alpha; b1 = 0; b2 = -alpha; }
    const a0 = 1 + alpha;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = (-2 * cos) / a0; this.a2 = (1 - alpha) / a0;
  }
  run(x: number): number {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

const TAU = Math.PI * 2;

function normalize(buf: Float32Array, peak = 0.9): Float32Array {
  let max = 0;
  for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]));
  if (max > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / max;
  // 2 ms fade-out to avoid clicks
  const fade = Math.min(buf.length, 96);
  for (let i = 0; i < fade; i++) buf[buf.length - 1 - i] *= i / fade;
  return buf;
}

/** Render a one-shot. `seed` drives the noise so the result is fully deterministic. */
export function renderSample(kind: SampleKind, p: SynthParams, sr: number, seed: number): Float32Array {
  const noiseRng = createRng(seed);
  const noise = () => noiseRng.next() * 2 - 1;
  const len = (sec: number) => Math.max(1, Math.floor(sec * sr));
  let out: Float32Array;

  switch (kind) {
    case 'kick': {
      out = new Float32Array(len(p.decay * 1.6));
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const f = p.f1 + (p.f0 - p.f1) * Math.exp(-t / p.pitchDecay);
        ph += (TAU * f) / sr;
        const env = Math.exp(-t / (p.decay * 0.45));
        const click = t < 0.004 ? noise() * p.click * (1 - t / 0.004) : 0;
        out[i] = Math.tanh(Math.sin(ph) * env * p.drive) + click;
      }
      break;
    }
    case 'snare': {
      out = new Float32Array(len(p.decay * 2));
      const hp = new Biquad('hp', p.noiseHp, 0.7, sr);
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        ph += (TAU * p.tone * (1 + 0.5 * Math.exp(-t / 0.01))) / sr;
        const tone = Math.sin(ph) * Math.exp(-t / 0.05) * p.toneMix;
        const n = hp.run(noise()) * Math.exp(-t / (p.decay * 0.5)) * p.snap;
        out[i] = tone + n;
      }
      break;
    }
    case 'clap': {
      out = new Float32Array(len(p.decay * 2 + p.spread * 3));
      const bp = new Biquad('bp', p.bp, p.q, sr);
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        let env = 0;
        for (let k = 0; k < 3; k++) {
          const tk = t - k * p.spread;
          if (tk >= 0 && tk < p.spread) env = Math.max(env, Math.exp(-tk / 0.004));
        }
        const tail = t >= 3 * p.spread ? Math.exp(-(t - 3 * p.spread) / (p.decay * 0.4)) : 0;
        out[i] = bp.run(noise()) * Math.max(env, tail);
      }
      break;
    }
    case 'hatClosed':
    case 'hatOpen': {
      out = new Float32Array(len(p.decay * 2.2));
      const hp = new Biquad('hp', p.hp, 0.8, sr);
      const ratios = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523];
      const phs = ratios.map(() => 0);
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        let sq = 0;
        for (let k = 0; k < ratios.length; k++) {
          phs[k] += (330 * ratios[k]) / sr;
          sq += (phs[k] % 1) < 0.5 ? 1 : -1;
        }
        const src = noise() * (1 - p.metal) + (sq / ratios.length) * p.metal;
        out[i] = hp.run(src) * Math.exp(-t / (p.decay * 0.5));
      }
      break;
    }
    case 'rim': {
      out = new Float32Array(len(p.decay * 3));
      const bp = new Biquad('bp', p.f, 3, sr);
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        ph += (TAU * p.body) / sr;
        out[i] = (bp.run(noise()) * 2 + Math.sin(ph) * 0.6) * Math.exp(-t / (p.decay * 0.5));
      }
      break;
    }
    case 'tom': {
      out = new Float32Array(len(p.decay * 1.8));
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const f = p.f0 * (p.drop + (1 - p.drop) * Math.exp(-t / 0.06));
        ph += (TAU * f) / sr;
        out[i] = Math.sin(ph) * Math.exp(-t / (p.decay * 0.5)) + (t < 0.003 ? noise() * 0.3 : 0);
      }
      break;
    }
    case 'cowbell': {
      out = new Float32Array(len(p.decay * 2));
      const bp = new Biquad('bp', p.f1 * 1.3, 1.2, sr);
      let a = 0, b = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        a += p.f1 / sr; b += (p.f1 * p.ratio) / sr;
        const sq = ((a % 1) < 0.5 ? 1 : -1) + ((b % 1) < 0.5 ? 1 : -1);
        const env = t < 0.02 ? Math.exp(-t / 0.008) * 0.6 + 0.4 : 0.4 * Math.exp(-(t - 0.02) / (p.decay * 0.4));
        out[i] = bp.run(sq) * env;
      }
      break;
    }
    case 'shaker': {
      out = new Float32Array(len(p.attack + p.decay * 2));
      const bp = new Biquad('bp', p.bp, 1, sr);
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const env = t < p.attack ? t / p.attack : Math.exp(-(t - p.attack) / (p.decay * 0.4));
        out[i] = bp.run(noise()) * env;
      }
      break;
    }
    case 'laser': {
      out = new Float32Array(len(p.dur));
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const k = t / p.dur;
        const f = p.f0 * Math.pow(p.f1 / p.f0, k) * (1 + 0.08 * Math.sin(TAU * p.wobble * t));
        ph += f / sr;
        const saw = 2 * (ph % 1) - 1;
        out[i] = (Math.sin(TAU * ph) * 0.7 + saw * 0.3) * (1 - k) * Math.min(1, t / 0.002);
      }
      break;
    }
    case 'vinyl': {
      out = new Float32Array(len(p.dur));
      const bp = new Biquad('bp', p.bp, 0.9, sr);
      const pops = Array.from({ length: Math.round(p.crackles) }, () => Math.floor(noiseRng.next() * out.length * 0.8));
      const popSet = new Set(pops);
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const hiss = bp.run(noise()) * 0.35 * Math.exp(-t / (p.dur * 0.6));
        const pop = popSet.has(i) ? noise() * 1.6 : 0;
        ph += (TAU * p.thump * (1 + Math.exp(-t / 0.02))) / sr;
        const thump = Math.sin(ph) * Math.exp(-t / 0.05) * 0.9;
        out[i] = hiss + pop + thump;
      }
      break;
    }
    case 'ping': {
      out = new Float32Array(len(p.decay * 2.2));
      const partials = [1, 2.76 * p.inharm, 5.4, 8.93 * p.inharm];
      const amps = [1, 0.6, 0.35, 0.2];
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        let s = 0;
        for (let k = 0; k < partials.length; k++) {
          s += Math.sin(TAU * p.f * partials[k] * t) * amps[k] * Math.exp(-t / (p.decay * (0.5 / (k + 1))));
        }
        out[i] = s * Math.min(1, t / 0.001);
      }
      break;
    }
    case 'formant': {
      out = new Float32Array(len(p.dur));
      const f1 = new Biquad('bp', p.f1, 6, sr);
      const f2 = new Biquad('bp', p.f2, 8, sr);
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const k = t / p.dur;
        ph += (p.pitch * Math.pow(p.glide, k)) / sr;
        const pulse = (ph % 1) < 0.12 ? 1 : -0.14;
        const env = Math.sin(Math.PI * Math.min(1, k * 1.15)) ** 0.7;
        out[i] = (f1.run(pulse) + f2.run(pulse) * 0.7) * env;
      }
      break;
    }
    case 'bubble': {
      out = new Float32Array(len(p.dur * 1.4));
      let ph = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / sr;
        const f = p.f0 * Math.pow(p.rise, Math.min(1, t / p.dur));
        ph += (TAU * f) / sr;
        out[i] = Math.sin(ph) * Math.exp(-t / (p.dur * 0.5)) * Math.min(1, t / 0.003);
      }
      break;
    }
  }
  return normalize(out!);
}

/**
 * Bands where each sound has real energy, so a target EQ move there is clearly audible.
 * Measured: a +9 dB boost in the band must change the sample's RMS level by at least 1.5 dB
 * (OfflineAudioContext render through the same BiquadFilter settings the game uses; see PLAN.md).
 */
export const AUDIBLE_BANDS: Record<SampleKind, ('low' | 'mid' | 'high')[]> = {
  kick: ['low'], snare: ['low', 'high'], clap: ['mid', 'high'], hatClosed: ['high'], hatOpen: ['high'],
  rim: ['mid'], tom: ['low'], cowbell: ['mid'], shaker: ['high'],
  laser: ['mid'], vinyl: ['low'], ping: ['mid'], formant: ['mid'], bubble: ['mid'],
};
