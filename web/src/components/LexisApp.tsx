'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  createMistake,
  explainReadingSelection,
  getAgentPlan,
  getEvidence,
  getLearningQueue,
  getMistakes,
  getReadingPassages,
  getWeeklyReview,
  recordAttempt,
  reviewWord,
  submitReadingRetelling,
} from '@/lib/api';
import { maskAnswer } from '@/lib/local-content';
import { DataBackupPanel } from './DataBackupPanel';
import { ModelSettingsPanel } from './ModelSettingsPanel';
import { AiAssistantPanel } from './AiAssistantPanel';
import { AppIcon, type IconName } from './AppIcon';
import { MistakeNotebook } from './MistakeNotebook';
import { ThemeControl } from './ThemeControl';
import { LearningHub } from './LearningHub';
import { ReadingCollection } from './ReadingCollection';
import { getLearningHub } from '@/lib/learning-hub';
import { OfflineWebControl } from './OfflineWebControl';
import { ReminderControl } from './ReminderControl';
import { InteractiveReading } from './InteractiveReading';
import { planVocabulary } from '@/lib/learning-agents';
import { useActiveClock } from './useActiveClock';
import { loadModelConfig } from '@/lib/model-connection';
import type {
  AgentPlan,
  EvidenceSummary,
  LearningQueue,
  LearningQueueItem,
  MistakeRecord,
  Rating,
  ReadingAnswer,
  ReadingPassage,
  ReviewResult,
  TaskType,
} from '@/lib/types';

type View = 'dashboard' | 'words' | 'reading' | 'mistakes' | 'agents' | 'data' | 'models' | 'my' | 'library' | 'plan' | 'practice' | 'evidence';

const tabs: Array<{ id: View; label: string; icon: IconName }> = [
  { id: 'dashboard', label: '今日', icon: 'home' },
  { id: 'words', label: '练习', icon: 'cards' },
  { id: 'reading', label: '阅读', icon: 'book' },
  { id: 'mistakes', label: '错题', icon: 'note' },
  { id: 'my', label: '我的', icon: 'user' },
];
const pageTitles: Partial<Record<View, string>> = { words: '专注练习', reading: '阅读时光', mistakes: '错题本', my: '我的学习', data: '数据备份', models: 'AI 模型', agents: '学习说明', library: '词书与记忆', plan: '学习计划', practice: '多技能练习', evidence: '学习证据' };

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(value));
}

function taskLabel(task: TaskType) {
  return task === 'meaning_to_form' ? '意义 → 词形' : task === 'form_to_meaning' ? '词形 → 意义' : '搭配迁移';
}

