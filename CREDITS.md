# Credits & licenses

## Code
All game code, genre templates, and synthesized sounds in this repository are original to this project.

## Fonts (bundled via @fontsource, SIL Open Font License 1.1)
- **Lilita One** by Juan Montoreano: https://fonts.google.com/specimen/Lilita+One
- **Space Grotesk** by Florian Karsten: https://fonts.google.com/specimen/Space+Grotesk

## Drum patterns
No third-party pattern dataset is bundled. Magenta's Groove MIDI Dataset (CC BY 4.0) was considered, but
it holds humanized MIDI performances, not step patterns. Patterns are generated procedurally from
hand-written genre templates (`src/puzzle/genres.ts`), which describe common, non-copyrightable rhythmic
conventions.

## Samples
- Default: synthesized at runtime in the browser (`src/audio/synth.ts`). No third-party audio.
- Optional: if `public/samples/<date>/` exists (created by `npm run fetch-samples`), those are CC0
  (Creative Commons Zero) sounds from https://freesound.org. Each file's title, author and URL are recorded
  in that folder's `manifest.json` and shown on the results screen. CC0 requires no attribution, but we
  credit the authors anyway.

## Inspiration
The loose, hand-cut, cartoonish party-game feel is inspired by tabletop party games such as
*Poetry for Neanderthals*. No artwork, characters, logos or branding from that game are used.
