import type { Puzzle } from '../puzzle/types';
import type { LayerResult } from './scoring';
import { finalScore } from './scoring';

const ROLE_EMOJI = { kick: '🥁', snare: '👏', hat: '🎩', perc: '🔔', fx: '✨' } as const;

/** 5 blocks per layer from the layer score; EQ shown as a tick/tilde/cross. No step positions are revealed. */
export function shareText(puzzle: Puzzle, results: LayerResult[], url = ''): string {
  const rows = results.map((r, i) => {
    const filled = Math.round(r.score * 5);
    const block = r.rhythm >= 0.999 ? '🟩' : r.rhythm >= 0.6 ? '🟨' : '🟥';
    const bar = block.repeat(filled) + '⬛'.repeat(5 - filled);
    const eq = r.eq >= 0.999 ? '🎚️✅' : r.eq >= 0.85 ? '🎚️〰️' : '🎚️❌';
    return `${ROLE_EMOJI[puzzle.layers[i].role]} ${bar} ${eq}`;
  });
  return [`LAYERS #${puzzle.number} · ${finalScore(results)}/1000`, ...rows, url].filter(Boolean).join('\n');
}
