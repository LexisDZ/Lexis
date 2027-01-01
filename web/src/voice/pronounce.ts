/**
 * English text to the signs the voice model reads. Dictionaries and the rules for stress, endings and small words come
 * from misaki 0.9.4 (hexgrad, Apache-2.0). misaki asks a language model for the part of speech; here the neighbouring
 * words decide, and only for the few hundred words that are read in more than one way.
 */
import { find, guess } from './spelling';

export interface Spoken { sounds: string; /** Words no dictionary has, whose sounds were worked out from their spelling. */ guessed: string[]; }
export interface Pronouncer {
  /** Null when there is nothing this voice can read. `inside` is a sentence with the word in it, which decides between two readings. */
  say(text: string, inside?: string): Spoken | null;
}
export interface Token { text: string; word: boolean; space: boolean }
interface Context { /** Whether a vowel follows; null at a pause or at the end. */ vowel: boolean | null; to: boolean }

const VOWELS = new Set('AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ'), CONSONANTS = new Set('bdfhjklmnpstvwzðŋɡɹɾʃʒʤʧθ'), PAUSES = new Set(';:,.!?—…');
const FLAPPED = new Set('AIOWYiuæɑəɛɪɹʊʌ');
const HAN = /[　-〿㐀-鿿＀-￯]/;

// ---- Stress: ˈ stands right before the vowel it belongs to.
const has = (sounds: string, signs: Set<string>) => [...sounds].some((sign) => signs.has(sign));
const toVowel = (sounds: string, mark: string) => { const at = [...sounds].findIndex((sign) => VOWELS.has(sign)), signs = [...sounds]; return at < 0 ? sounds : [...signs.slice(0, at), mark, ...signs.slice(at)].join(''); };
function stressed(sounds: string, stress: number | null): string {
  const first = sounds.includes('ˈ'), second = sounds.includes('ˌ');
  if (stress === null) return sounds;
  if (stress === 0 && first) return sounds.replaceAll('ˌ', '').replaceAll('ˈ', 'ˌ');
  if (stress <= 1 && !first && !second) return toVowel(sounds, 'ˌ');
  if (stress >= 1 && !first && second) return sounds.replaceAll('ˌ', 'ˈ');
  if (stress > 1 && !first && !second) return toVowel(sounds, 'ˈ');
  return sounds;
}