export function LexisApp() {
  const [view, setView] = useState<View>('dashboard');
  const [readingMode, setReadingMode] = useState<'built-in'|'personal'>('personal');
  const [planning, setPlanning] = useState(false);
  const [planningMessage, setPlanningMessage] = useState('');
  const plannedSessions = useRef(new Set<string>());
  const [queue, setQueue] = useState<LearningQueue | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [passages, setPassages] = useState<ReadingPassage[]>([]);
  const [readingAnswer, setReadingAnswer] = useState<ReadingAnswer | null>(null);
  const [readingRetelling, setReadingRetelling] = useState('');
  const [readingRetellingSaved, setReadingRetellingSaved] = useState(false);
  const [readingRetellingPending, setReadingRetellingPending] = useState(false);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [weeklyReview, setWeeklyReview] = useState<Awaited<ReturnType<typeof getWeeklyReview>> | null>(null);
  const [agentPlan, setAgentPlan] = useState<AgentPlan | null>(null);
  const [evidence, setEvidence] = useState<EvidenceSummary[]>([]);
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null);
  const [completedReconstruction, setCompletedReconstruction] = useState<string | null>(null);
  const [reviewPending, setReviewPending] = useState(false);
  const [reconstructionPending, setReconstructionPending] = useState(false);
  const [recallResponse, setRecallResponse] = useState('');
  const [frozenRecall, setFrozenRecall] = useState<string | null>(null);
  const [frozenConfidence, setFrozenConfidence] = useState<number | null>(null);
  const [reconstructionResponse, setReconstructionResponse] = useState('');
  const [confidence, setConfidence] = useState(3);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const activeTaskRef = useRef('');
  const reviewRequestRef = useRef(false);
  const reconstructionRequestRef = useRef(false);
  const queueRequestRef = useRef(0);
  const readingRequestRef = useRef(0);
  const readingSaveRef = useRef(false);
  const [savedReviews, setSavedReviews] = useState<Record<string, ReviewResult>>({});
  const [completedTasks, setCompletedTasks] = useState<Set<string>>(new Set());

  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [queueLoading, setQueueLoading] = useState(true);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const attemptStarted = useRef(Date.now());
  function navigate(next: View) {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  useEffect(() => {
    const viewport = window.visualViewport;
    let fullHeight = window.innerHeight;
    const update = () => {
      const editing = document.activeElement instanceof HTMLTextAreaElement || (document.activeElement instanceof HTMLInputElement && !['checkbox', 'file'].includes(document.activeElement.type));
      const height = viewport?.height ?? window.innerHeight;
      if (!editing && height >= fullHeight - 120) fullHeight = window.innerHeight;
      setKeyboardOpen(editing && fullHeight - height > 120);
    };
    viewport?.addEventListener('resize', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => { viewport?.removeEventListener('resize', update); window.removeEventListener('resize', update); document.removeEventListener('focusin', update); document.removeEventListener('focusout', update); };
  }, []);
  useEffect(() => {
    const request = ++queueRequestRef.current;
    startTransition(() => {
      Promise.all([
        getLearningHub().then(hub => getLearningQueue(Math.max(10, Math.min(90, hub.extension.profile.dailyMinutes)))),
        getReadingPassages(),
        getMistakes(),
        getWeeklyReview(),
        getAgentPlan(),
        getEvidence(),
      ])
        .then(([nextQueue, nextPassages, nextMistakes, nextReview, nextPlan, nextEvidence]) => {
          if (request !== queueRequestRef.current) return;
          setQueue(nextQueue);
          setPassages(nextPassages);
          setMistakes(nextMistakes);
          setWeeklyReview(nextReview);
          setAgentPlan(nextPlan);
          setEvidence(nextEvidence);
          setError(null);
        })
        .catch((reason) => { if (request === queueRequestRef.current) setError(reason instanceof Error ? reason.message : '读取本机学习数据失败，请重试。'); })
        .finally(() => { if (request === queueRequestRef.current) setQueueLoading(false); });
    });
    return () => { queueRequestRef.current += 1; };
  }, []);

  const currentItem = queue?.items[selectedIndex] ?? null;
  const taskKey = currentItem ? `${queue?.session_id}:${selectedIndex}:${currentItem.card.word}:${currentItem.task_type}` : '';
  activeTaskRef.current = taskKey;
  const recallClock=useActiveClock(taskKey,view==='words'&&!revealed&&!planning);
  const activePassage = passages[0] ?? null;
  const dueCount = queue?.items.filter((item) => item.status === 'review').length ?? 0;
  const newCount = queue?.items.filter((item) => item.status === 'new').length ?? 0;
  const objectiveCount = evidence.reduce((sum, item) => sum + item.objective_attempts, 0);
  useEffect(() => {
    if(view!=='words'||!queue||!queue.items.length||plannedSessions.current.has(queue.session_id))return;
    const current=queue;plannedSessions.current.add(current.session_id);let cancelled=false;
    setPlanning(true);setPlanningMessage('正在检查背词规划…');
    (async()=>{try{const config=await loadModelConfig();if(cancelled)return;
      if(!config.enabled){setPlanningMessage('AI 未启用：当前使用离线备用顺序。开启 AI 后可重新规划。');return;}
      setPlanningMessage('背词规划 Agent 正在结合词族、主题与回忆记录编排…');
      const next=await planVocabulary(current);if(cancelled)return;
      plannedSessions.current.add(next.session_id);setQueue(next);setSelectedIndex(0);setPlanningMessage(next.next_trigger);
    }catch(e){if(!cancelled)setPlanningMessage('Agent 规划暂不可用，保留离线顺序。'+(e instanceof Error?e.message:''));}
    finally{if(!cancelled)setPlanning(false);}})();
    return()=>{cancelled=true;setPlanning(false);};
  },[view,queue?.session_id]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setRevealed(Boolean(savedReviews[taskKey]));
    setRecallResponse(savedReviews[taskKey]?.progress.recall_response ?? '');
    setReconstructionResponse('');
    setConfidence(savedReviews[taskKey]?.progress.confidence ?? 3);
    setReviewResult(savedReviews[taskKey] ?? null);
    setCompletedReconstruction(completedTasks.has(taskKey) ? taskKey : null);
    setFrozenRecall(null);
    setFrozenConfidence(null);
    setHintsUsed(0); setShowHint(false); attemptStarted.current = Date.now();
  }, [taskKey]);

  const sortedMistakes = useMemo(
    () => [...mistakes].sort((left, right) => right.created_at.localeCompare(left.created_at)),
    [mistakes],
  );

  function refreshQueue(duration: number) {
    if (reviewRequestRef.current || reconstructionRequestRef.current) return;
    const request = ++queueRequestRef.current;
    setQueueLoading(true);
    startTransition(() => {
      getLearningQueue(duration)
        .then((nextQueue) => {
          if (request !== queueRequestRef.current) return;
          setQueue(nextQueue);
          setSelectedIndex(0);
          setError(null);
        })
        .catch((reason) => setError(reason instanceof Error ? reason.message : '读取本机队列失败。'))
        .finally(() => { if (request === queueRequestRef.current) setQueueLoading(false); });
    });
  }

  function submitReview(rating: Rating) {
    if (!currentItem || !revealed || reviewResult || reviewRequestRef.current || reconstructionRequestRef.current) return;
    reviewRequestRef.current = true;
    setReviewPending(true);
    const owner = taskKey;
    const item = currentItem;
    const answer = frozenRecall ?? recallResponse.trim();
    const confidenceAtReveal = frozenConfidence ?? confidence;
    reviewWord(item.card.word, rating, {
        task_type: item.task_type,
        expected_reviews: item.expected_reviews,
        expected_epoch: item.expected_epoch,
        recall_response: answer || undefined,
        confidence: confidenceAtReveal,
        hints_used: hintsUsed,
        latency_ms: recallClock.elapsed(),
      })
        .then((result) => {
          setSavedReviews((saved) => ({ ...saved, [owner]: result }));
          if (activeTaskRef.current === owner) setReviewResult(result);
          return getEvidence();
        })
        .then(setEvidence)
        .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '提交复习结果失败。'))
        .finally(() => {
          reviewRequestRef.current = false;
          setReviewPending(false);
        });
  }

  async function continueAfterReconstruction() {
    if (!currentItem || !reviewResult || reconstructionRequestRef.current) return;
    if (completedReconstruction === taskKey) {
      setSelectedIndex((index) => index + 1);
      return;
    }
    if (!reconstructionResponse.trim()) return;
    reconstructionRequestRef.current = true;
    setReconstructionPending(true);
    const owner = taskKey;
    try {
      await recordAttempt({
        word: currentItem.card.word,
        task_type: "collocation",
        response: reconstructionResponse.trim(),
        phase: 'reconstruction',
      });
      setCompletedReconstruction(owner);
      setCompletedTasks((tasks) => new Set(tasks).add(owner));
      if (activeTaskRef.current === owner) {
        setSelectedIndex((index) => index + 1);
      }
      setEvidence(await getEvidence());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存重建任务失败。");
    } finally {
      reconstructionRequestRef.current = false;
      setReconstructionPending(false);
    }
  }
  function explainSelection(text: string) {
    if (!activePassage || readingSaveRef.current) return;
    const selected = text.trim();
    if (!selected) return;
    setReadingRetelling('');
    setReadingRetellingSaved(false);
    setReadingAnswer(null);
    const request = ++readingRequestRef.current;
    startTransition(() => {
      explainReadingSelection(activePassage.id, selected, '请解释这段，并给出一个需要主动复述的迁移任务。')
        .then((answer) => { if (request === readingRequestRef.current) { setReadingAnswer(answer); window.scrollTo({ top: 0, behavior: 'instant' }); } })
        .catch(() => setError('阅读解释失败。'));
    });
  }

  async function saveReadingRetelling() {
    if (!activePassage || !readingAnswer || !readingRetelling.trim() || readingSaveRef.current || readingRetellingSaved) return;
    readingSaveRef.current = true;
    setReadingRetellingPending(true);
    try {
      await submitReadingRetelling({
        passage_id: activePassage.id,
        selected_text: readingAnswer.selected_text,
        response: readingRetelling.trim(),
      });
      setReadingRetellingSaved(true);
      setEvidence(await getEvidence());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存复述失败。');
    } finally {
      readingSaveRef.current = false;
      setReadingRetellingPending(false);
    }
  }


  return (
    <main className={`app-shell ${keyboardOpen ? 'keyboard-open' : ''}`}>
      <ThemeControl hidden />
      <header className={`app-header ${view === 'dashboard' ? '' : 'compact'}`}>
        <div><div className="brand"><span className="brand-mark" aria-hidden="true">L</span>lexis<span style={{ color: '#8ba06b' }}>.</span></div><div className="header-caption">A little practice, every day</div></div>
        <button className="icon-button" aria-label="打开 AI 设置" onClick={() => navigate('models')}><AppIcon name="settings" /></button>
      </header>
      {view !== 'dashboard' ? <div className="page-header">
        {['data', 'models', 'agents', 'library', 'plan', 'practice', 'evidence'].includes(view) ? <button className="icon-button" aria-label="返回我的" onClick={() => navigate('my')}><AppIcon name="back" /></button> : null}
        <h1>{pageTitles[view]}</h1>
      </div> : null}
      {error ? <div className="error">{error}</div> : null}
      {isPending ? <p className="loading" role="status">正在更新…</p> : null}

      {view === 'dashboard' ? (
        <Dashboard
          dueCount={dueCount}
          newCount={newCount}
          evidenceCount={objectiveCount}
          mistakeCount={mistakes.length}
          queue={queue}
          weeklyReview={weeklyReview}
          onStartWords={() => navigate('words')}
          loading={queueLoading}
          onStartReading={() => navigate('reading')}
        />
      ) : null}

      {view === 'words' ? <div className="practice-links"><button className="text-button" onClick={() => navigate('library')}>词书与记忆 ↗</button><button className="text-button" onClick={() => navigate('practice')}>听写 / 写作 / 复测 ↗</button></div> : null}
      {view === 'words' && queueLoading ? <p className="loading" role="status">正在准备练习…</p> : null}
      {view === 'words' && planningMessage ? <details className="fold planning-status"><summary>{planning?'Agent 正在编排…':planningMessage.startsWith('Agent 已编排')?'Agent 已安排顺序':'当前使用离线备用顺序'}</summary><div><p>{planningMessage}</p>{!planning?<button className="text-button" onClick={()=>{if(queue){plannedSessions.current.delete(queue.session_id);setQueue({...queue,session_id:crypto.randomUUID()});}}}>重新让 Agent 规划</button>:null}</div></details> : null}
      {view === 'words' && planning ? <p className="loading">正在准备学习顺序…</p> : null}
      {view === 'words' && !queueLoading && !planning ? (
        <WordLab
          queue={queue}
          currentItem={currentItem}
          hintVisible={showHint}
          onHint={() => { if (!revealed) { setShowHint(true); setHintsUsed(1); } }}
          selectedIndex={selectedIndex}
          reviewResult={reviewResult}
          recallResponse={recallResponse}
          confidence={confidence}
          revealed={revealed}
          reviewPending={reviewPending}
          reconstructionPending={reconstructionPending}
          completedReconstruction={completedReconstruction === taskKey}
          onRecallResponse={setRecallResponse}
          onConfidence={setConfidence}
          onReveal={() => {
            if (reviewRequestRef.current || reconstructionRequestRef.current || revealed) return;
            setFrozenRecall(recallResponse.trim());
            recallClock.pause();
            setFrozenConfidence(confidence);
            setRevealed(true);
          }}
          onSelect={(index) => {
            if (!reviewRequestRef.current && !reconstructionRequestRef.current) setSelectedIndex(index);
          }}
          onReview={submitReview}
          reconstructionResponse={reconstructionResponse}
          onReconstructionResponse={setReconstructionResponse}
          onNext={continueAfterReconstruction}
          onRefresh={refreshQueue}
        />
      ) : null}

      {view === 'reading' && !readingAnswer ? <div className="segmented" role="group" aria-label="阅读材料"><button aria-pressed={readingMode==='built-in'} onClick={()=>setReadingMode('built-in')}>内置文章</button><button aria-pressed={readingMode==='personal'} onClick={()=>setReadingMode('personal')}>我的材料</button></div> : null}
      {view === 'reading' && readingMode==='built-in' ? <ReadingLab onBack={() => { setReadingAnswer(null); window.scrollTo({ top: 0, behavior: 'instant' }); }} passage={activePassage} answer={readingAnswer} onExplain={explainSelection} retelling={readingRetelling} onRetelling={setReadingRetelling} retellingSaved={readingRetellingSaved} retellingPending={readingRetellingPending} onSaveRetelling={saveReadingRetelling} /> : null}
      {view === 'mistakes' ? <MistakeNotebook mistakes={sortedMistakes} onSave={async (payload) => { const mistake = await createMistake(payload); setMistakes((items) => [mistake, ...items]); setWeeklyReview(await getWeeklyReview()); }} /> : null}
      {view === 'reading' && readingMode==='personal' ? <ReadingCollection /> : null}
      {view === 'my' ? <section className="stack">
        <div className="profile-card"><div className="avatar"><AppIcon name="user" size={30} /></div><div><h2>每一点练习，都算数。</h2><p>{objectiveCount} 条练习记录 · {mistakes.length} 条错题</p></div></div>
        <div className="menu-group">
          {([{ id: 'library', icon: 'book', title: '词书与记忆', detail: '导入词书、核对来源、个人记忆钩子' }, { id: 'plan', icon: 'clock', title: '学习计划', detail: '目标、每日新词与研究导出同意' }, { id: 'practice', icon: 'cards', title: '多技能练习', detail: '听写、写作、跟读与延迟复测' }, { id: 'evidence', icon: 'note', title: '学习证据', detail: '1 / 7 / 30 日复测与四类练习' }, { id: 'models', icon: 'spark', title: 'AI 模型', detail: '主模型、轻量模型与任务分配' }, { id: 'data', icon: 'backup', title: '数据备份', detail: '保存记录，换手机也能继续' }, { id: 'agents', icon: 'book', title: '学习说明', detail: '了解回忆、反馈与间隔复习' }] as const).map((item) => <button className="menu-row" key={item.id} onClick={() => navigate(item.id)} aria-label={item.title}><AppIcon name={item.icon} /><span><strong>{item.title}</strong><small>{item.detail}</small></span><AppIcon name="chevron" /></button>)}
        </div>
        <ThemeControl /><ReminderControl /><OfflineWebControl /><div className="content-note"><AppIcon name="shield" size={17} /><span>学习记录保存在这台设备</span></div>
        <p className="bottom-caption">LEXIS · 给英语一点日常空间<br />12 个初始词 · 可加载 1000 词候选包与自选材料</p>
      </section> : null}
      {(['library','plan','practice','evidence'] as string[]).includes(view) ? <LearningHub mode={view as 'library'|'plan'|'practice'|'evidence'} onChanged={() => { getEvidence().then(setEvidence).catch(()=>setError('统计暂时未刷新。')); if(view==='plan'||view==='library') refreshQueue(30); }} /> : null}
      {view === 'agents' ? <AgentTools plan={agentPlan} /> : null}
      {view === 'models' ? <ModelSettingsPanel /> : null}
      {view === 'data' ? <DataBackupPanel disabled={reviewPending || reconstructionPending || readingRetellingPending} onRestore={() => window.location.reload()} /> : null}
      <nav className="bottom-nav" aria-label="主导航">{tabs.map((tab) => {
        const active = tab.id === view || (tab.id === 'my' && ['models', 'data', 'agents', 'library', 'plan', 'practice', 'evidence'].includes(view));
        return <button key={tab.id} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => navigate(tab.id)}><AppIcon name={tab.icon} /><span>{tab.label}</span></button>;
      })}</nav>
    </main>
  );
}

