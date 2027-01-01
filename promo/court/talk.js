/** Who says what, when, how long, and how loud from picture to picture. The times come from script.json; how long the chosen voices really are, and their loudness, from said.json (music/score3.py --timing). */
import script from './script.json' with { type: 'json' };
export const FPS = 60, BEATS = script.beats, IDS = ['deepseek', 'claude', 'gpt', 'qwen', 'kimi', 'glm', 'gemini', 'grok'];
export const LINES = script.lines.map((line) => ({ ...line, id: line.key === 'word' ? 'word-' + line.who : line.key }));
const of = new Map(LINES.map((line) => [line.id, line]));
let said = {};
export function setSaid(value) { said = value; }
export const lineOf = (id) => of.get(id);
/** The beat on which somebody speaks again: what is written on the screen has gone by then. */
export const nextAfter = (id) => LINES[LINES.indexOf(of.get(id)) + 1]?.at ?? BEATS;
const file = (line) => (line.who === 'all' ? 'gemini' : line.who) + '-' + line.key;
/** In beats. */
export const lasts = (id) => { const line = of.get(id); return (said[file(line)]?.seconds ?? (line.room ?? .9) * .85) * 2; };
/** 0 to 1: how loud she is at this beat. */
export function voiceAt(id, b) { const line = of.get(id), own = b - line.at, env = said[file(line)]?.loud; if (own < 0 || own > lasts(id)) return 0; if (!env) return .5 + .5 * Math.sin(own * 9); return env[Math.min(env.length - 1, Math.floor(own * FPS / 2))]; }
/** Whichever of her lines is being said. */
export const speaking = (who, b) => LINES.reduce((most, line) => line.who === who || line.who === 'all' ? Math.max(most, voiceAt(line.id, b)) : most, 0);
