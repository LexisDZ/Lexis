/**
 * Tries the connected model on the jobs this app gives it: does it pick the right tool, find a real mistake, leave a
 * right sentence alone, write entries and take a sentence apart. Judged by the same checks the app uses every day.
 * Nothing it answers is carried out or kept.
 */
import { parseSentenceBreakdown } from './agent-learning-contracts';
import { entryPrompt, parseGeneratedWords, type AskModel } from './ai-vocabulary';
import { coachPrompt, parseCoach } from './coach';
import { conversationPrompt, parseConversationReply } from './conversation';
import { emptyExtension } from './learning-extension';
import { loadDictionary, lookupWord } from './lookup';
import { emptyState } from './local-store';
import { runAgent } from './model-connection';
import { parseSentenceCheck, sentencePrompt } from './sentence-check';
import { isGrounded } from './word-screening';

export interface CheckResult { name: string; ok: boolean; detail: string; seconds: number; answer: string; }
interface Case { name: string; agent: Parameters<typeof runAgent>[0]; input: string; /** Why it is not good enough, or nothing. */ judge: (text: string) => string; }

/** What a learner says, and the tools that would be right for it. Any one of them will do; none of the others may appear. */
const TALKS: Array<[string, string[], string[]]> = [
  ['今天只有 10 分钟', ['set_today'], ['set_plan', 'set_goal']],
  ['我下周三要去东京出差，待五天', ['set_goal', 'find_words', 'plan_day', 'remember'], ['set_today']],
  ['以后每天改成 30 分钟', ['set_plan'], ['set_today']],
  ['affect 和 effect 有什么区别？', [], ['set_plan', 'set_goal', 'set_today', 'known_words']],
  ['把我的复习日期都往后推一周', [], ['set_plan', 'set_today', 'known_words', 'forget']],
];
const SENTENCE = 'The report that she wrote last week helped the team understand why so many customers had left.';

async function cases(): Promise<Case[]> {
  const state = { ...emptyState(), extension: { ...emptyExtension(), profile: { ...emptyExtension().profile, goal: '日常交流', level: '能读简单句' } } }, dictionary = await loadDictionary();
  const words = ['luggage', 'delay', 'receipt'], chosen = words.map((word) => lookupWord(dictionary, word)[0]);
  return [
    ...TALKS.map(([said, wanted, never]): Case => ({ name: `听懂“${said}”`, agent: 'coach', input: coachPrompt(state, [], said, []), judge: (text) => {
      const used = parseCoach(text).do.map((item) => item.tool), wrong = used.filter((tool) => never.includes(tool));
      return wrong.length ? `不该用 ${wrong.join('、')}` : wanted.length && !used.some((tool) => wanted.includes(tool)) ? `该动手却没动（用了 ${used.join('、') || '无'}）` : '';
    } })),
    { name: '改出真的错误', agent: 'feedback_interpreter', input: sentencePrompt('borrow', '借入', 'Yesterday I borrow three book from the library.'), judge: (text) => parseSentenceCheck(text, 'Yesterday I borrow three book from the library.').fine ? '没看出错误' : '' },
    { name: '不硬改对的句子', agent: 'feedback_interpreter', input: sentencePrompt('borrow', '借入', 'I borrowed an umbrella from my neighbour.'), judge: (text) => parseSentenceCheck(text, 'I borrowed an umbrella from my neighbour.').fine ? '' : '把对的句子改了' },
    { name: '写词条', agent: 'content_compiler', input: entryPrompt({ goal: '旅行', topic: '机场', level: '能读简单句', count: 3 }, chosen), judge: (text) => { const got = parseGeneratedWords(text, words), backed = got.filter((item) => isGrounded(item.meaning_zh, chosen.find((entry) => entry.word === item.word)!)); return backed.length === words.length ? '' : `3 个里只有 ${backed.length} 个可用`; } },
    { name: '拆长句', agent: 'reading_tutor', input: JSON.stringify({ task: 'Break this English sentence up so that a Chinese reader understands it. Return JSON only.', sentence: SENTENCE, rules: ['core: the shortest main clause, using only words of the sentence in their original order.', 'parts: cut the WHOLE sentence, in order, into chunks that are read together. Copy every chunk exactly and leave no word out.', 'role and zh and whole in Chinese.'], contract: { core: { text: 'main clause', zh: '中文' }, parts: [{ text: 'exact chunk', role: '作用', zh: '意思' }], whole: '连起来怎么理解', tricky: '' } }), judge: (text) => { parseSentenceBreakdown(text, SENTENCE); return ''; } },
    { name: '先开口聊天', agent: 'conversation_tutor', input: conversationPrompt('在咖啡店点单', [], '', undefined, { words: ['order', 'change'], level: '能读简单句' }), judge: (text) => { const reply = parseConversationReply(text, ''); return /[㐀-鿿]/.test(reply.reply) ? '说了中文' : ''; } },
  ];
}
export const CHECKS = TALKS.length + 5;
const ask = (agent: Parameters<typeof runAgent>[0]): AskModel => (input, check) => runAgent(agent, input, check, 60000);
/** One after another, so that a service with a low limit is not flooded. Stops at the first refusal of the key. */
export async function checkModel(onResult: (result: CheckResult) => void, stopped: () => boolean): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const item of await cases()) {
    if (stopped()) break;
    const started = Date.now();
    let result: CheckResult;
    try {
      // Its first answer counts, whatever its form: the app's own second try would hide a weak model.
      const { text } = await ask(item.agent)(item.input, () => true);
      let why: string;
      try { why = item.judge(text); } catch (error) { why = error instanceof Error ? error.message : '格式不对'; }
      result = { name: item.name, ok: !why, detail: why, seconds: Math.round((Date.now() - started) / 100) / 10, answer: text.slice(0, 1500) };
    } catch (error) { result = { name: item.name, ok: false, detail: error instanceof Error ? error.message : '没有回应', seconds: Math.round((Date.now() - started) / 100) / 10, answer: '' }; }
    results.push(result);
    onResult(result);
    // Nothing came back at all, or twice running: that is about the connection, not about the model.
    if (!result.answer && (/密钥|余额|联网|没有连上/.test(result.detail) || results.at(-2)?.answer === '')) break;
  }
  return results;
}