function Dashboard(props: {
  dueCount: number; newCount: number; evidenceCount: number; mistakeCount: number;
  queue: LearningQueue | null; weeklyReview: Awaited<ReturnType<typeof getWeeklyReview>> | null;
  onStartWords: () => void; onStartReading: () => void; loading: boolean;
}) {
  const total = props.queue?.items.length ?? 0;
  return <section>
    <div className="greeting"><span className="eyebrow">{new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date())}</span><h1>把英语，慢慢变成日常。</h1><p>从一次小小的回忆开始。</p></div>
    <div className="daily-card"><div className="daily-card-top"><div><span className="eyebrow">YOUR DAILY PRACTICE</span><h2>{total ? '回忆一下，再用一次。' : '留一点时间给英语。'}</h2><p>{props.loading ? '正在准备今日练习' : total ? `本轮 ${total} 个目标 · 回忆 / 反馈 / 新句` : '当前没有到期任务，读一小段也很好'}</p></div><div className="orbit" aria-hidden="true"><span><AppIcon name="cards" size={34} /></span></div></div>
      <button className="primary-button" aria-label="开始主动回忆" disabled={props.loading || !props.queue} onClick={props.onStartWords}><span>{props.loading ? '准备中…' : '开始练习'}</span><AppIcon name="arrow" /></button>
    </div>
    <div className="metric-grid"><div className="metric"><strong>{props.dueCount}</strong><span>本轮待复习</span></div><div className="metric"><strong>{props.newCount}</strong><span>本轮新目标</span></div><div className="metric"><strong>{props.evidenceCount}</strong><span>累计练习记录</span></div></div>
    <div className="section-head"><h2>换个语境，读一读</h2><button className="text-button" onClick={props.onStartReading}>去阅读 ↗</button></div>
    <button className="reading-preview" aria-label="进入迁移阅读" onClick={props.onStartReading}><span className="book-art"><AppIcon name="book" size={32} /></span><span><span className="eyebrow">AI READING · 主题阅读</span><h3>用正在学的词，<br />读一篇新故事</h3><small>Agent 创作 · 点词解释 · 理解与迁移</small></span><AppIcon name="chevron" size={17} /></button>
    <div className="content-note"><AppIcon name="shield" size={16} /><span>本地练习可离线使用 · 内容仍为演示词库</span></div>
  </section>;
}

