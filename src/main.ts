import '@fontsource/lilita-one/400.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/700.css';
import './ui/style.css';
import { resolveDateKey } from './puzzle/date';
import { generatePuzzle } from './puzzle/generator';
import { App } from './ui/app';

const { key, overridden } = resolveDateKey(location.search, new Date(), location.hash);
const puzzle = generatePuzzle(key);
const app = new App(document.getElementById('app')!, puzzle, overridden);

// handy for debugging / scripted playthroughs (dev only)
if (import.meta.env.DEV) (window as unknown as { __layers: unknown }).__layers = { puzzle, app };
