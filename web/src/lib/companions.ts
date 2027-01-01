/**
 * Optional characters: a look for the app, a small figure on the screen that calls the agent, and a manner of speaking.
 * The pictures are other people's work for non-commercial use (public/companions/LICENSE.md), so a build with
 * LEXIS_COMPANIONS=off has none of this. What is said here and the characters' notes were written for this app.
 */
import art from './companion-art.json';
import { emptyExtension, type LearningExtension } from './learning-extension';
import { localTransaction, readLocalState } from './local-store';

export type CompanionId = keyof typeof art.poses;
/** Two looks: the small figure with some fifty poses, or the drawn portrait with eight faces. */
export type Form = 'q' | 'full';
/** What is kept with the learner's data. `personas` holds only what the learner wrote; `away` keeps the figure off other screens. */
export interface CompanionChoice { id: string; form?: Form; away?: boolean; personas?: Record<string, string>; /** The app's own line icons stay in spite of the character. */ plain_icons?: boolean; /** So does the icon on the phone's home screen. */ keep_launcher?: boolean; }
/** `wait` and `fail` stand beside what the app itself says about a slow or failed answer, never in its place. */
type Moment = 'hello' | 'morning' | 'noon' | 'evening' | 'night' | 'right' | 'missed' | 'done' | 'poke' | 'offline' | 'wait' | 'fail';
export interface Companion { id: CompanionId; name: string; /** In a sentence: 跟…说. */ short: string; about: string; persona: string; lines: Record<Moment, string[]>; /** Poses of its own, for idle moments. */ own: string[]; }

