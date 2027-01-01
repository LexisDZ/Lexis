/**
 * Puts what the voice worker needs beside the model in web/public/voice: the worker itself as plain JavaScript and the
 * WebAssembly runtime from node_modules. Runs before `next dev` and `next build`; its output is not committed.
 */
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = join(web, 'public/voice'), runtime = join(web, 'node_modules/onnxruntime-web/dist');
const MODEL = 'f68ed87562d040693dd0dd34e99c11b35ca24294e2149b840503bd1f25a2199f';
if (createHash('sha256').update(readFileSync(join(out, 'paradee_int8.onnx'))).digest('hex') !== MODEL) throw new Error('web/public/voice/paradee_int8.onnx 不是文档里记录的那个模型文件。');
// The dictionaries are searched by position; a line ending changed by git or an editor would end up in the sounds.
for (const name of ['gb', 'us', 'gb-letters', 'us-letters']) if (readFileSync(join(out, name + '.txt')).includes(13)) throw new Error('web/public/voice/' + name + '.txt 的换行被改成了 CRLF，请用 git checkout 恢复（.gitattributes 已设为不转换）。');
for (const name of ['worker', 'pronounce', 'spelling', 'ipa']) {
  const { outputText } = ts.transpileModule(readFileSync(join(web, 'src/voice', name + '.ts'), 'utf8'), { compilerOptions: { module: 'esnext', target: 'es2022' } });
  writeFileSync(join(out, name + '.js'), outputText.replace(/from '(\.\/[a-z]+)'/g, "from '$1.js'"));
}
// Plain .js names: some servers send .mjs with a type that browsers refuse to run.
for (const [from, to] of [['ort.wasm.min.mjs', 'ort.js'], ['ort-wasm-simd-threaded.mjs', 'ort-wasm.js'], ['ort-wasm-simd-threaded.wasm', 'ort-wasm.wasm']]) cpSync(join(runtime, from), join(out, to));
console.log('Voice files ready in web/public/voice');
