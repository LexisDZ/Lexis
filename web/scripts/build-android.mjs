import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const project = join(root, 'android/offline');
// `--release` makes the package that is published, signed with the key LEXIS_SIGNING names (see android/README.md); otherwise a debug build, which the device tests need.
const release = process.argv.includes('--release'), kind = release ? 'release' : 'debug';
if (release && !existsSync(process.env.LEXIS_SIGNING ?? '')) throw new Error('打正式版需要签名密钥：把 LEXIS_SIGNING 设成密钥说明文件的路径，见 android/README.md。');
const versionName = /versionName '([^']+)'/.exec(readFileSync(join(project, 'app/build.gradle'), 'utf8'))[1];
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(root, '.android-sdk');
const localJdkRoot = join(root, '.build-tools/jdk');
const localJdk = existsSync(localJdkRoot) ? readdirSync(localJdkRoot).map((name) => join(localJdkRoot, name)).find((path) => existsSync(join(path, 'bin/java.exe'))) : undefined;
const javaHome = process.env.JAVA_HOME || localJdk;
if (!javaHome) throw new Error('需要 JDK 21，请设置 JAVA_HOME。');
if (!existsSync(join(sdk, 'platforms/android-36/android.jar'))) throw new Error('需要 Android SDK platform 36。');
const java = join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
const version = execFileSync(java, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
// javac emits its version on stdout and confirms the compiler, not just a JRE.
const javacVersion = execFileSync(join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), ['-version'], { encoding: 'utf8' });
if (!/javac (2[1-9]|[3-9][0-9])\./.test(javacVersion)) throw new Error('Capacitor 8 需要 JDK 21+。' + version);
const build = join(root, 'web/build');
if (!existsSync(join(build, 'index.html'))) throw new Error('先运行 npm run build。');
const assets = join(project, 'app/src/main/assets');
mkdirSync(assets, { recursive: true });
// `next dev` and the build cache write into the same distDir as the export; neither belongs in the app.
// Start from an empty folder so chunks from earlier builds are not shipped either.
const skipped = new Set(['dev', 'cache']);
rmSync(join(assets, 'public'), { recursive: true, force: true });
cpSync(build, join(assets, 'public'), { recursive: true, filter: (source) => !skipped.has(relative(build, source).split(sep)[0]) && !/\.(cfg|tmp|part)$/.test(source) });
writeFileSync(join(assets, 'capacitor.config.json'), JSON.stringify({ appId: 'com.lexis.ai', appName: 'Lexis', webDir: 'build', loggingBehavior: 'none', server: { androidScheme: 'https' } }));
writeFileSync(join(assets, 'capacitor.plugins.json'), '[]');
const escapedSdk = sdk.replaceAll('\\', '/').replace(/[^\x00-\x7f]/g, (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
writeFileSync(join(project, 'local.properties'), 'sdk.dir=' + escapedSdk + '\n', 'ascii');
const env = { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk };
const wrapper = join(project, 'gradle/wrapper/gradle-wrapper.jar');
execFileSync(java, ['-classpath', wrapper, 'org.gradle.wrapper.GradleWrapperMain', release ? 'assembleRelease' : 'assembleDebug', '--no-daemon', '--console=plain'], { cwd: project, env, stdio: 'inherit' });
const apk = join(project, `app/build/outputs/apk/${kind}/app-${kind}.apk`);
const archiveFiles = new Set(execFileSync(join(javaHome, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar'), ['tf', apk], { encoding: 'utf8' }).split(/\r?\n/));
const references = [...readFileSync(join(build, 'index.html'), 'utf8').matchAll(/(?:src|href)="(\/_next\/[^"?#]+)(?:[^" ]*)"/g)].map((match) => match[1]);
if (!references.length || references.some((path) => !archiveFiles.has('assets/public' + path))) {
  throw new Error('APK 缺少首页引用的 Next 脚本或样式，请检查 Android assets 规则。');
}
const output = join(root, 'dist');
mkdirSync(output, { recursive: true });
const name = `Lexis-${versionName}${release ? '' : '-debug'}.apk`;
cpSync(apk, join(output, name));
const hash = createHash('sha256').update(readFileSync(apk)).digest('hex');
writeFileSync(join(output, name + '.sha256'), hash + '  ' + name + '\n');
console.log('APK: ' + join(output, name));
console.log('SHA256: ' + hash);
