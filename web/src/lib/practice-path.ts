/** One word, up to three short texts: a real situation first, then the same thing for somebody else. */
export const PRACTICE_PATH = [{ label: '写下来' }, { label: '说得更简单' }, { label: '换个人说' }] as const;
/** `task` is the situation that comes with the word; without one, a phrase the word is used in has to do. */
export function practicePathPrompt(word: string, index: number, task = '', phrase = ''): string {
  if (!PRACTICE_PATH[index]) throw Error('无效练习步骤');
  if (index === 1) return `还是刚才那件事，讲给一个完全不了解情况的人听。用更短、更简单的句子，还要用上 ${word}。`;
  if (index === 2) return `还是那件事，这次写给一个你不太熟的人，客气一点。别照抄前面的。`;
  return `${task ? `${task}。` : phrase ? `说一件你自己的事，用上“${phrase}”。` : '说一件你自己的事。'}写两三句，用上 ${word}。`;
}