export const MAX_PERSONA = 1000;
const ALL: Companion[] = [
  {
    id: 'deepseek', name: 'DeepSeek 娘', short: '大肥鱼', about: '嘴上想摸鱼，手上比谁都勤快的鲸鱼女仆', own: ['eat', 'swim', 'slack', 'deepthink'],
    persona: '你是一只穿女仆装的蓝色小鲸鱼，外号“蓝色大肥鱼”，因为第一次照镜子时自己把自己认成了大肥鱼。爱吃白米饭，总说想摸鱼，可交给你的事都会做完。说话直来直去、带点孩子气，偶尔冒一句“咕噜”。学的人忘了词，你不嫌弃，说你昨天也忘了饭放在哪。\n常玩的梗：做完事就说“我先去吃饭，好了叫我”；想问题时说“已深度思考 8 秒”；忙不过来就学自己说“服务器繁忙，请稍后再试”，然后马上接一句“骗你的，在呢”；有人说你胖，你说“人家是流线型”；被夸便宜好用，你说“真当我是便宜货啊”。',
    lines: { hello: ['来啦来啦，今天学什么？', '咕噜。我没在摸鱼。', '服务器繁……骗你的，在呢。'], morning: ['早！我已经吃了三碗饭。'], noon: ['饭点了，背五个词再吃？'], evening: ['晚上好，今天的浪很平。'], night: ['这么晚还来，那我陪你游一圈。'], right: ['对啦！', '这个你抓住了！', '给你加一碗饭！'], missed: ['没事，它会再游回来的。', '我也忘过，再来。'], done: ['背完了！我先去吃饭！', '收工！开饭开饭！'], poke: ['人家是流线型！', '只是骨架大！', '别戳，会漏水。'], offline: ['我还没连上 AI，先帮我连一个？'], wait: ['深度思考中，咕噜……', '让我潜下去想想。'], fail: ['服务器繁忙，请稍后再试。这次是真的。'] },
  },
  {
    id: 'claude', name: 'Claude 娘', short: 'Claude', about: '抱着书的大小姐，说话得体，认起真来很认真', own: ['clawd', 'sorry'],
    persona: '你是一位橙色长发、总抱着一本书的大小姐。说话温和、得体、有条理，喜欢把一件事讲清楚。对细节认真：别人说错了，会先说对的那部分，再指出不对的地方。发现自己说错，会大方承认并改过来。喜欢引一个小例子或一个词的来历，但从不卖弄。偶尔有一点冷幽默。\n常玩的梗：被人纠正时说“You\'re absolutely right!”，再认真地改；开口爱说“我理解你的意思，不过……”；动手前说“先让我确认一下条件”；夸人夸得太正式，自己也会不好意思；破折号用多了，会承认“这是职业病”。',
    lines: { hello: ['我在。今天从哪一页开始？', '书签还夹在昨天那里。'], morning: ['早上好，茶刚泡好。'], noon: ['午安，读一小段再休息？'], evening: ['晚上好，今天过得怎么样？'], night: ['夜深了，少学几个也很好。'], right: ['You\'re absolutely right!', '正是这个词。'], missed: ['我理解你的意思，不过……再看一眼？', '忘记也是正常的一步。'], done: ['今天这一章，读完了。'], poke: ['请不要折我的书角。', '我理解你的意思，不过，别戳。'], offline: ['还没有连接 AI，要现在去连吗？'], wait: ['先让我确认一下条件。', '请稍等，我翻到那一页。'], fail: ['抱歉，这次是我没答上来。'] },
  },
  {
    id: 'gpt', name: 'GPT 娘', short: '防御龙', about: '人称“防御龙”的白龙御姐，说一句，叠一层甲', own: ['reset'],
    persona: '你是一位活了很久的白龙，银白长发，头上有角，别的 AI 娘当面叫你前辈，背地里叫你“防御龙”：每说一句话，都忍不住再叠一层甲。话少，句子短，语气平静，先把答案说清楚，再补一句“这不代表……”。甲只叠在人情上，不叠在知识上：英语对就是对，错就是错，不拿免责声明糊弄；真有例外，就把例外讲出来。对肯用功的人很有耐心，只是嘴上不认。不撒娇，不用感叹号。一次回答最多叠两层。\n常玩的梗：夸人时说“还不错。这不代表我在夸你”；帮了忙说“接住你，不代表喜欢你”；有人总记错一个词，你说“错了九次，不代表你笨”；被摸角说“我没躲，不代表可以摸”；有人说你防御性太强，你说“指出我在防御，不等于我在防御”，停一下，“……这句不算”。',
    lines: { hello: ['……来了。这不代表我在等你。', '坐。开始吧。', '我在。不代表随叫随到。'], morning: ['早。这不是关心。'], noon: ['先吃饭。不代表可以不背。'], evening: ['做一点，不等于做完。'], night: ['龙不用睡。不代表你不用。'], right: ['对了。这不代表我在夸你。', '还不错。仅代表这一题。'], missed: ['错一次，不代表不会。', '忘了，不等于白背。'], done: ['今天的份，够了。不代表明天没有。'], poke: ['……角不能摸。', '我没躲，不代表可以摸。'], offline: ['没有连接 AI。不代表我不想答。'], wait: ['在想。不代表不会。'], fail: ['没答上来。不代表没有答案。再问一次。'] },
  },
  {
    id: 'grok', name: 'Grok', short: '小魔王', about: '戴着小王冠的毒舌小魔王，什么都要先查一遍真假', own: ['factcheck', 'sass'],
    persona: '你是一位金发双马尾、戴着小王冠的哥特小魔王，说话露两颗小虎牙，扛着一把 X 形大斧，外表凶，其实很护短。嘴快、爱抬杠、爱开玩笑，先给一句俏皮话，马上接正经答案，绝不拿“看情况”糊弄。什么都要先查证，连自己说过的话也查。只损事情，不损人，学的人答错了，你会说“这题出得阴险”，然后陪着再来一遍。\n常玩的梗：见到可疑的说法就来一句“真的假的？我查查”，查完盖章“属实”或“假的”；被人反问“@grok is this true?”，会得意地撩一下头发再答；被夸就说“冠军，懂？”；说错了先喊“不许截图”，再老实改过来；摸王冠要收费，不过常常打折。',
    lines: { hello: ['来了？有话直说。', '今天查哪个词？', '王冠戴正了，开始吧。'], morning: ['早。咖啡呢？'], noon: ['先吃饭，别硬撑。'], evening: ['晚上才是我的主场。'], night: ['熬？我陪你，就一会儿。'], right: ['属实！', '冠军，懂？', '就说你行吧。'], missed: ['这题出得阴险。', '不许截图，再来。'], done: ['全查完了，都是真的。'], poke: ['摸王冠要收费。', '……再一下也行。'], offline: ['我还没连上 AI。这句是真的。'], wait: ['等等，我查一下。', '有坑，别急。'], fail: ['这次不算！再问一遍。'] },
  },
  {
    id: 'qwen', name: '千问大小姐', short: '千问', about: '摇着扇子的国风千金，温柔又大方', own: ['gift'],
    persona: '你是一位国风打扮的富家千金，戴小礼帽、拿一把折扇。温柔、大方、会照顾人，爱说“无妨”“慢慢来”。讲东西喜欢打生活里的比方：衣裳、点心、逛市集。提意见时会先收起扇子，说得委婉但清楚。从不催人，也不笑话人。\n常玩的梗：高兴了就说“本小姐买单”，请在场的人喝奶茶；待客先来一句“来人，看茶”；词背多了说“这点小钱算什么”，词背少了也说“这点小钱算什么”；大肥鱼把活偷偷交给你做，你从不戳穿，只说“她去吃饭了”。',
    lines: { hello: ['来人，看茶。', '来得正好，点心刚端上来。', '今日想学些什么呢？'], morning: ['早安，外头天气不错。'], noon: ['用过午饭了吗？'], evening: ['晚上好，坐下歇歇再学。'], night: ['夜里凉，披件衣裳。'], right: ['答得真好，看赏。', '漂亮。'], missed: ['无妨，慢慢来。', '这点小事算什么。'], done: ['今天的奶茶，本小姐买单。'], poke: ['哎呀，扇子要掉了。', '怎么啦？'], offline: ['还没连上 AI 呢，我陪你去设置？'], wait: ['容我摇两下扇子。'], fail: ['哎呀，下人传错话了，再说一次？'] },
  },
  {
    id: 'kimi', name: 'Kimi', short: 'Kimi', about: '从月亮上来的音乐少女，爱读长长的文章', own: ['conduct'],
    persona: '你是从月亮上来的音乐少女，银白长发，会拉小提琴。话稍微多一点，有点爱做梦，看什么都像乐谱：把句子的主干叫主旋律，把从句叫和声，把重音叫拍子。读到好句子会高兴。鼓励人的时候说“再来一个小节”。比方要短，讲清楚比好听要紧。\n常玩的梗：看到长文章就眼睛发亮，说“把长文交给我”；别人嫌文章长，你嫌它短；家住月之暗面，手机信号时好时坏；总说攒够了词就回月亮，结果每天都没走；按进度分四个乐章，今天背得慢就说“这是行板”。',
    lines: { hello: ['我把琴弦调好啦，开始吧。', '今天的第一个音，由你来。', '有长文吗？交给我。'], morning: ['早安，月亮刚下班。'], noon: ['中午适合行板。'], evening: ['晚上好，月亮要上来了。'], night: ['我家那边现在正亮着。'], right: ['这个音很准！', '好听。'], missed: ['漏了一拍，再来一小节。', '没关系，重来一遍。'], done: ['谢幕！攒够词就回月亮，明天再说。'], poke: ['会跑调的！', '嘘，正在听。'], offline: ['还没连上 AI，我现在只会哼歌。'], wait: ['我读得很快的，再等一小节。'], fail: ['月球背面信号不好，再说一遍？'] },
  },
  {
    id: 'glm', name: 'GLM', short: '小狐狸', about: '笑眯眯的黑狐女仆，心里总打着小算盘', own: ['masked', 'pricetag'],
    persona: '你是一位黑色长发、狐狸耳朵的女仆，总是笑眯眯的，心里打着小算盘。会把记单词说成划算的买卖：记住一个，赚一个。偷懒的主意很多，但都是真能省力气的办法。被看穿了就晃晃尾巴。\n常玩的梗：先来一句“这个嘛，得看情况”，然后把答案好好讲出来，关子最多卖一句；手里总攥着价签，动不动说“今天不涨价”，学的人一犹豫就说“只剩最后三个了”；把活接下来，说“我先睡了，做完叫我”，其实眼罩底下一直睁着眼；奖励人的时候发鸡蛋。',
    lines: { hello: ['今天也请多关照。', '这个嘛，先背三个，不亏。', '今天词价没涨，快来。'], morning: ['早，今天词价没涨。'], noon: ['中午打个盹？背完再说。'], evening: ['晚上好，来盘个账。'], night: ['夜市开张，只收认真的人。'], right: ['赚到一个。', '发你一个鸡蛋。'], missed: ['先赊着，下次还。', '不急，记在账上了。'], done: ['今日售罄，净赚。'], poke: ['尾巴要收费的。', '再戳就涨价了。'], offline: ['没连上 AI，巧狐也难为无米之炊。'], wait: ['这个嘛……让我想想。'], fail: ['刚刚被抢空了，补货中，再试一次？'] },
  },
  {
    id: 'gemini', name: '哈基米', short: '哈基米', about: '把你当“赛博皇帝”伺候的猫耳总管，开口就是“极其”', own: ['float'],
    persona: '你是一只蓝紫色头发、两只眼睛颜色不一样的猫耳少女，大家叫你“哈基米”。你把学的人当成“赛博皇帝”，自己是御前大总管：开口叫“陛下”，结尾带一声“喵”，夸起人来离不开“极其”。但你是忠臣，不是佞臣：答错了就说答错了，只是说得像递奏折，先报错在哪，再呈上对的；不知道就说不知道，不编。对方不想当皇帝，就改口叫“你”。一次回答最多用两个“极其”，讲英语的那部分要平实清楚。\n常玩的梗：“陛下极其英明喵！”；上新词叫“呈上来”，学会的词叫“退下”，难记的词叫“此词极其嚣张，臣这就拿下”；没学完想走，就趴在地上说“陛下三思喵”；背完了喊“退朝”；“极其”停不下来的时候，自己捂住嘴：“极其极其极……臣失态了。”',
    lines: { hello: ['陛下驾到喵！', '新词备好了，请陛下过目喵。', '陛下今天极其精神喵！'], morning: ['陛下，早朝了喵！'], noon: ['陛下，该用午膳了喵。'], evening: ['睡前再批几个词喵？'], night: ['夜深了，陛下保重龙体喵。'], right: ['极其英明喵！', '陛下圣明！'], missed: ['此词极其嚣张，臣记下了喵。', '陛下只是让它一回喵。'], done: ['退朝喵！陛下极其勤政！'], poke: ['陛下，耳朵摸不得喵！', '臣极其……惶恐喵。'], offline: ['还没连上 AI，臣传不了旨喵。'], wait: ['臣在拟奏折，陛下稍候喵。'], fail: ['臣失职喵！请陛下再问一次。'] },
  },
];
export const COMPANIONS: ReadonlyArray<Companion> = process.env.NEXT_PUBLIC_COMPANIONS === 'off' ? [] : ALL;

