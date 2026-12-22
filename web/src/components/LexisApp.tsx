'use client';
import { useEffect, useRef, useState } from 'react';
import { AppIcon, type IconName } from './AppIcon';
import { ConversationPractice } from './ConversationPractice';
import { DataBackupPanel } from './DataBackupPanel';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import { ThemeControl } from './ThemeControl';
import { LookupProvider } from './lookup/LookupLayer';
import { useKeyboardOpen, useOverview } from './app/hooks';
import { tabOf, useRouter, type Route, type Tab } from './app/router';
import { ACTIVITY_LABELS } from './practice/activities';
import { ActivityScreen } from './screens/ActivityScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { AboutScreen, EvidenceScreen, MeScreen, PlanScreen } from './screens/MeScreens';
import { MistakesScreen } from './screens/MistakesScreen';
import { PracticeHub } from './screens/PracticeHub';
import { BuiltInReader, PersonalReader } from './screens/ReaderScreen';
import { ReadingScreen } from './screens/ReadingScreen';
import { TodayScreen } from './screens/TodayScreen';
import { WordSession } from './session/WordSession';
import { useWordSession } from './session/useWordSession';
import { topUpWords } from '@/lib/word-top-up';

const TABS: Array<{ id: Tab; label: string; icon: IconName }> = [
  { id: 'today', label: '今日', icon: 'home' },
  { id: 'practice', label: '练习', icon: 'cards' },
  { id: 'reading', label: '阅读', icon: 'book' },
  { id: 'library', label: '词库', icon: 'library' },
  { id: 'me', label: '我的', icon: 'user' },
];

function titleOf(route: Route): string {
  switch (route.name) {
    case 'practice': return '练习';
    case 'reading': case 'reader': return '阅读';
    case 'library': return '词库';
    case 'me': return '我的';
    case 'activity': return ACTIVITY_LABELS[route.activity];
    case 'conversation': return '情景对话';
    case 'mistakes': return ACTIVITY_LABELS.mistake;
    case 'plan': return '学习计划';
    case 'evidence': return '学习证据';
    case 'models': return 'AI 模型';
    case 'data': return '数据备份';
    case 'about': return '学习说明';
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
  // Runs behind the round, never in front of it: new words are for the next one unless this round is empty.
  const roundReady = inSession && !session.loading && session.settled;
  const roundEmpty = useRef(false);
  roundEmpty.current = session.total === 0;
  useEffect(() => {
    if (!roundReady) return;
    topUpWords().then((words) => {
      if (!words.length) return;
      refreshCounts();
      if (roundEmpty.current) session.refreshQueue();
    }).catch(() => { /* Optional and retried tomorrow; practice goes on with the words already here. */ });
  }, [roundReady]);
  const isTabRoot = TABS.some((tab) => tab.id === route.name);

  return <main className={`app-shell ${keyboardOpen ? 'keyboard-open' : ''} ${inSession ? 'in-session' : ''}`}>
    <LookupProvider routeKey={JSON.stringify(route)} onOpenAiSettings={openAiSettings} onLibraryChanged={refreshCounts}>
    <ThemeControl hidden />
    {inSession ? null : <header data-no-lookup="" className={`top-bar ${route.name === 'today' ? 'home' : ''}`}>
      {route.name === 'today' ? <>
        <div className="brand"><span className="brand-mark" aria-hidden="true">L</span><span>Lexis</span></div>
        <span className="top-date">{todayLabel}</span>
      </> : <>
        {isTabRoot ? null : <button className="icon-button" aria-label="返回" onClick={router.back}><AppIcon name="back" /></button>}
        <h1>{titleOf(route)}</h1>
      </>}
    </header>}
    {!inSession && session.error ? <div className="error" role="alert">{session.error}</div> : null}

    {route.name === 'today' ? <TodayScreen session={session} overview={overview} router={router} /> : null}
    {route.name === 'session' ? <WordSession session={session} onExit={router.back} onOpenLibrary={() => router.switchTab('library')} /> : null}
    {route.name === 'practice' ? <PracticeHub session={session} overview={overview} router={router} /> : null}
    {route.name === 'activity' ? <ActivityScreen key={route.activity} activity={route.activity} onSaved={refreshCounts} /> : null}
    {route.name === 'conversation' ? <ConversationPractice onOpenAiSettings={openAiSettings} /> : null}
    {route.name === 'mistakes' ? <MistakesScreen onChanged={refreshCounts} /> : null}
    {route.name === 'reading' ? <ReadingScreen onOpen={(source, id) => router.push({ name: 'reader', source, id })} onOpenAiSettings={openAiSettings} /> : null}
    {route.name === 'reader' && route.source === 'builtin' ? <BuiltInReader key={route.id} id={route.id} /> : null}
    {route.name === 'reader' && route.source === 'personal' ? <PersonalReader key={route.id} id={route.id} onSaved={refreshCounts} /> : null}
    {route.name === 'library' ? <LibraryScreen initialSection={route.section} onChanged={() => { session.refreshQueue(); refreshCounts(); }} onOpenAiSettings={openAiSettings} /> : null}
    {route.name === 'me' ? <MeScreen overview={overview} router={router} /> : null}
    {route.name === 'plan' ? <PlanScreen onChanged={(minutes) => { session.refreshQueue(minutes); refreshCounts(); }} /> : null}
    {route.name === 'evidence' ? <EvidenceScreen /> : null}
    {route.name === 'about' ? <AboutScreen /> : null}
    {route.name === 'models' ? <ModelSettingsPanel /> : null}
    {route.name === 'data' ? <DataBackupPanel disabled={session.busy} onRestore={() => window.location.reload()} /> : null}

    {inSession ? null : <nav className="bottom-nav" aria-label="主导航">{TABS.map((tab) => {
      const active = tabOf(route) === tab.id;
      return <button key={tab.id} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => router.switchTab(tab.id)}>
        <span className="nav-pill"><AppIcon name={tab.icon} /></span><span>{tab.label}</span>
      </button>;
    })}</nav>}
    </LookupProvider>
  </main>;
}
