import { renderSample } from './synth';
import type { Puzzle, Role } from '../puzzle/types';

export interface SampleCredit { role: Role; name: string; username: string; license: string; url: string }

interface Manifest {
  date: string;
  samples: Partial<Record<Role, { file: string } & Omit<SampleCredit, 'role'>>>;
}

export interface LoadedSamples {
  buffers: AudioBuffer[];
  source: ('synth' | 'freesound')[];
  /** display name per layer: the Freesound title when a cached file is used, else null */
  names: (string | null)[];
  credits: SampleCredit[];
}

const MAX_SEC = 1.5;

function toBuffer(ctx: BaseAudioContext, data: Float32Array): AudioBuffer {
  const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
  buf.getChannelData(0).set(data);
  return buf;
}

/** Peak-normalize, mono-ize and trim a decoded file so it behaves like the synth one-shots. */
function conform(ctx: BaseAudioContext, decoded: AudioBuffer): AudioBuffer {
  const len = Math.min(decoded.length, Math.floor(MAX_SEC * decoded.sampleRate));
  const mono = new Float32Array(len);
  for (let c = 0; c < decoded.numberOfChannels; c++) {
    const ch = decoded.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i] += ch[i] / decoded.numberOfChannels;
  }
  let peak = 0;
  for (const v of mono) peak = Math.max(peak, Math.abs(v));
  const fade = Math.min(len, Math.floor(0.03 * decoded.sampleRate));
  for (let i = 0; i < len; i++) {
    mono[i] *= peak > 0 ? 0.9 / peak : 1;
    if (i >= len - fade) mono[i] *= (len - i) / fade;
  }
  const out = ctx.createBuffer(1, len, decoded.sampleRate);
  out.getChannelData(0).set(mono);
  return out;
}

async function loadManifest(date: string): Promise<Manifest | null> {
  try {
    const res = await fetch(`samples/${date}/manifest.json`, { cache: 'force-cache' });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    const m = (await res.json()) as Manifest;
    return m && m.date === date && m.samples ? m : null;
  } catch {
    return null;
  }
}

/**
 * Cached Freesound files (pre-downloaded by scripts/fetch-freesound.mjs) when present,
 * otherwise the built-in synth. Any failure falls back to synth per layer, so this always works offline.
 */
export async function loadSamples(ctx: BaseAudioContext, puzzle: Puzzle): Promise<LoadedSamples> {
  const manifest = await loadManifest(puzzle.date);
  const result: LoadedSamples = { buffers: [], source: [], names: [], credits: [] };
  for (const layer of puzzle.layers) {
    const entry = manifest?.samples[layer.role];
    if (entry) {
      try {
        const res = await fetch(`samples/${puzzle.date}/${entry.file}`);
        if (!res.ok) throw new Error(String(res.status));
        const decoded = await ctx.decodeAudioData(await res.arrayBuffer());
        result.buffers.push(conform(ctx, decoded));
        result.source.push('freesound');
        { const n = entry.name.replace(/\.(wav|mp3|aiff?|flac|ogg)$/i, ''); result.names.push(n.length > 16 ? n.slice(0, 15) + '…' : n); }
        result.credits.push({ role: layer.role, name: entry.name, username: entry.username, license: entry.license, url: entry.url });
        continue;
      } catch {
        /* fall through to synth */
      }
    }
    result.buffers.push(toBuffer(ctx, renderSample(layer.sample, layer.params, ctx.sampleRate, layer.sampleSeed)));
    result.source.push('synth');
    result.names.push(null);
  }
  return result;
}
