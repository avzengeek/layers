# LAYERS: build plan

A daily beat-recreation game. Vite + TypeScript, no backend, Web Audio used directly.

## Architecture

```
src/
  config.ts            all tunable weights/constants (scoring weights, EQ range, scheduler timing)
  puzzle/
    prng.ts            string hash (cyrb53-style) + mulberry32 PRNG, helpers (pick, range, chance, shuffle)
    date.ts            local YYYY-MM-DD, puzzle number, yesterday, ?date= override
    grids.ts           grid kinds: 16ths x 1 bar, 8th triplets x 1 bar (12), 8ths x 2 bars (16)
    genres.ts          genre templates (base patterns per role, BPM range, grid, sample choices)
    generator.ts       date -> Puzzle (genre, bpm, grid, 5 layers with pattern + EQ + synth params)
  audio/
    synth.ts           pure functions rendering Float32Array one-shots from seeded params (offline, deterministic)
    samples.ts         builds AudioBuffers for a puzzle: cached Freesound files if a manifest exists, else synth
    eq.ts              3-band BiquadFilter chain (lowshelf 200 / peaking 1k / highshelf 5k)
    engine.ts          AudioContext, lookahead scheduler, TARGET and MY MIX buses, playhead clock
  game/
    scoring.ts         F1 rhythm, EQ accuracy, layer + final score
    state.ts           pure round state machine (toggle, setEq, lockIn) -> new state
    storage.ts         localStorage: today's run, stats (streak, history)
    share.ts           spoiler-free emoji share string
  ui/
    poly.ts            seeded irregular polygons (SVG), stable per element id
    app.ts             screens (start, play, results), rendering, input, keyboard
    style.css
  main.ts
scripts/fetch-freesound.mjs   optional: download and cache CC0 samples per date
```

Rendering is plain TS with string templates. Each state change re-renders the screen. The playhead is updated
per animation frame by toggling classes, with no re-render. One-off animations (cell pop, hit pulse, card thunk)
are driven by short-lived flags so they don't replay on every render.

### Audio engine
- One `AudioContext`, unlocked on the "tap to start" gesture.
- **Lookahead scheduler**: a `setTimeout` loop (25 ms) only *wakes* the scheduler. Every note is scheduled with
  `source.start(when)` against `ctx.currentTime`, 120 ms ahead. No audio timing goes through timers.
- Two buses, **TARGET** and **MY MIX**, each with its own per-layer EQ chain. Every step schedules both buses'
  hits; switching modes is a 15 ms gain crossfade between buses. That keeps them sample-accurately in sync, so
  the playback position never jumps.
- MY MIX reads the player's live pattern and EQ at schedule time, so edits are heard on the next pass.
- The playhead is derived from a queue of `(step, time)` pairs that the scheduler pushes, read in `rAF`.

## Content sourcing decision

**Samples: built-in synth library is the default. Freesound is an optional, pre-cached extra.**
- Freesound APIv2 needs an API key (token auth: `Authorization: Token <key>` or `?token=`). Search and preview
  downloads work with a token; original-file downloads need OAuth2. Search supports a license filter
  (`license:"Creative Commons 0"`), and results include `previews["preview-hq-mp3"]`. It is rate-limited
  (I remember roughly 60 req/min and 2000 req/day for standard keys).
  *I could not re-verify these details here: freesound.org is blocked by this sandbox's network policy.*
- This game has no backend, so a key in client code (e.g. a `VITE_` var) would be shipped to every browser.
  So the key is used only by a **Node script** (`npm run fetch-samples`) that reads `FREESOUND_API_KEY`
  from the environment, searches CC0 one-shots per role, picks deterministically from the date, and downloads
  the HQ previews to `public/samples/<date>/` with a `manifest.json` (ids, names, authors, license, URL).
- At load the game requests `samples/<date>/manifest.json` (a same-origin static file, never the API). If it's
  missing or fails to decode, it falls back to the synth library. Credits from the manifest appear on the
  results screen.

**Patterns: procedural generator.** No live pattern API exists. The best open dataset is Magenta's Groove MIDI
Dataset (CC BY 4.0). It's humanized MIDI performances, not step patterns, and would need quantization, kit
mapping and ~MBs of bundling. Instead, a generator with hand-written genre templates plus seeded musical
variation gives cleaner, learnable patterns and needs no attribution beyond our own code.

