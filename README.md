# LAYERS

A daily beat-recreation game. Everyone gets the same short loop each day. Over 5 rounds you rebuild it on
a step sequencer, one instrument at a time (kick → snare → hats → perc → FX), matching both the rhythm and
each layer's 3-band EQ.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # Vitest unit tests
npm run build      # type-check + production build into dist/
```

No backend and no network needed. Samples are synthesized in the browser and fonts are bundled, so the
game works fully offline once installed.

Play another day's puzzle with `?date=YYYY-MM-DD` (e.g. `http://localhost:5173/?date=2026-12-25`).
That's useful for testing or replaying. Archive days are labelled as such.

## How to play
1. **Listen** to the TARGET loop. Round N plays layers 1…N.
2. **Program** the new layer: tap steps on/off and nudge LOW / MID / HIGH (−12…+12 dB in 3 dB steps).
3. Flip between **🎯 TARGET** and **🎧 MY MIX** (or press **T**) while the loop keeps running, in sync.
4. **LOCK IN**. The layer is scored and frozen with feedback:
   - **✓ hit**: solid layer color, pulses
   - **✕ extra**: red with diagonal hatching
   - **○ missed**: hollow dashed outline
5. After round 5 you get your score out of 1000, a per-layer breakdown, the full answer, and a spoiler-free
   share grid.

Keyboard: ←/→ move · ↑/↓ switch between the step row and the EQ bands (then ←/→ adjust) · Space toggle ·
Enter lock in · T target/mix · P play/pause. Tapping a revealed sample card auditions it dry.

Progress, streaks and score history are saved in `localStorage`, so a reload resumes mid-round.

## How puzzles are generated
Everything comes from `src/puzzle/generator.ts`, seeded with `hash("LAYERS:" + local YYYY-MM-DD)`
(mulberry32 PRNG), so the same date always gives the same puzzle:

- **Difficulty** rises across the week (Monday easiest, Sunday hardest). Harder days are more likely to use
  8th-note triplets (12 steps) or 2 bars of 8ths (16 steps) instead of 1 bar of 16ths, and get more
  variation.
- **Genre** templates (`src/puzzle/genres.ts`): boom bap, house, trap, breakbeat, afrobeats, dembow,
  reggaeton, UK garage, funk, shuffle, 12/8 afro, triplet trap, swung half-time, rock, one drop, two-bar
  boom bap and cumbia. Each has its own BPM range (all within 85–140).
- **Musical rules:** kicks keep the downbeat and may gain a pickup, snares keep the backbeat and may gain a
  ghost note, hats get dropouts and extra subdivisions, perc gets shifted syncopations, and FX get 2–4
  sparse hits on weak positions away from the kick. Variation grows with the layer index. Each layer has
  2…steps−2 hits, and no two layers are identical.
- **Samples:** each layer's sound is rendered in JS (`src/audio/synth.ts`) from seeded parameters, so the
  kit changes slightly every day.
- **Target EQ:** 1–2 bands per layer move by ±6/±9/±12 dB, and only on bands where that sound has real
  energy (measured, see `AUDIBLE_BANDS`). Every EQ move can be heard.

## Scoring
Weights live in `src/config.ts`.
- Rhythm = F1 = `2·hits / (2·hits + misses + extras)`. Spamming every step scores badly.
- EQ = `1 − Σ|ΔdB| / 72`.
- Layer = 80% rhythm + 20% EQ. Final = mean of the 5 layers × 1000.

## Optional: real samples from Freesound
The game never calls Freesound from the browser: there's no backend, so a key there would be public.
Instead, a Node script pre-downloads CC0 one-shots for chosen dates into `public/samples/<date>/` with a
`manifest.json` holding the attribution. The game uses those files when they exist and falls back to the
synth per layer otherwise.

1. Get an API key: <https://freesound.org/apiv2/apply>
2. Run it, putting the key in your environment (never commit it; `.env*` is git-ignored):
   ```bash
   FREESOUND_API_KEY=your_key npm run fetch-samples -- --date 2026-12-13 --days 7
   ```
3. Commit or deploy `public/samples/`. Dates that already have a manifest are skipped (cached).

The script only accepts results whose license is CC0, and paces requests to about 1 per second. Credits
show on the results screen. Note: freesound.org was blocked from the environment this was built in, so the
script was tested end-to-end against a local mock of the APIv2 search/preview endpoints, not the live API.

## Code layout
```
src/puzzle/   seeded PRNG, dates, grids, genre templates, generator
src/audio/    synth sample library, EQ chain, sample loader, lookahead scheduler/engine
src/game/     scoring, round state machine, storage/streaks, share text
src/ui/       app screens + input, seeded polygon shapes, styles
scripts/      optional Freesound fetcher
tests/        Vitest: PRNG/puzzle determinism, scoring, state machine, streaks, share text
```
See `PLAN.md` for the design notes and `CREDITS.md` for licenses.