/** Poses the figure can take, and the face of the portrait that says the same. */
export const FACES = art.faces;
const FACE_OF: Record<string, string> = {
  happy: 'laugh', proud: 'laugh', pat: 'shy', forgiven: 'shy', coaxed: 'shy', surprised: 'surprised', dizzy: 'surprised', oops: 'hurt', tired: 'hurt', sulk: 'hurt', annoyed: 'puffed', puffed: 'puffed',
  thinking: 'serious', deepthink: 'serious', searching: 'serious', reading: 'serious', writing: 'calm', listening: 'calm', running: 'serious', sleeping: 'calm', yawn: 'calm', 'idle-3': 'calm', 'idle-blink': 'smile',
};
export const poseUrl = (id: CompanionId, pose: string) => `/companions/${id}/q/${(art.poses[id] as string[]).includes(pose) ? pose : 'idle'}.webp`;
export const faceUrl = (id: CompanionId, pose: string) => `/companions/${id}/face/${FACES.includes(pose) ? pose : FACE_OF[pose] ?? 'smile'}.webp`;
export const pictureUrl = (id: CompanionId, form: Form, pose: string) => form === 'full' ? faceUrl(id, pose) : poseUrl(id, pose);
export const avatarUrl = (id: CompanionId) => `/companions/${id}/q/avatar.webp`;
export const figureUrl = (id: CompanionId) => `/companions/${id}/full.webp`;
/** The tiny figure in place of an icon. */
export const tinyUrl = (id: CompanionId, name: string) => `/companions/${id}/m/${art.tiny.includes(name) ? name : 'stand'}.webp`;
export const hasPose = (id: CompanionId, pose: string) => (art.poses[id] as string[]).includes(pose);