**Fallback library (always works offline):** kick, snare, closed/open hat, clap, rim, tom, cowbell, plus FX:
laser zap, vinyl crackle hit, metallic ping, formant "vocal" blip, bubble drop. All are rendered in JS from
seeded parameters (pitch, decay, tone, noise color), so each day's kit varies slightly but deterministically.
Fonts are bundled via `@fontsource` (OFL), so typography also works offline.

## Puzzle generation
- `seed = hash("LAYERS:" + YYYY-MM-DD)` from the local date, fed to mulberry32.
- Difficulty tier by weekday (Mon easy … Sun hard) changes the odds of the harder grids (triplets, 2-bar 8ths)
  and how much the generator mutates the templates.
- Genre is picked from the templates that fit the grid (boom bap, house, trap, breakbeat, afrobeat, dembow,
  reggaeton, UK garage, shuffle, 6/8 afro, etc.). BPM is drawn from the genre's range, clamped to 85–140.
- Layer order: **kick, snare/clap, hats, perc, FX**. Variation grows with the layer index: kicks keep their
  downbeat anchor and may gain one pickup; snares keep the backbeat and may gain a ghost; hats get dropouts
  and extra 16ths; perc gets template-plus-syncopation; FX get 2–4 sparse hits on weak positions, avoiding
  the kick.
- Constraints: every layer has 2 to steps−2 hits, and no two layers have identical patterns.
- EQ: each layer changes 1–2 bands (2 bands with p=0.35) by ±6, ±9 or ±12 dB. Other bands stay at 0.
  Moves only go on bands where the sample has energy (`AUDIBLE_BANDS`). I first guessed this table, then
  measured it by rendering every sample through each band at +9 dB with OfflineAudioContext. Several
  guesses were inaudible (e.g. a kick's 1 kHz band changes its level by 0.1 dB), so the table now keeps
  only bands where the change is ≥1.5 dB.

## Scoring math (weights in `src/config.ts`)
- Per layer, with target T and player P (sets of on-steps):
  `hits = |T ∩ P|`, `misses = |T \ P|`, `fp = |P \ T|`.
  `rhythm = F1 = 2·hits / (2·hits + misses + fp)`. That's 1 if perfect and 0 if nothing correct. Turning every
  step on gives precision = |T|/steps, so it scores poorly.
- `eq = 1 − Σ|ΔdB| / (3 bands × 24 dB)`.
- `layer = 0.8·rhythm + 0.2·eq`. `final = round(1000 · mean(layer_1..5))`.
- Note: a fully flat EQ against a typical target (one 9 dB move) still gets eq ≈ 0.875. This is how the brief's
  formula behaves; it keeps EQ a secondary skill.

## State machine
`{ date, round: 0..4, layers: [{pattern, eq}], results: [LayerResult], phase: 'playing'|'done' }`
- `toggle(step)`, `setEq(band, value)`: only affect the layer at `round`. Ignored when done.
- `lockIn()`: score layer `round` and append the result. Then `round++`, or `phase='done'` after the 5th.
- Persisted after every action. Reloading restores the exact round and any edits in progress.

## UI
Black background with neon colors per layer (lime, hot pink, cyan, orange, violet). Uses Lilita One (chunky
display) and Space Grotesk (UI). Every shape is an SVG polygon with seeded vertex jitter, so it's stable
across renders. Feedback states:
- **hit**: filled bright layer color, ✓ glyph, pulse on lock.
- **false positive**: magenta-red, diagonal hatching, ✕ glyph.
- **miss**: hollow, dashed outline ghost, ○ glyph.

Mouse/touch clicks drop focus from the control, so Space/Enter always mean toggle/lock-in afterwards.
Keyboard: ←/→ move, ↑/↓ move between the step row and EQ bands (←/→ then adjust the band), Space toggles,
Enter locks in, T switches TARGET/MY MIX, P plays/pauses.

## Tests (Vitest)
PRNG determinism and same-date → same puzzle / different date → different puzzle; scoring math edge cases;
state machine transitions, locking, and immutability of earlier layers.