function WordLab(props: {
  hintVisible: boolean;
  onHint: () => void;
  queue: LearningQueue | null;
  currentItem: LearningQueueItem | null;
  selectedIndex: number;
  reviewResult: ReviewResult | null;
  recallResponse: string;
  confidence: number;
  revealed: boolean;
  reviewPending: boolean;
  reconstructionPending: boolean;
  completedReconstruction: boolean;
  onRecallResponse: (value: string) => void;
  onConfidence: (value: number) => void;
  onReveal: () => void;
  onSelect: (index: number) => void;
  onReview: (rating: Rating) => void;
  reconstructionResponse: string;
  onReconstructionResponse: (value: string) => void;
  onNext: () => void;
  onRefresh: (duration: number) => void;
}) {
  const card = props.currentItem?.card;
  const task = props.currentItem?.task_type ?? 'meaning_to_form';
  const total = props.queue?.items.length ?? 0;
  const completed = !props.currentItem;
  return <section className="word-lab">
    <div><div className="session-top"><span>{completed ? '本轮完成' : `第 ${props.selectedIndex + 1} / ${total} 项`}</span><span>{completed ? '做得不错' : taskLabel(task)}</span></div><div className="session-progress" role="progressbar" aria-label="本轮进度" aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(props.selectedIndex, total)}><span style={{ width: `${total ? Math.min(props.selectedIndex, total) / total * 100 : 0}%` }} /></div></div>
    <article className="word-card">
      {card ? <>
        <div className="badge-row"><span className="badge">{props.currentItem?.status === 'review' ? '复习' : '新目标'}</span><span className="badge">{taskLabel(task)}</span></div>
        <div className="word-title"><h2>{props.revealed || task === 'form_to_meaning' || task === 'collocation' ? card.word : '这个词，怎么说？'}</h2>{props.revealed || task === 'form_to_meaning' ? <span>{card.phonetic}</span> : null}</div>
        {!props.revealed ? <><p className="task-question">{task === 'form_to_meaning' ? '回忆它的意思。' : task === 'collocation' ? '用它写一句自己的话。' : card.meaning_zh}</p>{task === 'meaning_to_form' ? <p className="sentence-clue">{maskAnswer(card)}</p> : null}<p className="task-instruction">先试着回答，不确定也没关系。</p></> : null}
        <label>{props.revealed ? '你的回忆' : task === 'form_to_meaning' ? '写下词义' : task === 'collocation' ? '写一个新句子' : '写下你想到的词'}<textarea rows={2} maxLength={500} disabled={props.revealed} value={props.recallResponse} onChange={(event) => props.onRecallResponse(event.target.value)} placeholder={task === 'form_to_meaning' ? '用简短中文写出意思…' : task === 'collocation' ? 'Try a sentence of your own…' : 'Type your answer…'} /></label>
        {!props.revealed ? <div><button className="text-button" onClick={props.onHint} disabled={props.hintVisible}>需要一点提示？</button>{props.hintVisible ? <div className="hook-box">首字母：{card.word[0]} · 共 {card.word.length} 个字母。提示后的正确回答会与无提示回忆分开记录。</div> : null}</div> : null}
        {!props.revealed ? <><label className="confidence-row">有多确定？<select value={props.confidence} onChange={(event) => props.onConfidence(Number(event.target.value))}><option value={1}>完全不确定</option><option value={2}>有一点印象</option><option value={3}>不太确定</option><option value={4}>比较确定</option><option value={5}>非常确定</option></select></label><button className="primary-button full-width" aria-label="显示答案并进入反馈" onClick={props.onReveal}>看看参考答案</button></> : null}
        {props.revealed ? <div className="answer-details"><div className="hook-box"><strong>{card.meaning_zh}</strong><p>{card.example}</p></div><div className="badge-row">{card.collocations.map((item) => <span className="badge" key={item}>{item}</span>)}</div>
          <details className="fold"><summary>换一种方式记住它</summary><div className="stack"><p>词族：{card.family.join(' · ') || '暂无'}</p><p>构词线索：{card.roots.join(' · ') || '暂无'}（来源仍需核对）</p><p>{card.memory_hooks.join('；')}</p><p>想一个属于你的场景，用它描述一次经历；可在“词书与记忆”中保存联想。</p></div></details>
          {!props.reviewResult ? <><p className="task-instruction">这次回忆，感觉如何？</p><div className="rating-grid">{([{ id: 'again', text: '没想起来' }, { id: 'hard', text: '有点吃力' }, { id: 'good', text: '还算顺利' }, { id: 'easy', text: '很轻松' }] as const).map((item) => <button className="rating-button" key={item.id} disabled={props.reviewPending} onClick={() => props.onReview(item.id)}>{item.text}</button>)}</div></> : null}
        </div> : null}
        {props.reviewResult ? <div className="feedback-block"><strong>{props.reviewResult.correctness === 'correct' ? '这次校验通过，再用一次。' : props.reviewResult.correctness === 'incorrect' ? '对照答案，再练一次。' : '回答已记录，试着用一用。'}</strong><p className="task-instruction">本次回答已保存。下次复习：{props.reviewResult.next_interval_days === 0 ? '今天' : `${props.reviewResult.next_interval_days} 天后`}。</p><div className="hook-box"><label>用 {card.word} 写一个新句子<textarea rows={3} maxLength={500} disabled={props.reconstructionPending || props.completedReconstruction} value={props.reconstructionResponse} onChange={(event) => props.onReconstructionResponse(event.target.value)} placeholder={props.completedReconstruction ? '这项重建已完成，可直接继续。' : '把它用到自己的生活里…'} /></label><button className="primary-button full-width" aria-label="保存重建并进入下一项" disabled={props.reconstructionPending || (!props.completedReconstruction && !props.reconstructionResponse.trim())} onClick={props.onNext}>{props.reconstructionPending ? '保存中…' : props.completedReconstruction ? '继续下一项' : '保存，继续'}</button></div></div> : null}
      </> : <div className="empty-state"><AppIcon name="check" /><h2>本轮练习完成</h2><p>记录已保存。休息一下，<br />或继续探索新的目标。</p><button className="primary-button" onClick={() => props.onRefresh(30)}>查看下一批任务</button></div>}
    </article>
    <details className="fold"><summary>本轮练习与时长<span>{total} 项</span></summary><div><div className="duration-options">{[15, 30, 60].map((duration) => <button className="secondary-button" key={duration} disabled={props.reviewPending || props.reconstructionPending} onClick={() => props.onRefresh(duration)}>{duration} 分钟</button>)}</div><div className="queue-list">{props.queue?.items.map((item, index) => <button className={`queue-item ${index === props.selectedIndex ? 'active' : ''}`} key={index} disabled={props.reviewPending || props.reconstructionPending} onClick={() => props.onSelect(index)}><strong>目标 {index + 1}</strong><br /><small>{taskLabel(item.task_type)}</small></button>)}</div></div></details>
    {props.currentItem?<details className="fold"><summary>为什么现在练这个词？</summary><div className="stack"><p>{props.currentItem.reason}</p><p>{props.currentItem.relation_to_previous}</p></div></details>:null}
    <p className="task-instruction">内置演示内容尚未独立审核；参考反馈不代表掌握程度。</p>
  </section>;
}

