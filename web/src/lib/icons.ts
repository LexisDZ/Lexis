/**
 * Places whose icon can change: with a character it is that character's tiny figure, and a picture the learner chose
 * goes before both. Arrows, checks and other signs that tell what a button does always stay as they are.
 */
export const ICON_PLACES = {
  assistant: { name: 'AI 助手', icon: 'spark', tiny: 'wave' },
  today: { name: '今天', icon: 'cards', tiny: 'stand' },
  reading: { name: '阅读', icon: 'book', tiny: 'read' },
  library: { name: '词库', icon: 'library', tiny: 'books' },
  words: { name: '背词', icon: 'cards', tiny: 'think' },
  read: { name: '读文章', icon: 'book', tiny: 'read' },
  talk: { name: '对话', icon: 'chat', tiny: 'point' },
  listening: { name: '听写', icon: 'headphones', tiny: 'listen' },
  speaking: { name: '跟读', icon: 'mic', tiny: 'cheer' },
  writing: { name: '写作', icon: 'note', tiny: 'write' },
  delayed: { name: '隔天抽查', icon: 'clock', tiny: 'run' },
  mistake: { name: '说错的', icon: 'target', tiny: 'worry' },
  listen: { name: '听着学', icon: 'play', tiny: 'doze' },
} as const;
export type IconPlace = keyof typeof ICON_PLACES;

/** A small square picture kept with the learner's data, and nothing else that could be a data address. */
export const MAX_ICON = 120000;
export const isIconPicture = (data: unknown): data is string => typeof data === 'string' && data.length <= MAX_ICON && /^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(data);
