import { createRng } from '../puzzle/prng';

const cache = new Map<string, string>();

/**
 * Seeded "hand-cut" polygon in a 0..100 box: jittered corners, the odd chamfered corner and
 * edge bumps. Same seed → same shape on every render.
 */
export function polyPoints(seed: string, jitter = 4, inset = 2): string {
  const key = `${seed}|${jitter}|${inset}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const rng = createRng(`poly:${seed}`);
  const j = jitter;
  const lo = inset, hi = 100 - inset;
  const r = (a: number, b: number) => +rng.range(a, b).toFixed(2);
  const pts: [number, number][] = [];
  const corners: [number, number, number, number][] = [
    [lo, lo, 1, 1], [hi, lo, -1, 1], [hi, hi, -1, -1], [lo, hi, 1, -1],
  ];
  corners.forEach(([x, y, dx, dy], i) => {
    if (rng.chance(0.22)) {
      // chamfer: cut the corner with two points
      const c = r(j * 1.2, j * 2.6);
      if (i % 2 === 0) pts.push([x, y + dy * c], [x + dx * c, y]);
      else pts.push([x + dx * c, y], [x, y + dy * c]);
    } else {
      pts.push([x + dx * r(0, j), y + dy * r(0, j)]);
    }
    // edge midpoint bump toward the next corner
    const [nx, ny] = corners[(i + 1) % 4];
    if (rng.chance(0.45)) {
      const t = r(0.3, 0.7);
      const mx = x + (nx - x) * t, my = y + (ny - y) * t;
      const horizontal = y === ny;
      const off = r(-j * 0.5, j * 0.5) + (horizontal ? (y === lo ? j * 0.4 : -j * 0.4) : (x === lo ? j * 0.4 : -j * 0.4));
      pts.push(horizontal ? [mx, my + off] : [mx + off, my]);
    }
  });
  const out = pts.map(([x, y]) => `${Math.min(100, Math.max(0, x))},${Math.min(100, Math.max(0, y))}`).join(' ');
  cache.set(key, out);
  return out;
}

export function shape(seed: string, opts: { jitter?: number; inset?: number; cls?: string } = {}): string {
  return `<svg class="shape ${opts.cls ?? ''}" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polygon points="${polyPoints(seed, opts.jitter, opts.inset)}"/></svg>`;
}

/** Shared SVG defs (hatching for false positives). Insert once. */
export const SVG_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<pattern id="hatch" patternUnits="userSpaceOnUse" width="14" height="14" patternTransform="rotate(45)">
<rect width="14" height="14" fill="#ff1f4b"/><rect width="5" height="14" fill="#6b0016"/></pattern></defs></svg>`;