// ---- Which of two readings: "a record" and "to record".
const list = (words: string) => new Set(words.split(' '));
const DETERMINERS = list("a an the this that these those my your his her its our their no any some every each another which what whose one's");
const AUXILIARIES = list("to will would can could may might shall should must do does did don't doesn't didn't won't wouldn't can't cannot couldn't shouldn't mustn't let's please i'll you'll we'll they'll he'll she'll it'll i'd you'd we'd they'd he'd she'd");
const SUBJECTS = list('i you we they he she who people children men women nobody somebody everybody anybody everyone someone anyone'), ADVERBS = list('always never often usually sometimes also only just really still now');
const BE = list("be is are am was were been being isn't aren't wasn't weren't i'm you're we're they're he's she's it's that's"), HAVE = list("have has had having haven't hasn't hadn't i've you've we've they've");
const PREPOSITIONS = list('of in on for with from by at into onto about without under over after before during between through against near like as than');
/** What a verb acts on. "That" and "every" also follow a noun: "a compound that we eat", "a supplement every day". */
const OBJECTS = list('a an the my your his her its our their me him us them it you mine yours yourself myself themselves everyone everything someone something somebody'), MORE_OBJECTS = list('this that these those every each some any no');
const FUNCTION = new Set([...DETERMINERS, ...AUXILIARIES, ...SUBJECTS, ...ADVERBS, ...BE, ...HAVE, ...PREPOSITIONS, ...OBJECTS, ...list('and or but if because when while so not there here then too very well up down out off away back again today yesterday tomorrow together where how why more most all many few much both such')]);
const PAST = /\b(?:was|were|had|did|didn't|went|said|wrote|came|took|got|saw|gave|found|told|thought|left|made|knew|rang|sat|stood|ran|began|heard|felt|kept|held|brought|bought|paid|met|sent|spent|lost|won|spoke|wore|drove|ate|drank|grew|fell|slept|yesterday|ago|[a-z]{2,}ed)\b/i;
const PLACES = list('in at on with here there near by without together alone longer inside on under around downstairs upstairs abroad so');

/** Tags to look for among the readings of a word, the likeliest first; nothing means the plain reading. */
export function readingOf(tokens: Token[], at: number): string[] {
  const near = (step: number) => { const token = tokens[at + step]; return token?.word ? token.text.toLowerCase() : ''; };
  const word = near(0), before = near(-1), after = near(1), content = (text: string) => Boolean(text) && !FUNCTION.has(text), plural = (text: string) => content(text) && /[^'su]s$/.test(text);
  const opens = !before || before === 'and' || before === 'or', takes = OBJECTS.has(after), helped = AUXILIARIES.has(before) || (before === 'not' && AUXILIARIES.has(near(-2))) || (ADVERBS.has(before) && !DETERMINERS.has(near(-2)) && !BE.has(near(-2)));
  if (word === 'read') {
    if (HAVE.has(before) || (BE.has(before) && before !== 'be') || (content(before) && HAVE.has(near(-2)))) return ['VBN'];
    if (before === 'he' || before === 'she') return ['VBD'];
    return PAST.test(tokens.map((token) => token.text).join(' ')) && (SUBJECTS.has(before) || before === 'and') || (content(before) && !plural(before)) ? ['VBD'] : [];
  }
  // "used to live" against "is used to cut" and "a used car".
  if (word === 'used') return after === 'to' && (!BE.has(before) || near(2).endsWith('ing')) ? ['VBD'] : [];
  if (word === 'that') return !before && (BE.has(after) || content(after)) ? ['DT'] : [];
  if (word === 'minute' || word === 'closer') return [];
  if (word === 'use' || word === 'uses' || word === 'misuse') return DETERMINERS.has(before) || (PREPOSITIONS.has(before) && before !== 'than') || after === 'of' || (content(before) && !after && !plural(before)) ? ['NOUN'] : ['VERB'];
  if (word === 'live') return helped || SUBJECTS.has(before) || plural(before) || (PLACES.has(after) && !BE.has(before)) ? ['VERB'] : [];
  if (word === 'lives') return DETERMINERS.has(before) || PREPOSITIONS.has(before) || !before || (!after && content(before)) ? [] : ['VERB'];
  if (word === 'close') return DETERMINERS.has(before) && (after === 'of' || !after) ? ['NOUN'] : (helped && after !== 'to') || (SUBJECTS.has(before) || opens || plural(before)) && takes ? ['VERB'] : [];
  if (word === 'perfect') return helped ? ['VERB'] : [];
  if (word === 'wound') return (SUBJECTS.has(before) || opens) && takes ? ['VBD'] : [];
  if (word === 'learned') return DETERMINERS.has(before) && content(after) ? ['ADJ'] : [];
  if (helped || (SUBJECTS.has(before) && !(before === 'you' && !after))) return ['VERB'];
  if (['some', 'all', 'many', 'few', 'most', 'both'].includes(before) && takes) return ['VERB'];
  if (DETERMINERS.has(before) || PREPOSITIONS.has(before)) return content(after) && !plural(after) ? ['ADJ', 'NOUN'] : ['NOUN'];
  if (BE.has(before)) return ['ADJ'];
  if ((opens && (takes || MORE_OBJECTS.has(after))) || (content(before) && takes)) return ['VERB'];
  // "Old stoves radiate heat", "our bookkeeper records every payment".
  if (word.endsWith('s') ? content(before) && !plural(before) && MORE_OBJECTS.has(after) : plural(before)) return ['VERB'];
  return content(before) && !content(after) ? ['NOUN'] : [];
}

// ---- Numbers, money, times and short forms as words.
/** Read letter by letter in capitals, although the dictionary has a word of the same letters. */
const INITIALS = list('AI EU UN US UK USA IT ID OK TV PC CEO CFO CTO HIV API UI UX PR HR CV DJ GPS PE VR AR EV GMO IQ EQ ADHD UFO FBI CIA USB PHD VIP');

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' '), TENS = ' ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const ORDINAL: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
export function numberWords(value: number, and: boolean): string {
  if (value < 20) return ONES[value];
  if (value < 100) return TENS[Math.floor(value / 10)] + (value % 10 ? ' ' + ONES[value % 10] : '');
  if (value < 1000) return ONES[Math.floor(value / 100)] + ' hundred' + (value % 100 ? (and ? ' and ' : ' ') + numberWords(value % 100, and) : '');
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']] as const) if (value >= size) {
    const rest = value % size;
    return numberWords(Math.floor(value / size), and) + ' ' + name + (rest ? (and && rest < 100 ? ' and ' : ' ') + numberWords(rest, and) : '');
  }
  return '';
}
const ordinal = (words: string) => words.replace(/\S+$/, (last) => ORDINAL[last] ?? (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last.endsWith('t') ? last + 'h' : last + 'th'));
const plural = (words: string) => words.replace(/\S+$/, (last) => last.endsWith('y') ? last.slice(0, -1) + 'ies' : last.endsWith('x') ? last + 'es' : last + 's');
function yearWords(value: number, and: boolean): string {
  if (value % 1000 < 10) return numberWords(value, and);
  const rest = value % 100;
  return numberWords(Math.floor(value / 100), and) + ' ' + (rest ? (rest < 10 ? 'oh ' : '') + numberWords(rest, and) : 'hundred');
}
const SHORT: Array<[RegExp, string]> = [[/\bMr\./g, 'Mister'], [/\bMrs\./g, 'Missus'], [/\bMs\./g, 'Miz'], [/\bDr\./g, 'Doctor'], [/\bProf\./g, 'Professor'], [/\bvs\./g, 'versus'], [/\betc\.(?=\s+[A-Z]|\s*$)/g, 'et cetera.'], [/\betc\./g, 'et cetera'], [/\be\.g\./gi, 'for example'], [/\bi\.e\./gi, 'that is'], [/\b([ap])\.m\.(?=\s+[A-Z]|\s*$)/g, '$1 m.'], [/\b([ap])\.m\./g, '$1 m'], [/(\d\s?)([ap])m\b/gi, '$1 $2 m'], [/&/g, ' and '], [/\+/g, ' plus '], [/=/g, ' equals ']];
const UNITS: Record<string, string> = { km: 'kilometres', m: 'metres', cm: 'centimetres', mm: 'millimetres', kg: 'kilograms', g: 'grams', '°C': 'degrees Celsius', '°F': 'degrees Fahrenheit', '°': 'degrees', mph: 'miles an hour', min: 'minutes', hr: 'hours', '%': 'per cent' };
const MONEY: Record<string, [string, string]> = { $: ['dollar', 'cent'], '£': ['pound', 'pence'], '€': ['euro', 'cent'] };
function inWords(text: string, british: boolean): string {
  const count = (raw: string) => { const digits = raw.replaceAll(',', ''), [whole, part] = digits.split('.'); return (whole.length > 12 || /^0\d/.test(whole) ? [...whole].map((digit) => ONES[Number(digit)]).join(' ') : numberWords(Number(whole), british)) + (part ? ' point ' + [...part].map((digit) => ONES[Number(digit)]).join(' ') : ''); };
  const unit = (amount: string, [one]: [string, string]) => amount + ' ' + (amount === 'one' ? one : one + 's');
  let out = text.replace(/[’‘`]/g, "'").replace(/\b(?:[A-Z]\.){2,}/g, (short) => short.replaceAll('.', '')).replace(/[*_#~|<>\\]/g, ' ').replace(/\p{Extended_Pictographic}️?/gu, ' ');
  for (const [pattern, words] of SHORT) out = out.replace(pattern, words);
  const amount = '(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
  return out
    .replace(new RegExp('([$£€])' + amount + '(?:\\s?(million|billion|thousand|[mk])\\b)?', 'g'), (_, sign: string, value: string, big?: string) => {
      const names = MONEY[sign], [whole, part] = value.replaceAll(',', '').split('.');
      if (big) return count(value) + ' ' + ({ m: 'million', k: 'thousand' }[big] ?? big) + ' ' + names[0] + 's';
      const small = part ? Number(part.padEnd(2, '0').slice(0, 2)) : 0, main = unit(count(whole), names);
      return !small ? main : Number(whole) ? main + ' ' + numberWords(small, british) : numberWords(small, british) + ' ' + (names[1] === 'pence' || small === 1 ? names[1] : names[1] + 's');
    })
    .replace(/\b(\d{1,2}):([0-5]\d)\b(?::\d\d)?/g, (_, hour: string, minute: string) => numberWords(Number(hour), british) + (minute === '00' ? " o'clock" : (minute[0] === '0' ? ' oh ' : ' ') + numberWords(Number(minute), british)))
    .replace(new RegExp(amount + '\\s?(km|cm|mm|kg|mph|min|hr|°C|°F|°|%|[mg])(?![A-Za-z])', 'g'), (_, value: string, name: string) => count(value) + ' ' + (value === '1' ? UNITS[name].replace(/s(?= |$)/, '') : UNITS[name]))
    .replace(/\b(\d+)(?:st|nd|rd|th)\b/g, (_, value: string) => ordinal(numberWords(Number(value), british)))
    .replace(/\b(1[1-9]\d|20[1-9]|200)(\d)s\b/g, (_, start: string, last: string) => plural(yearWords(Number(start + last), british)))
    .replace(/'?\b([2-9]0)s\b/g, (_, value: string) => plural(numberWords(Number(value), british)))
    .replace(/(\d)\s?[-–—]\s?(?=\d)/g, '$1 to ')
    .replace(/(?<![\d,.])(1[1-9]\d\d|20\d\d)(?!\d|[.,]\d)/g, (value) => yearWords(Number(value), british))
    .replace(new RegExp(amount + '-?', 'g'), (_, value: string) => ' ' + count(value) + ' ')
    .replace(/\.{3,}/g, '…').replace(/\s+[-–]+\s+|--+|[–—]/g, '— ').replace(/\//g, ' ').replace(/[ \t]+/g, ' ').replace(/ (?=[.,!?;:…])/g, '').trim();
}

// ---- Words made of known parts: roommate, childcare, non-drinker.
const HEADS: Record<string, [string, string]> = { un: ['ˌʌn', 'ˌʌn'], re: ['ɹˌiː', 'ɹˌi'], pre: ['pɹˌiː', 'pɹˌi'], co: ['kˌQ', 'kˌO'], dis: ['dˌɪs', 'dˌɪs'], mis: ['mˌɪs', 'mˌɪs'], sub: ['sˌʌb', 'sˌʌb'], multi: ['mˌʌlti', 'mˌʌlti'], inter: ['ˌɪntə', 'ˌɪntəɹ'], hyper: ['hˌIpə', 'hˌIpəɹ'], eco: ['ˌiːkQ', 'ˌikO'], bio: ['bˌIQ', 'bˌIO'], geo: ['ʤˌiːQ', 'ʤˌiO'], neuro: ['njˌʊəɹQ', 'nˌʊɹO'] };
const TAILS: Record<string, [string, string]> = { ness: ['nəs', 'nəs'], less: ['ləs', 'ləs'], ful: ['fᵊl', 'fᵊl'], ly: ['li', 'li'], er: ['ə', 'əɹ'], able: ['əbᵊl', 'əbᵊl'], ment: ['mənt', 'mənt'], ship: ['ʃɪp', 'ʃɪp'], hood: ['hʊd', 'hʊd'], ish: ['ɪʃ', 'ɪʃ'], ist: ['ɪst', 'ɪst'], ism: ['ɪzᵊm', 'ɪzᵊm'], y: ['i', 'i'] };

/** `learned` is what the learner's own model said about words no dictionary has, already checked. */
export function pronouncer(dictionary: string, letters: string, british: boolean, learned: Map<string, string> = new Map()): Pronouncer {
  const line = (word: string) => find(dictionary, word);
  const seen = new Map<string, string | undefined>();
  function entry(word: string): string | undefined {
    if (!seen.has(word)) {
      const lower = word.toLowerCase(), title = lower[0].toUpperCase() + lower.slice(1);
      seen.set(word, line(word) ?? (word === lower ? line(title) : word === title ? line(lower) : undefined));
    }
    return seen.get(word);
  }
  const spelt = (word: string) => { const names = [...word].map((letter) => entry(letter.toUpperCase())?.split('|')[0]); return names.includes(undefined) ? null : stressed(names.join(''), 0).replace(/ˌ(?=[^ˌ]*$)/, 'ˈ'); };
  function lookup(word: string, tags: string[], stress: number | null, context: Context): string | null {
    const found = entry(word);
    if (found === undefined) return null;
    const [plain, ...others] = found.split('|'), readings = new Map(others.map((other) => other.split('=') as [string, string]));
    const tag = context.vowel === null && readings.has('None') ? 'None' : tags.flatMap((name) => name.startsWith('VB') ? [name, 'VERB'] : [name]).find((name) => readings.has(name));
    return stressed((tag && readings.get(tag)) || plain, stress);
  }
  const small = british ? 'ɪ' : 'ᵻ';
  const plusS = (stem: string) => stem + (/[ptkfθ]$/.test(stem) ? 's' : /[szʃʒʧʤ]$/.test(stem) ? small + 'z' : 'z');
  const plusEd = (stem: string) => /[pkfθʃsʧ]$/.test(stem) ? stem + 't' : stem.endsWith('d') ? stem + small + 'd' : !stem.endsWith('t') ? stem + 'd' : british ? stem + 'ɪd' : FLAPPED.has(stem.at(-2) ?? '') ? stem.slice(0, -1) + 'ɾᵻd' : stem + 'ᵻd';
  const plusIng = (stem: string) => (!british && stem.endsWith('t') && FLAPPED.has(stem.at(-2) ?? '') ? stem.slice(0, -1) + 'ɾ' : stem) + 'ɪŋ';
  function ending(word: string, tags: string[], stress: number | null, context: Context): string | null {
    const from = (stems: string[], add: (stem: string) => string) => { for (const stem of stems) { const sounds = stem.length < 2 ? null : lookup(stem, tags, stress, context) ?? (/'/.test(word) ? ending(stem, tags, stress, context) : null); if (sounds) return add(sounds); } return null; };
    const cut = (length: number, more = '') => word.slice(0, -length) + more;
    if (/s'$/.test(word)) return from([cut(1)], (stem) => stem);
    if (/'s$/.test(word)) return from([cut(2)], plusS);
    if (/'ll$/.test(word)) return from([cut(3)], (stem) => stem + 'əl');
    if (/'d$/.test(word)) return from([cut(2)], (stem) => /[td]$/.test(stem) ? stem + 'ɪd' : stem + 'd');
    if (/'ve$/.test(word)) return from([cut(3)], (stem) => stem + 'əv');
    if (/'re$/.test(word)) return from([cut(3)], (stem) => stem + (british ? 'ə' : 'əɹ'));
    if (/[^s]s$/.test(word)) return from([cut(1), ...(/ies$/.test(word) ? [cut(3, 'y')] : /es$/.test(word) ? [cut(2)] : [])], plusS);
    if (/ed$/.test(word)) return from([cut(1), cut(2), ...(/ied$/.test(word) ? [cut(3, 'y')] : /(.)\1ed$/.test(word) ? [cut(3)] : [])], plusEd);
    // A British final r comes back before the vowel: "sharing".
    if (/ing$/.test(word)) return from([cut(3), cut(3, 'e'), ...(/(.)\1ing$/.test(word) ? [cut(4)] : [])], (stem) => british && /[əː]$/.test(stem) && /r+(?:ing)$/.test(word) ? stem + 'ɹɪŋ' : plusIng(stem));
    return null;
  }
  /** Both parts must be words, and the second gives up its main stress as compounds do. */
  function joined(word: string, tags: string[], context: Context): string | null {
    const accent = british ? 0 : 1, whole = (part: string) => line(part) === undefined ? null : lookup(part, tags, null, context), soft = (sounds: string) => stressed(sounds, 0);
    for (let at = word.length - 3; at >= 3; at--) { const first = whole(word.slice(0, at)), second = first && whole(word.slice(at)); if (first && second) return (british && /[əː]$/.test(first) && word[at - 1] === 'r' && VOWELS.has(second.replace(/[ˈˌ]/g, '')[0]) ? first + 'ɹ' : first) + soft(second); }
    for (const [head, sounds] of Object.entries(HEADS)) if (word.startsWith(head) && word.length - head.length > 2) { const rest = whole(word.slice(head.length)) ?? ending(word.slice(head.length), tags, null, context); if (rest) return sounds[accent] + rest; }
    for (const [tail, sounds] of Object.entries(TAILS)) if (word.endsWith(tail) && word.length - tail.length > 2) { const stem = word.slice(0, -tail.length), first = whole(stem) ?? (/^[aeiy]/.test(tail) ? whole(stem + 'e') ?? (/(.)\1$/.test(stem) ? whole(stem.slice(0, -1)) : null) : /i$/.test(stem) ? whole(stem.slice(0, -1) + 'y') : null); if (first) return first + sounds[accent]; }
    return null;
  }
  function one(word: string, tags: string[], context: Context, alone: boolean): string | null {
    const lower = word.toLowerCase(), upper = word.length > 1 && word === word.toUpperCase(), stress = word === lower ? null : upper ? 2 : .5;
    if (!alone) {
      if (lower === 'a') return 'ɐ';
      if (lower === 'an') return 'ɐn';
      if (word === 'I') return 'ˌI';
      if (lower === 'the') return context.vowel ? 'ði' : 'ðə';
      if (lower === 'to' && context.vowel !== null) return context.vowel ? 'tʊ' : 'tə';
      if (lower === 'in') return (context.vowel === null ? 'ˈ' : '') + 'ɪn';
      if (lower === 'am' && context.vowel !== null) return 'ɐm';
    }
    if (upper && (INITIALS.has(word) || !/[AEIOUY]/.test(word)) || lower.length < 5 && lower.length > 1 && !/[aeiouy']/.test(lower) && entry(word) === undefined) return spelt(word);
    if (lower === 'used') return lookup('used', tags, null, context);
    if (upper && entry(word) === undefined) return entry(lower) !== undefined && lower.length > 4 ? lookup(lower, tags, stress, context) : lookup(lower, tags, stress, context) ?? ending(lower, tags, stress, context) ?? spelt(word);
    const known = lookup(word, tags, stress, context) ?? ending(word, tags, stress, context) ?? (word === lower ? null : lookup(lower, tags, stress, context) ?? ending(lower, tags, stress, context));
    if (known) return known;
    if (word.includes('-')) { const parts = word.split('-').filter(Boolean).map((part) => one(part, [], { vowel: false, to: false }, false)); return parts.length && !parts.includes(null) ? parts.join(' ') : null; }
    // An ending may sit on a word of parts too: bookshops, roommate's.
    const plain = lower.replace(/'s?$/, ''), parts = (form: string) => learned.get(form) ?? joined(form, tags, context), whole = parts(plain);
    if (whole) return lower.endsWith("'s") ? plusS(whole) : whole;
    for (const [end, add] of [['ies', plusS], ['es', plusS], ['s', plusS], ['ed', plusEd], ['ing', plusIng]] as const) if (plain.endsWith(end) && plain.length > end.length + 4) { const stem = parts(end === 'ies' ? plain.slice(0, -3) + 'y' : plain.slice(0, -end.length)) ?? (end === 's' ? null : parts(plain.slice(0, -end.length) + 'e')); if (stem) return add(stem); }
    return null;
  }
  function split(text: string): Token[] | null {
    const tokens: Token[] = [];
    let space = false, open = false;
    for (const part of inWords(text, british).matchAll(/[A-Za-zÀ-ɏ]+(?:[-'][A-Za-zÀ-ɏ]+)*'?|\s+|[^]/gu)) {
      const piece = part[0];
      if (/^\s+$/.test(piece)) { space = true; continue; }
      const word = /^[A-Za-zÀ-ɏ]/.test(piece);
      if (word) { const bare = piece.normalize('NFD').replace(/[̀-ͯ]/g, ''); tokens.push({ text: /s'$/.test(bare) ? bare : bare.replace(/'$/, ''), word, space }); }
      else if (piece === '"') { open = !open; tokens.push({ text: open ? '“' : '”', word, space }); }
      else if (/[“”()]/.test(piece) || PAUSES.has(piece)) tokens.push({ text: piece, word, space });
      else if (/[[\]{}'·•]/.test(piece)) continue;
      else return null;
      space = false;
    }
    return tokens;
  }
  return {
    say(text, inside) {
      if (HAN.test(text)) return null;
      const tokens = split(text);
      if (!tokens?.some((token) => token.word)) return null;
      const alone = tokens.filter((token) => token.word).length === 1;
      let given: string[] | null = null;
      if (alone && inside) {
        const around = split(inside) ?? [], at = around.findIndex((token) => token.word && token.text.toLowerCase() === tokens.find((item) => item.word)!.text.toLowerCase());
        if (at >= 0) given = readingOf(around, at);
      }
      let context: Context = { vowel: null, to: false }, out = '';
      const guessed: string[] = [];
      for (let index = tokens.length - 1; index >= 0; index--) {
        const token = tokens[index];
        let sounds = token.word ? one(token.text, given ?? (alone ? [] : readingOf(tokens, index)), context, alone) : token.text;
        if (sounds === null) {
          const plain = token.text.toLowerCase().replace(/'s?$/, ''), rough = /^[a-z]+(?:-[a-z]+)*$/.test(plain) ? plain.split('-').map((part) => part.length > 1 ? guess(letters, part) : null) : [null];
          if (rough.includes(null)) return null;
          guessed.push(plain);
          sounds = /'s$/.test(token.text) ? plusS(rough.join(' ')) : rough.join(' ');
        }
        const heard = [...sounds].find((sign) => VOWELS.has(sign) || CONSONANTS.has(sign) || PAUSES.has(sign));
        if (heard) context = { vowel: PAUSES.has(heard) ? null : VOWELS.has(heard), to: token.text.toLowerCase() === 'to' };
        out = (token.space && index ? ' ' : '') + sounds + out;
      }
      // A word on its own is read to its end only with a full stop after it.
      return { sounds: out.replaceAll('ɾ', 'T').replaceAll('ʔ', 't') + (/[.!?…]["”)]*$/.test(out) ? '' : '.'), guessed };
    },
  };
}
