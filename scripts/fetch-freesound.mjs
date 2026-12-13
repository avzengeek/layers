#!/usr/bin/env node
/**
 * Optional: pre-download CC0 one-shots from Freesound (APIv2) for given dates, so the game can
 * use them without ever calling the API from the browser (and without shipping your key).
 *
 *   FREESOUND_API_KEY=xxxx npm run fetch-samples -- --date 2026-12-13 --days 7
 *
 * Writes public/samples/<date>/<role>.mp3 + manifest.json (with attribution). Dates that
 * already have a manifest are skipped (cache). The game falls back to its synth library
 * for any date/role that has no cached file.
 */
import { mkdir, writeFile, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.FREESOUND_API_BASE ?? 'https://freesound.org/apiv2';
const KEY = process.env.FREESOUND_API_KEY;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'samples');
const DELAY_MS = 1100; // stay well under Freesound's per-minute throttle

const ROLES = {
  kick: 'kick drum one shot',
  snare: 'snare drum one shot',
  hat: 'closed hihat',
  perc: 'percussion hit rim',
  fx: 'zap glitch one shot',
};
const FILTER = 'license:"Creative Commons 0" duration:[0.05 TO 1.5]';

function hash(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n, 12);
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

async function api(path, params) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Token ${KEY}` } });
  if (res.status === 429) throw new Error('Rate limited by Freesound (429). Try again later or fetch fewer days.');
  if (!res.ok) throw new Error(`Freesound ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

async function exists(p) { try { await access(p); return true; } catch { return false; } }

async function fetchDay(date) {
  const dir = join(ROOT, date);
  if (await exists(join(dir, 'manifest.json'))) { console.log(`${date}: cached, skipping`); return; }
  const manifest = { date, source: 'freesound', samples: {} };
  for (const [role, query] of Object.entries(ROLES)) {
    const data = await api('/search/text/', {
      query, filter: FILTER, sort: 'rating_desc', page_size: '40',
      fields: 'id,name,username,license,url,previews,duration',
    });
    await sleep(DELAY_MS);
    // double-check the license client-side: only CC0 goes in
    const pool = (data.results ?? []).filter((r) => /publicdomain\/zero/.test(r.license) && r.previews?.['preview-hq-mp3']);
    if (!pool.length) { console.warn(`${date}/${role}: no CC0 results, game will use synth`); continue; }
    const pick = pool[hash(`${date}:${role}`) % pool.length];
    const audio = await fetch(pick.previews['preview-hq-mp3'], { headers: { Authorization: `Token ${KEY}` } });
    if (!audio.ok) { console.warn(`${date}/${role}: preview download failed (${audio.status})`); continue; }
    await mkdir(dir, { recursive: true });
    const file = `${role}.mp3`;
    await writeFile(join(dir, file), Buffer.from(await audio.arrayBuffer()));
    await sleep(DELAY_MS);
    manifest.samples[role] = { file, id: pick.id, name: pick.name, username: pick.username, license: pick.license, url: pick.url };
    console.log(`${date}/${role}: "${pick.name}" by ${pick.username}`);
  }
  if (Object.keys(manifest.samples).length) {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  }
}

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
if (!KEY) {
  console.error('Set FREESOUND_API_KEY (get one at https://freesound.org/apiv2/apply). The game works without it.');
  process.exit(1);
}
const start = opt('date', today());
const days = Number(opt('days', '1'));
for (let i = 0; i < days; i++) await fetchDay(addDays(start, i));
