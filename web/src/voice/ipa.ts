/** Ordinary phonetic signs, from the bundled dictionary or from the learner's model, in the voice model's own alphabet. */
const LEGAL = { gb: new Set('AIQWYabdfhijklmnpstuvwzðŋɑɒɔəɛɜɡɪɹʃʊʌʒʤʧˈˌːθᵊ'), us: new Set('AIOWYbdfhijklmnpstuvwzæðŋɑɔəɛɜɡɪɹɾʃʊʌʒʤʧˈˌθᵊᵻ') };
const VOWEL = /[AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻᵊ]/;
const BOTH: Array<[RegExp, string]> = [[/[/[\].·‿͡ʰ]|\s+/g, ''], [/['’]/g, 'ˈ'], [/,/g, 'ˌ'], [/:/g, 'ː'], [/tʃ/g, 'ʧ'], [/dʒ/g, 'ʤ'], [/eɪ/g, 'A'], [/a[ɪi]/g, 'I'], [/a[ʊu]/g, 'W'], [/[ɔɒ][ɪi](?!ː)/g, 'Y'], [/g/g, 'ɡ'], [/ɫ|l̩/g, 'l'], [/n̩/g, 'ᵊn'], [/ʍ/g, 'w'], [/x/g, 'k'], [/ʔ/g, 't'], [/jj/g, 'j'], [/əl(?![ˈˌ]?[AIOQWYaiuæɑɒɔəɛɜɪʊʌ])/g, 'ᵊl']];
const GB: Array<[RegExp, string]> = [[/\(r\)|(?<![ɜɝ])r(?![aeiouæɑɒɔəɛɜɪʊʌᵊAIQWYˈˌ])/g, ''], [/[əo]ʊ/g, 'Q'], [/ɝː?|ɜː?(?:r(?![aeiouæɑɒɔəɛɪʊʌAIQWY]))?/g, 'ɜː'], [/aː/g, 'ɑː'], [/ɚ/g, 'ə'], [/[eɛ]ə/g, 'ɛː'], [/æ/g, 'a'], [/r/g, 'ɹ'], [/e/g, 'ɛ'], [/ɾ/g, 't'], [/i(?!ː|$|[ˈˌ]?[əAIQWYaɑɒɔɛɜɪʊʌ])/g, 'iː'], [/u(?!ː)/g, 'uː'], [/ɑ(?!ː)/g, 'ɑː']];
const US: Array<[RegExp, string]> = [[/\(r\)/g, 'r'], [/[əo]ʊ/g, 'O'], [/ɝː?|ɜːr?|ɜr/g, 'ɜr'], [/ɚ/g, 'ər'], [/[eɛ]ə(?=r)/g, 'ɛ'], [/aː/g, 'ɑ'], [/ː/g, ''], [/ɒ/g, 'ɑ'], [/a/g, 'æ'], [/r/g, 'ɹ'], [/e/g, 'ɛ']];
/** Null when a sign is left that the voice does not know. */
export function fromIpa(text: string, british: boolean): string | null {
  let sounds = text.normalize('NFC');
  for (const [pattern, sign] of [...BOTH, ...(british ? GB : US)]) sounds = sounds.replace(pattern, sign);
  // Dictionaries put the stress before the syllable, the voice wants it right before the vowel.
  sounds = sounds.replace(/([ˈˌ])([^AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻᵊˈˌ]*)/g, '$2$1').replace(/[ˈˌ]+$/, '').replace(/ˌ?ˈˌ?/g, 'ˈ');
  const vowels = [...sounds].filter((sign) => VOWEL.test(sign)).length, legal = british ? LEGAL.gb : LEGAL.us;
  if (!vowels || ![...sounds].every((sign) => legal.has(sign)) || sounds.split('ˈ').length > 2) return null;
  return sounds.includes('ˈ') ? sounds : sounds.replace(/ˌ/g, '').replace(VOWEL, 'ˈ$&');
}
