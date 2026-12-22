'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { AppIcon, type IconName } from './AppIcon';
import { ConversationPractice } from './ConversationPractice';
import { DataBackupPanel } from './DataBackupPanel';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import { ThemeControl } from './ThemeControl';
import { GlassLens } from './GlassLens';
import { LookupProvider } from './lookup/LookupLayer';
import { useKeyboardOpen, useOverview } from './app/hooks';
import { useLesson } from './app/useLesson';
import { TAB_ROOTS, useRouter, type Route, type Tab } from './app/router';
import { ACTIVITY_LABELS } from './practice/activities';
import { ActivityScreen } from './screens/ActivityScreen';
import { AddWordsScreen, LibraryScreen, ReviewWordsScreen } from './screens/LibraryScreen';
import { MistakesScreen } from './screens/MistakesScreen';
import { AboutScreen } from './screens/AboutScreen';
import { AgentScreen } from './screens/AgentScreen';
import { MaterialScreen } from './screens/MaterialScreen';
import { PlacementTest } from './PlacementTest';
import { PracticeScreen } from './screens/PracticeScreen';
import { BuiltInReader, PersonalReader } from './screens/ReaderScreen';
import { ReadingScreen } from './screens/ReadingScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { HelpScreen, PlanScreen, RecordsScreen, SettingsScreen } from './screens/SettingsScreens';
import { TodayScreen } from './screens/TodayScreen';
import { Welcome, welcomeDismissed } from './screens/Welcome';
import { WordSession } from './session/WordSession';
import { useWordSession } from './session/useWordSession';
import { keepPace, nameTheDay, writeAhead } from '@/lib/day-agent';
import { localDate } from '@/lib/local-content';
import { wordsIn } from '@/lib/lookup';
import { tellReminder } from '@/lib/reminder';
import { reviewWhenDue } from '@/lib/review-trigger';
import { takeShared } from '@/lib/shared-text';
import { topUpWords } from '@/lib/word-top-up';

const TABS: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'today', label: '今天', icon: 'cards' },
  { id: 'reading', label: '阅读', icon: 'book' },
  { id: 'library', label: '词库', icon: 'library' },
];

function titleOf(route: Route): string {
  switch (route.name) {
    case 'today': return '今天';
    case 'practice': return '更多练习';
    case 'reading': return '阅读';
    case 'library': return '词库';
    case 'add-words': return '添加新词';
    case 'review-words': return '确认新词';
    case 'activity': return ACTIVITY_LABELS[route.activity];
    case 'conversation': return '情景对话';
    case 'assistant': return 'Lexis';
    case 'about': return '它眼中的我';
    case 'material': return '自己的文章';
    case 'placement': return '测词汇量';
    case 'mistakes': return ACTIVITY_LABELS.mistake;
    case 'settings': return '设置';
    case 'plan': return '学习计划';
    case 'records': return '学习记录';
    case 'review': return '学习复盘';
    case 'models': return 'AI 设置';
    case 'data': return '数据备份';
    case 'help': return '使用帮助';
    default: return '';
  }
}

/** Client-only, so the static prerender never bakes in the build day. */
function useTodayLabel() {
  const [label, setLabel] = useState('');
  useEffect(() => {
    setLabel(new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }).format(new Date()));
  }, []);
  return label;
}

