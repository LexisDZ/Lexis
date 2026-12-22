import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Device tests drive whatever is installed. An older APK would pass them and prove nothing about this build. */
export function requireCurrentApk(root, adb) {
  // The latest build: earlier versions may still lie beside it.
  const file = readdirSync(join(root, 'dist')).filter((name) => name.endsWith('.apk.sha256')).sort((a, b) => statSync(join(root, 'dist', b)).mtimeMs - statSync(join(root, 'dist', a)).mtimeMs)[0];
  if (!file) throw new Error('Run npm run build:android first.');
  const [built, name] = readFileSync(join(root, 'dist', file), 'utf8').trim().split(/\s+/);
  const path = adb('shell', 'pm', 'path', 'com.lexis.ai').trim().replace(/^package:/, '').split(/\s/)[0];
  if (adb('shell', 'sha256sum', path).split(/\s/)[0] !== built) throw new Error(`The emulator runs another build. Install this one first: adb install -r dist/${name}`);
}
