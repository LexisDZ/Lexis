import { el, preload, pulse, put, random, show, go } from './kit.js';
import { createLight } from './light.js';
import { SCENES, PICTURES } from './scenes.js';
import { BEAT, FPS, TIMELINE, through } from './timeline.js';

const query = new URLSearchParams(location.search), draft = query.has('draft'), only = query.get('only')?.split(',');
const stage = document.querySelector('#scenes'), grain = document.querySelector('#grain'), veil = document.querySelector('#veil'), light = createLight(document.querySelector('#light'));
await Promise.all(['500 40px "Noto Sans SC"', '600 40px "Noto Sans SC"', '700 40px "Noto Sans SC"', '800 40px "Noto Sans SC"', '500 40px "Noto Serif SC"', '600 40px "Noto Serif SC"', '700 40px "Noto Serif SC"'].map((font) => document.fonts.load(font, '记evaluate')));
await preload(PICTURES);
{ // film grain: one tile, moved every frame
  const tile = document.createElement('canvas'), next = random(5); tile.width = tile.height = 512; const c = tile.getContext('2d'), image = c.createImageData(512, 512);
  for (let i = 0; i < image.data.length; i += 4) { const v = 128 + (next() + next() + next() - 1.5) * 92; image.data[i] = image.data[i + 1] = image.data[i + 2] = v; image.data[i + 3] = 255; }
  c.putImageData(image, 0, 0); grain.style.backgroundImage = `url(${tile.toDataURL()})`;
}
const scenes = [];
for (const line of TIMELINE) {
  if (only && !only.includes(line.name)) continue;
  const root = el(stage, 'scene ' + line.name); root.style.visibility = 'visible';
  scenes.push({ ...line, root, old: line.warp && through(line.warp), update: await SCENES[line.name](root, { light, draft }) });
}
window.seek = async (frame) => {
  const t = frame / FPS; light.clear(); let paper = 0;
  // Scenes of the first version are asked for one of their old seconds, new ones for their own; both also get the beat.
  for (const scene of scenes) { const on = t >= scene.from - (scene.lead ?? 0) - 1e-6 && t < scene.to - 1e-6; scene.root.style.display = on ? 'block' : 'none'; if (!on) continue; const own = t - scene.from, beat = own / BEAT; scene.update(scene.old ? scene.old(beat) : own, beat); if (scene.flash) light.add(960, 540, 1900, .16, .42, 1, scene.flash * pulse(own, 0, .04, .7)); if (scene.paper) paper = go(own, 0, .05); }
  light.draw(frame);
  const n = random(frame * 7 + 1); put(grain, { transform: `translate(${Math.round(n() * 250)}px,${Math.round(n() * 250)}px)` });
  grain.style.opacity = .13 - paper * .05; show(veil, 1 - paper * .85);
};
/** A graphics card that runs out of memory takes a canvas away without a word: such a picture must not be kept. */
window.healthy = () => window.contexts.every((gl) => !gl.isContextLost());
window.loaded = true;
