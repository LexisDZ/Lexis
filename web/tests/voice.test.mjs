/** Text to the signs of the app's voice: dictionaries, words of parts, readings that depend on the sentence, numbers. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..'), data = (name) => readFileSync(join(web, 'public/voice', name), 'utf8');
const url = (code) => 'data:text/javascript,' + encodeURIComponent(code), code = (path) => ts.transpileModule(readFileSync(join(web, 'src', path), 'utf8'), { compilerOptions: { module: 'esnext', target: 'es2022' } }).outputText;
const spelling = url(code('voice/spelling.ts')), { find, fits, guess } = await import(spelling), { fromIpa } = await import(url(code('voice/ipa.ts'))), { pronouncer, numberWords } = await import(url(code('voice/pronounce.ts').replace("'./spelling'", JSON.stringify(spelling))));
const letters = { gb: data('gb-letters.txt'), us: data('us-letters.txt') }, words = { gb: data('gb.txt'), us: data('us.txt') };
const gb = pronouncer(words.gb, letters.gb, true), us = pronouncer(words.us, letters.us, false), sounds = (text, inside) => gb.say(text, inside)?.sounds;
const packs = JSON.parse(readFileSync(join(web, 'src/lib/word-packs.json'), 'utf8')).entries.split('\n').map((line) => line.split('\t')), articles = JSON.parse(readFileSync(join(web, 'src/lib/articles.json'), 'utf8')).articles.flatMap((article) => article.paragraphs);

test('every word, example and article that comes with the app is read without a guess, in signs the voice has', () => {
  const { vocab } = JSON.parse(data('voice.json'));
  assert.ok(packs.length > 4800);
  for (const accent of [gb, us]) {
    const texts = [...packs.map(([word, , example]) => [word, example]), ...packs.map(([, , example]) => [example]), ...articles.map((text) => [text])];
    for (const [text, inside] of texts) { const said = accent.say(text, inside); assert.ok(said, text); assert.deepEqual([...said.guessed], [], text); for (const sign of said.sounds) assert.ok(sign in vocab, sign + ' in ' + text); }
  }
});
test('the two accents differ where they should', () => {
  assert.equal(sounds('schedule'), 'ʃˈɛdjuːl.'); assert.equal(us.say('schedule').sounds, 'skˈɛʤˌul.');
  assert.equal(sounds('water'), 'wˈɔːtə.'); assert.equal(us.say('water').sounds, 'wˈɔTəɹ.');
});
test('a word with two readings follows its sentence', () => {
  const pairs = [['record', 'He broke the record.', 'ɹˈɛkɔːd.'], ['record', 'We record every call.', 'ɹɪkˈɔːd.'], ['use', 'It is of no use.', 'jˈuːs.'], ['use', 'Shops use bright lights.', 'jˈuːz.'], ['live', 'Most students live on campus.', 'lˈɪv.'], ['live', 'We saw live music.', 'lˈIv.'], ['close', 'Close the door softly.', 'klˈQz.'], ['close', 'It is close to work.', 'klˈQs.'], ['read', 'She read a few pages.', 'ɹˈɛd.'], ['read', 'Read the label before you wash it.', 'ɹˈiːd.'], ['house', "It was her grandmother's house by the sea.", 'hˈWs.'], ['wound', 'He wound the line around his hand.', 'wˈWnd.'], ['minute', 'Wait a minute.', 'mˈɪnɪt.']];
  for (const [word, inside, wanted] of pairs) assert.equal(sounds(word, inside), wanted, inside);
  assert.match(sounds('My uncle used to go hunting.'), /jˈuːst tə/); assert.match(sounds('Extra steel was used to cut it.'), /jˈuːzd/);
});
test('small words change with what follows', () => {
  assert.match(sounds('the apple and the pear'), /^ði ˈapᵊl and ðə pˈɛː/); assert.match(sounds('I want to ask.'), /tʊ ˈɑːsk/); assert.match(sounds('I want to go home.'), /tə ɡ/);
});
test('numbers, money, times, years and short forms are read as words', () => {
  assert.equal(numberWords(1205, true), 'one thousand two hundred and five'); assert.equal(numberWords(1205, false), 'one thousand two hundred five'); assert.equal(numberWords(2000003, true), 'two million and three');
  const same = (written, spoken) => assert.equal(sounds(written), sounds(spoken), written);
  same('In 1999, it was new.', 'In nineteen ninety nine, it was new.'); same('In 2005 it closed.', 'In two thousand and five it closed.'); same('In 1905 it opened.', 'In nineteen oh five it opened.');
  same('It costs £3.50.', 'It costs three pounds fifty.'); same('It costs $1.5 million.', 'It costs one point five million dollars.'); same('About 12% left.', 'About twelve per cent left.');
  same('At 8:30 we eat.', 'At eight thirty we eat.'); same('the 21st day', 'the twenty first day'); same('a 24-hour line', 'a twenty four hour line'); same('1,205 people', 'one thousand two hundred and five people'); same('5-10 minutes', 'five to ten minutes');
  same('Dr. Hall came.', 'Doctor Hall came.'); same('the U.S.A.', 'the USA'); assert.match(sounds('AI is new.'), /^ˌAˈI ɪz/); assert.match(sounds('Do NOT stop.'), /nˈɒt/);
});
test('a word that no dictionary has is built from its parts', () => {
  for (const word of ['roommate', 'booklist', 'chatbots', 'podcasters', 'unfollowable', 'headteacher', 'non-drinker', 'coeducation']) assert.deepEqual([...gb.say(word).guessed], [], word);
  assert.equal(sounds('roommate'), 'ɹˈuːmmˌAt.'); assert.match(sounds("The students' chatter stopped."), /^ðə stjˈuːdnts ʧˈatə/);
});
test('what is only worked out from the letters says so, and nonsense is left alone', () => {
  const said = gb.say('blorptastic'); assert.deepEqual([...said.guessed], ['blorptastic']); assert.equal((said.sounds.match(/ˈ/g) ?? []).length, 1);
  assert.deepEqual([...gb.say('We met Blorptastic today.').guessed], ['blorptastic']);
  for (const text of ['', '你好', '……', 'こんにちは hello']) assert.equal(gb.say(text), null, text);
  assert.equal(guess(letters.gb, 'ship'), 'ʃˈɪp');
});
test('what the learner’s model taught is used, also with an ending', () => {
  const taught = pronouncer(words.gb, letters.gb, true, new Map([['blorptastic', 'blɔːptˈastɪk']])); assert.equal(taught.say('blorptastic').sounds, 'blɔːptˈastɪk.'); assert.deepEqual([...taught.say("Two blorptastic's friends").guessed], []);
});
test('ordinary phonetic signs become the signs of the voice, and foreign or impossible ones are refused', () => {
  assert.equal(fromIpa('/ˈruːmmeɪt/', true), 'ɹˈuːmmAt'); assert.equal(fromIpa('ˌʌndəˈstænd', true), 'ˌʌndəstˈand'); assert.equal(fromIpa('ˈwɔːtər', false), 'wˈɔtəɹ'); assert.equal(fromIpa('ˈtʃeə(r)', true), 'ʧˈɛː'); assert.equal(fromIpa('ɡəʊ', true), 'ɡˈQ'); assert.equal(fromIpa('ˈfemərəl', true), 'fˈɛməɹᵊl');
  for (const wrong of ['', 'pst', 'ˈruː你', 'ˈa1b']) assert.equal(fromIpa(wrong, true), null, wrong);
  assert.ok(fits(letters.gb, 'roommate', 'ɹˈuːmmAt')); assert.ok(!fits(letters.gb, 'roommate', 'ˈɛlɪfənt')); assert.ok(!fits(letters.gb, 'blorptastic', 'kˈat'));
});
test('the tables are sorted, or the search would miss words', () => {
  for (const text of [words.gb, words.us, letters.gb, letters.us]) { let before = ''; for (const line of text.split('\n')) { const key = line.slice(0, line.indexOf('\t')); assert.ok(key > before, before + ' / ' + key); before = key; } }
  assert.equal(find(words.gb, 'zzzz'), undefined); assert.ok(find(words.gb, words.gb.slice(0, words.gb.indexOf('\t')))); assert.ok(find(words.gb, words.gb.slice(words.gb.lastIndexOf('\n') + 1).split('\t')[0]));
});
test('the notices for the model, the dictionary and the runtime come with the app', () => {
  const notices = data('LICENSES.txt'); for (const part of ['Paradee', 'Kokoro', 'misaki', 'ECDICT', 'ONNX Runtime', 'Apache License', 'MIT License']) assert.ok(notices.includes(part), part);
});