/** Composition root: picks the screen for the route and owns state that must outlive any one screen. */
export function LexisApp() {
  const router = useRouter();
  const { route } = router;
  const inSession = route.name === 'session';
  const session = useWordSession(inSession);
  const { overview, refreshOverview } = useOverview(route.name);
  const keyboardOpen = useKeyboardOpen();
  const todayLabel = useTodayLabel();
  const openAiSettings = () => router.push({ name: 'models' });
  const refreshCounts = () => { refreshOverview().catch(() => {}); };
  /** A word was added or edited: the waiting round holds old copies, which would be refused as out of date. */
  const refreshWords = () => { session.refreshQueue(); refreshCounts(); };
  // Once enough was learnt, the agent reviews by itself, between rounds. A round already begun keeps its cards; the next one follows the new notes.
  const roundOpen = useRef(false);
  roundOpen.current = inSession || session.index > 0 || session.results.length > 0;
  useEffect(() => {
    if (!overview.reviewReady || inSession) return;
    reviewWhenDue().then((review) => {
      if (!review) return;
      refreshCounts();
      if (!roundOpen.current) session.refreshQueue();
    }).catch(() => { /* Tried again tomorrow, or by hand from its own screen. */ });
  }, [overview.reviewReady, route.name]);
  const isRoot = TAB_ROOTS.includes(route.name);
  const profile = overview.profile;
  const [welcomed, setWelcomed] = useState(false);
  const newcomer = overview.loaded && !welcomed && !overview.records && profile.level === '未诊断' && !profile.interests && !welcomeDismissed();
  const welcoming = route.name === 'today' && newcomer;
  const lesson = useLesson(session, overview, !newcomer, refreshCounts);

  // The agent's own work for the day, behind whatever the learner is doing: keep the pace, fetch words, name the theme.
  const [working, setWorking] = useState('');
  const latest = useRef({ session, lesson });
  latest.current = { session, lesson };
  const agentBusy = useRef(false), agentDay = useRef(''), justConnected = useRef(false);
  const agentDue = overview.loaded && !newcomer && lesson.ready;
  const workOnDay = useCallback(async (now: boolean) => {
    if (agentBusy.current) return;
    agentBusy.current = true;
    // Said out loud only when it takes a while; most days there is nothing to fetch.
    const step = async <T,>(label: string, run: () => Promise<T>): Promise<T | null> => { const timer = setTimeout(() => setWorking(label), 400); try { return await run(); } catch { return null; } finally { clearTimeout(timer); setWorking(''); } };
    try {
      if (await step('', keepPace)) { latest.current.session.refreshQueue(); await refreshOverview(); }
      const words = await step('正在按你的目标挑新词…', () => topUpWords(now));
      if (words?.length) { await latest.current.session.takeNew(); await refreshOverview(); }
      const { session: round, lesson: plan } = latest.current;
      if (round.queue && await step('正在想今天学什么主题…', () => nameTheDay(round.queue!, plan.steps.map(({ kind, minutes }) => ({ kind, minutes }))))) await refreshOverview();
    } catch { /* Optional, and tried again tomorrow. */ } finally { agentBusy.current = false; }
  }, [refreshOverview]);
  useEffect(() => {
    const key = localDate() + overview.aiEnabled;
    if (!agentDue || agentDay.current === key) return;
    agentDay.current = key;
    const now = justConnected.current;
    justConnected.current = false;
    workOnDay(now);
  }, [agentDue, overview.aiEnabled, route.name, workOnDay]);
  // Today's article is written while the learner is on the words it will use.
  const roundReady = inSession && !session.loading && session.settled, readMinutes = lesson.steps.find((step) => step.kind === 'read')?.minutes ?? 4;
  useEffect(() => {
    if (roundReady && overview.aiEnabled && session.queue) writeAhead(session.queue, readMinutes).then((id) => { if (id) refreshCounts(); });
  }, [roundReady, overview.aiEnabled, lesson.byAgent]);
  // The phone's reminder stays quiet on a day that was used, and says what waits.
  useEffect(() => { if (overview.loaded) tellReminder({ studied: overview.recalledToday || overview.done.size > 0, text: overview.dueTomorrow ? `${overview.dueTomorrow} 个词快忘了，花几分钟想一遍。` : '回忆几个词，或读一小段。' }); }, [overview]);

  // Text shared from another app: one or two words are looked up, anything longer becomes material.
  const [lookup, setLookup] = useState<{ word: string; id: number } | null>(null);
  const welcomeOpen = useRef(newcomer);
  welcomeOpen.current = newcomer || !overview.loaded;
  useEffect(() => {
    const receive = async () => {
      if (welcomeOpen.current || document.visibilityState !== 'visible') return;
      const text = await takeShared(), words = wordsIn(text);
      if (!words.length) return;
      if (words.length <= 2 && text.length < 40) setLookup({ word: words.join(' ').split(' ')[0], id: Date.now() }); else router.push({ name: 'material', text });
    };
    receive();
    window.addEventListener('lexis-shared', receive);
    document.addEventListener('visibilitychange', receive);
    return () => { window.removeEventListener('lexis-shared', receive); document.removeEventListener('visibilitychange', receive); };
  }, [overview.loaded, newcomer]);
  // For the few frames before the records are read, show nothing rather than a home page that may turn into the guide.
  // Only the three roots carry the tab bar: every other screen is one thing to do and a way back.
  const undecided = route.name === 'today' && !overview.loaded;
  const showTabs = isRoot && !welcoming && !undecided;
  const tab = Math.max(0, TABS.findIndex((item) => item.id === route.name));
  const lastTab = useRef(tab);
  const travel = useRef('right');
  if (isRoot && lastTab.current !== tab) { travel.current = tab > lastTab.current ? 'right' : 'left'; lastTab.current = tab; }

  const readerContext = { lesson, router, aiEnabled: overview.aiEnabled, onSaved: refreshCounts };
  return <main className={`app-shell ${keyboardOpen ? 'keyboard-open' : ''} ${showTabs ? '' : 'no-tabs'}`}>
    <LookupProvider routeKey={JSON.stringify(route)} onOpenAiSettings={openAiSettings} onLibraryChanged={refreshCounts} request={lookup}>
    <ThemeControl hidden />
    <GlassLens target=".bottom-nav" active={showTabs} />
    {inSession || welcoming || undecided ? null : <header data-no-lookup="" className={`top-bar ${isRoot ? 'root' : ''}`}>
      {isRoot ? null : <button className="icon-button" aria-label="返回" onClick={router.back}><AppIcon name="back" /></button>}
      <div className="top-title">{route.name === 'today' ? <span className="top-date">{todayLabel}{overview.streak ? ` · 连续 ${overview.streak} 天` : ''}</span> : null}<h1>{titleOf(route)}</h1></div>
      {isRoot ? <button className="icon-button" aria-label="设置" onClick={() => router.push({ name: 'settings' })}><AppIcon name="settings" /></button> : null}
    </header>}
    {!inSession && session.error ? <div className="error" role="alert">{session.error}</div> : null}

    <div className="screen" key={route.name}>
    {welcoming ? <Welcome profile={profile} onDone={(minutes, then) => { setWelcomed(true); session.refreshQueue(minutes); refreshCounts(); if (then !== 'home') router.push({ name: then === 'words' ? 'session' : 'models' }); }} />
      : route.name === 'today' ? undecided ? null : <TodayScreen session={session} overview={overview} lesson={lesson} router={router} working={working} onChanged={refreshCounts} /> : null}
    {route.name === 'session' ? <WordSession session={session} lesson={lesson} router={router} aiEnabled={overview.aiEnabled} /> : null}
    {route.name === 'practice' ? <PracticeScreen overview={overview} router={router} /> : null}
    {route.name === 'activity' ? <ActivityScreen key={route.activity} activity={route.activity} onSaved={refreshCounts} aiEnabled={overview.aiEnabled} lesson={lesson} router={router} /> : null}
    {route.name === 'conversation' ? overview.loaded ? <ConversationPractice key={(route.scene ?? '') + (route.about ?? '').length} scene={route.scene} about={route.about} words={[...new Set([...session.newWords, ...overview.metToday])].slice(0, 5)} aiEnabled={overview.aiEnabled} lesson={lesson} router={router} onSaved={refreshCounts} /> : null : null}
    {route.name === 'assistant' && overview.loaded ? <AgentScreen ask={route.ask} session={session} overview={overview} router={router} onChanged={refreshCounts} /> : null}
    {route.name === 'about' ? <AboutScreen router={router} /> : null}
    {route.name === 'material' ? <MaterialScreen key={route.text ?? ''} text={route.text} aiEnabled={overview.aiEnabled} router={router} onChanged={refreshWords} /> : null}
    {route.name === 'placement' ? <PlacementTest level={profile.level} onDone={() => { refreshWords(); router.back(); }} /> : null}
    {route.name === 'mistakes' ? <MistakesScreen onChanged={refreshCounts} aiEnabled={overview.aiEnabled} lesson={lesson} router={router} /> : null}
    {route.name === 'reading' ? <ReadingScreen onOpen={(source, id) => router.push({ name: 'reader', source, id })} onOpenAiSettings={openAiSettings} onAddOwn={() => router.push({ name: 'material' })} /> : null}
    {route.name === 'reader' && route.source === 'builtin' ? <BuiltInReader key={route.id} id={route.id} context={readerContext} /> : null}
    {route.name === 'reader' && route.source === 'personal' ? <PersonalReader key={route.id} id={route.id} context={readerContext} /> : null}
    {route.name === 'library' ? <LibraryScreen router={router} onChanged={refreshWords} /> : null}
    {route.name === 'add-words' ? <AddWordsScreen router={router} onChanged={refreshWords} onOpenAiSettings={openAiSettings} /> : null}
    {route.name === 'review-words' ? <ReviewWordsScreen router={router} onChanged={refreshWords} /> : null}
    {route.name === 'settings' ? <SettingsScreen router={router} /> : null}
    {route.name === 'plan' ? <PlanScreen onChanged={(minutes) => { session.refreshQueue(minutes); refreshCounts(); }} /> : null}
    {route.name === 'records' ? <RecordsScreen /> : null}
    {route.name === 'review' ? <ReviewScreen onOpenAiSettings={openAiSettings} onChanged={() => { refreshCounts(); if (!roundOpen.current) session.refreshQueue(); }} /> : null}
    {route.name === 'help' ? <HelpScreen /> : null}
    {route.name === 'models' ? <ModelSettingsPanel working={working} onHome={router.home} onConnected={() => { justConnected.current = true; agentDay.current = ''; refreshCounts(); }} /> : null}
    {route.name === 'data' ? <DataBackupPanel disabled={session.busy} onRestore={() => window.location.reload()} /> : null}
    </div>

    {showTabs ? <nav className="bottom-nav" aria-label="主导航" style={{ '--tab': tab, '--tabs': TABS.length } as CSSProperties}>
      <span className="nav-lens" data-travel={travel.current} aria-hidden="true" />
      {TABS.map((item) => {
        const active = route.name === item.id;
        return <button key={item.id} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => router.switchTab(item.id)}><AppIcon name={item.icon} /><span>{item.label}</span></button>;
      })}
    </nav> : null}
    </LookupProvider>
  </main>;
}
