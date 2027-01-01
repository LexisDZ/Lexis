/** Writes what can be heard, in seconds of the film, for the score. usage: node cues.mjs <cues.json> */
import { writeFileSync } from 'node:fs';
import { BEAT, LENGTH, TIMELINE } from './timeline.js';
const scenes = TIMELINE.map(({ name, from, to, bars }) => ({ name, from, to, bars })), cues = TIMELINE.flatMap(({ name, from, cues: list }) => list.map(([beat, kind, pan, strong]) => ({ t: +(from + beat * BEAT).toFixed(4), beat, scene: name, kind, pan, strong }))).sort((a, b) => a.t - b.t);
writeFileSync(process.argv[2], JSON.stringify({ length: LENGTH, scenes, cues }, null, 1)); console.log(LENGTH, 'seconds,', cues.length, 'cues');