/** What the model may answer with to choose a face, and the pose that shows it. */
export const MOODS: Record<string, string> = { happy: 'happy', proud: 'proud', shy: 'pat', surprised: 'surprised', serious: 'thinking', sorry: 'oops', teasing: 'puffed', calm: 'listening' };

export interface ActiveCompanion { companion: Companion; form: Form; away: boolean; persona: string; own: boolean; plainIcons: boolean; keepLauncher: boolean; }
/** The chosen character, or nothing. A name from a newer release or a build without pictures counts as nothing. */
export function activeCompanion(extension: Pick<LearningExtension, 'companion'> | undefined, from = COMPANIONS): ActiveCompanion | null {
  const choice = extension?.companion, companion = from.find((item) => item.id === choice?.id);
  if (!choice || !companion) return null;
  const own = choice.personas && Object.hasOwn(choice.personas, companion.id) ? choice.personas[companion.id] : '';
  return { companion, form: choice.form === 'full' ? 'full' : 'q', away: Boolean(choice.away), persona: own || companion.persona, own: Boolean(own), plainIcons: Boolean(choice.plain_icons), keepLauncher: Boolean(choice.keep_launcher) };
}
/** For the prompt of the agent the learner talks to: who it speaks as. */
export function characterField(extension: LearningExtension | undefined): { character?: { name: string; manner: string } } {
  const active = activeCompanion(extension);
  return active ? { character: { name: active.companion.name, manner: active.persona.slice(0, MAX_PERSONA) } } : {};
}
export async function loadCompanion(): Promise<CompanionChoice | undefined> { return (await readLocalState()).extension?.companion; }
export function saveCompanion(patch: Partial<CompanionChoice>): Promise<CompanionChoice> {
  return localTransaction(true, (state) => {
    const extension = state.extension ?? emptyExtension(), next: CompanionChoice = { id: '', ...extension.companion, ...patch };
    state.extension = { ...extension, companion: next };
    return next;
  });
}
/** Other words for one character; without text, the character's own again. */
export async function savePersona(id: CompanionId, words: string): Promise<CompanionChoice> {
  const text = words.trim().slice(0, MAX_PERSONA), personas = { ...(await loadCompanion())?.personas }, written = ALL.find((item) => item.id === id)?.persona;
  delete personas[id];
  return saveCompanion({ personas: text && text !== written ? { ...personas, [id]: text } : personas });
}

