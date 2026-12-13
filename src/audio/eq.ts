import { CONFIG } from '../config';
import type { EqSetting } from '../puzzle/types';

/** lowshelf ~200 Hz → peaking ~1 kHz → highshelf ~5 kHz */
export class EqChain {
  readonly input: GainNode;
  readonly low: BiquadFilterNode;
  readonly mid: BiquadFilterNode;
  readonly high: BiquadFilterNode;

  constructor(private ctx: BaseAudioContext, destination: AudioNode, level: number) {
    this.input = ctx.createGain();
    this.input.gain.value = level;
    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowshelf';
    this.low.frequency.value = CONFIG.eq.lowShelfHz;
    this.mid = ctx.createBiquadFilter();
    this.mid.type = 'peaking';
    this.mid.frequency.value = CONFIG.eq.peakHz;
    this.mid.Q.value = CONFIG.eq.peakQ;
    this.high = ctx.createBiquadFilter();
    this.high.type = 'highshelf';
    this.high.frequency.value = CONFIG.eq.highShelfHz;
    this.input.connect(this.low).connect(this.mid).connect(this.high).connect(destination);
  }

  disconnect() {
    this.input.disconnect();
    this.high.disconnect();
  }

  set(eq: EqSetting, smooth = true) {
    const t = this.ctx.currentTime;
    for (const [node, v] of [[this.low, eq.low], [this.mid, eq.mid], [this.high, eq.high]] as const) {
      if (smooth) node.gain.setTargetAtTime(v, t, 0.02);
      else node.gain.value = v;
    }
  }
}