function ReadingLab(props: { passage: ReadingPassage | null; answer: ReadingAnswer | null; onExplain: (text: string) => void; onBack: () => void; retelling: string; onRetelling: (value: string) => void; retellingSaved: boolean; retellingPending: boolean; onSaveRetelling: () => void }) {
  if (!props.passage) return <section className="panel empty-state"><AppIcon name="book" /><p>正在准备阅读材料…</p></section>;
  if (props.answer) return <section className="reader-layout">
    <button className="text-button reader-back" onClick={props.onBack}>← 返回文章</button>
    <div className="panel stack"><span className="eyebrow">CLOSE READING · 选句精读</span><p className="selected-quote">{props.answer.selected_text}</p><p>{props.answer.explanation_zh}</p><div className="badge-row">{props.answer.useful_patterns.map((pattern) => <span className="badge" key={pattern}>{pattern}</span>)}</div></div>
    <div className="panel stack"><h2>换成你自己的表达</h2><p>保留原意，试着用自己的英语复述。</p><label>你的复述<textarea rows={4} maxLength={500} disabled={props.retellingSaved || props.retellingPending} value={props.retelling} onChange={(event) => props.onRetelling(event.target.value)} placeholder="In my own words…" /></label><button className="primary-button" disabled={!props.retelling.trim() || props.retellingSaved || props.retellingPending} onClick={props.onSaveRetelling}>{props.retellingSaved ? '复述已保存' : props.retellingPending ? '保存中' : '保存复述'}</button></div>
    <details className="fold"><summary>需要翻译或 AI 帮助？</summary><div><AiAssistantPanel key={props.answer.selected_text} selectedText={props.answer.selected_text} /></div></details>
  </section>;
  return <section className="reader-layout"><article className="reader-card reader-text"><span className="eyebrow">TECHNOLOGY · 阅读练习</span><h2>{props.passage.title}</h2><div className="reader-meta"><span>{props.passage.paragraphs.length} 个段落</span><span>点词或点句，结合语境解释</span></div><InteractiveReading text={props.passage.paragraphs.join("\n\n")} /><details className="fold"><summary>离线选句与复述</summary><div>{props.passage.paragraphs.map((paragraph) => <p key={paragraph}>{(paragraph.match(/[^.!?]+[.!?]?/g) ?? []).map((sentence) => <button className="reader-sentence" key={sentence} onClick={() => props.onExplain(sentence.trim())}>{sentence} </button>)}</p>)}</div></details></article><p className="content-note">先完整读一遍，再挑一句练习复述。</p></section>;
}

function AgentTools({ plan }: { plan: AgentPlan | null }) {
  return <section className="grid"><div className="panel full"><span className="kicker">Constrained tutor tools</span><h2>词汇、阅读和练习记录都在本机。</h2></div>{plan?.roles.map((role) => <article className="panel side" key={role.name}><h3>{role.name}</h3><p>{role.responsibility}</p><div className="badge-row">{role.memory_scope.map((item) => <span className="badge" key={item}>{item}</span>)}</div><p><strong>输出：</strong>{role.output}</p></article>)}<div className="panel large"><h3>工作流</h3><ol>{plan?.workflow.map((item) => <li key={item}>{item}</li>)}</ol></div><div className="panel side"><h3>边界</h3><ul>{plan?.vector_memory_policy.map((item) => <li key={item}>{item}</li>)}</ul></div></section>;
}