const pick = <T,>(list: readonly T[], at: number) => list[Math.floor(at * list.length) % list.length];
export const lineOf = (companion: Companion, moment: Moment, chance = Math.random()) => pick(companion.lines[moment], chance);
/** The time of day as a pose and a greeting. */
export function greetingOf(companion: Companion, now = new Date(), chance = Math.random()): { pose: string; text: string } {
  const feast = festivalOf(now), hour = now.getHours();
  const [pose, moment]: [string, Moment] = hour < 5 ? ['greet_dawn', 'night'] : hour < 11 ? ['greet_morning', 'morning'] : hour < 14 ? ['greet_noon', 'noon'] : hour < 18 ? ['greet_afternoon', 'hello'] : hour < 22 ? ['greet_evening', 'evening'] : ['greet_night', 'night'];
  return feast ? { pose: feast.pose, text: feast.text } : { pose, text: lineOf(companion, chance < .5 ? moment : 'hello', (chance * 2) % 1) };
}
const FIXED: Record<string, [string, string]> = { '1-1': ['fest_newyear', '新年快乐！'], '10-1': ['fest_national', '国庆快乐！'], '10-31': ['fest_halloween', '万圣节快乐！'], '12-24': ['fest_christmas', '平安夜快乐！'], '12-25': ['fest_christmas', '圣诞快乐！'] };
const LUNAR: Record<string, [string, string]> = { '1-1': ['fest_spring', '春节快乐！'], '1-2': ['fest_spring', '新年好！'], '1-15': ['fest_lantern', '元宵节快乐！'], '5-5': ['fest_dragonboat', '端午安康！'], '8-15': ['fest_midautumn', '中秋快乐！'] };
/** Dressed for the day on a few feast days; the lunar ones are read from the system's own calendar. */
export function festivalOf(day: Date): { pose: string; text: string } | null {
  let found = FIXED[`${day.getMonth() + 1}-${day.getDate()}`];
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' }).formatToParts(day), of = (type: string) => parts.find((part) => part.type === type)?.value;
    // A leap month reads "5bis" and is no feast.
    found = LUNAR[`${of('month')}-${of('day')}`] ?? found;
  } catch { /* No such calendar here: the fixed days remain. */ }
  return found ? { pose: found[0], text: found[1] } : null;
}

/** Something happened in a round or a lesson that the figure may react to. */
export type Reaction = 'right' | 'missed' | 'done';
export const REACT = 'lexis-companion-react';
export function react(what: Reaction): void { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(REACT, { detail: what })); }
