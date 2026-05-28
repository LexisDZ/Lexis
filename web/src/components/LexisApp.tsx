'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  createMistake,
  explainReadingSelection,
  getAgentPlan,
  getLearningQueue,
  getMistakes,
  getReadingPassages,
  getWeeklyReview,
  reviewWord,
} from '@/lib/api';
import type {
  AgentPlan,
  LearningQueue,
  LearningQueueItem,
  MistakeRecord,
  Rating,
  ReadingAnswer,
  ReadingPassage,
  ReviewResult,
} from '@/lib/types';

type View = 'dashboard' | 'words' | 'reading' | 'mistakes' | 'agents';

const tabs: Array<{ id: View; label: string }> = [
  { id: 'dashboard', label: '今日档案' },
  { id: 'words', label: '科学背词' },
  { id: 'reading', label: '交互阅读' },
  { id: 'mistakes', label: 'AI 错题本' },
  { id: 'agents', label: 'Agent Team' },
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(value));
}

export function LexisApp() {
  const [view, setView] = useState<View>('dashboard');
  const [queue, setQueue] = useState<LearningQueue | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [passages, setPassages] = useState<ReadingPassage[]>([]);
  const [readingAnswer, setReadingAnswer] = useState<ReadingAnswer | null>(null);
  const [mistakes, setMistakes] = useState<MistakeRecord[]>([]);
  const [weeklyReview, setWeeklyReview] = useState<Awaited<ReturnType<typeof getWeeklyReview>> | null>(null);
  const [agentPlan, setAgentPlan] = useState<AgentPlan | null>(null);
  const [reviewResult, setReviewResult] = useState<ReviewResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    startTransition(() => {
      Promise.all([
        getLearningQueue(30),
        getReadingPassages(),
        getMistakes(),
        getWeeklyReview(),
        getAgentPlan(),
      ])
        .then(([nextQueue, nextPassages, nextMistakes, nextReview, nextPlan]) => {
          setQueue(nextQueue);
          setPassages(nextPassages);
          setMistakes(nextMistakes);
          setWeeklyReview(nextReview);
          setAgentPlan(nextPlan);
          setError(null);
        })
        .catch(() => {
          setError('无法连接后端。请在 backend 目录启动：uvicorn app.main:app --reload');
        });
    });
  }, []);

  const currentItem = queue?.items[selectedIndex] ?? null;
  const activePassage = passages[0] ?? null;
  const dueCount = queue?.items.filter((item) => item.status === 'review').length ?? 0;
  const newCount = queue?.items.filter((item) => item.status === 'new').length ?? 0;
  const hookCount = queue?.items.reduce((sum, item) => sum + item.card.memory_hooks.length, 0) ?? 0;

  const sortedMistakes = useMemo(
    () => [...mistakes].sort((left, right) => right.created_at.localeCompare(left.created_at)),
    [mistakes],
  );

  function refreshQueue(duration: number) {
    startTransition(() => {
      getLearningQueue(duration)
        .then((nextQueue) => {
          setQueue(nextQueue);
          setSelectedIndex(0);
          setError(null);
        })
        .catch(() => setError('生成学习队列失败，请确认后端正在运行。'));
    });
  }

  function submitReview(rating: Rating) {
    if (!currentItem) return;
    startTransition(() => {
      reviewWord(currentItem.card.word, rating)
        .then((result) => {
          setReviewResult(result);
          setSelectedIndex((index) => Math.min(index + 1, (queue?.items.length ?? 1) - 1));
        })
        .catch(() => setError('提交复习结果失败。'));
    });
  }

  function explainSelection(text: string) {
    if (!activePassage) return;
    const selected = text.trim();
    if (!selected) return;
    startTransition(() => {
      explainReadingSelection(activePassage.id, selected, '请解释这段，并告诉我值得积累的表达。')
        .then(setReadingAnswer)
        .catch(() => setError('阅读解释失败。'));
    });
  }

  function addDemoMistake() {
    startTransition(() => {
      createMistake({
        source: 'vocabulary',
        prompt: 'Use evidence in an IELTS sentence.',
        user_answer: 'This chart gives many evidences.',
        expected_answer: 'This chart provides a great deal of evidence.',
        context: 'IELTS Task 1 chart description',
      })
        .then((mistake) => {
          setMistakes((items) => [mistake, ...items]);
          return getWeeklyReview();
        })
        .then(setWeeklyReview)
        .catch(() => setError('创建错题失败。'));
    });
  }

  return (
    <main className="app-shell">
      <section className="hero">
        <div className="hero-card">
          <span className="kicker">Agentic IELTS Lab</span>
          <h1>不是背单词，是训练一套会迁移的英语系统。</h1>
          <p className="hero-copy">
            Lexis 把雅思词汇、可理解输入、检索练习、间隔复习、交互阅读和 AI 错题本连接成一个闭环。PC 端适合深度学习，PWA 与 Android 壳适合碎片复习。
          </p>
        </div>
        <aside className="agent-rail" aria-label="Agent team overview">
          {['词表排序', '记忆钩子', '向量记忆', '阅读陪练', '错题复盘'].map((label, index) => (
            <div className="agent-pill" key={label}>
              <span className="agent-index">{index + 1}</span>
              <strong>{label}</strong>
            </div>
          ))}
        </aside>
      </section>

      <nav className="tabs" aria-label="Primary">
        {tabs.map((tab) => (
          <button className={`tab ${view === tab.id ? 'active' : ''}`} key={tab.id} onClick={() => setView(tab.id)}>
            {tab.label}
          </button>
        ))}
      </nav>

      {error ? <div className="error">{error}</div> : null}
      {isPending ? <p>Agent 正在整理学习材料...</p> : null}

      {view === 'dashboard' ? (
        <Dashboard
          dueCount={dueCount}
          newCount={newCount}
          hookCount={hookCount}
          mistakeCount={mistakes.length}
          queue={queue}
          weeklyReview={weeklyReview}
          onStartWords={() => setView('words')}
          onStartReading={() => setView('reading')}
        />
      ) : null}

      {view === 'words' ? (
        <WordLab
          queue={queue}
          currentItem={currentItem}
          selectedIndex={selectedIndex}
          reviewResult={reviewResult}
          onSelect={setSelectedIndex}
          onReview={submitReview}
          onRefresh={refreshQueue}
        />
      ) : null}

      {view === 'reading' ? (
        <ReadingLab passage={activePassage} answer={readingAnswer} onExplain={explainSelection} />
      ) : null}

      {view === 'mistakes' ? (
        <MistakeNotebook mistakes={sortedMistakes} weeklyReview={weeklyReview} onAddDemoMistake={addDemoMistake} />
      ) : null}

      {view === 'agents' ? <AgentTeam plan={agentPlan} /> : null}
    </main>
  );
}

function Dashboard(props: {
  dueCount: number;
  newCount: number;
  hookCount: number;
  mistakeCount: number;
  queue: LearningQueue | null;
  weeklyReview: Awaited<ReturnType<typeof getWeeklyReview>> | null;
  onStartWords: () => void;
  onStartReading: () => void;
}) {
  return (
    <section className="grid">
      <div className="panel large">
        <span className="kicker">今日闭环</span>
        <h2>诊断 → 输入 → 输出 → 反馈 → 复习</h2>
        <p className="hero-copy">
          今日队列只生成一段时间内要学的词，快背完再触发 Agent 生成下一批，避免一次性铺满导致排序失真。
        </p>
        <div className="metric-grid">
          <div className="metric"><strong>{props.dueCount}</strong><span>到期复习</span></div>
          <div className="metric"><strong>{props.newCount}</strong><span>新词</span></div>
          <div className="metric"><strong>{props.hookCount}</strong><span>记忆钩子</span></div>
          <div className="metric"><strong>{props.mistakeCount}</strong><span>AI 错题</span></div>
          <div className="metric"><strong>{props.queue?.generation_state.batches.length ?? 0}</strong><span>AI 生成批次</span></div>
          <div className="metric"><strong>{props.queue?.generation_state.available_new_words ?? 0}</strong><span>剩余待背</span></div>
        </div>
      </div>
      <div className="panel side stack">
        <h3>下一步</h3>
        <button className="primary-button" onClick={props.onStartWords}>开始科学背词</button>
        <button className="secondary-button" onClick={props.onStartReading}>进入交互阅读</button>
        <p>{props.queue?.next_trigger}</p>
      </div>
      <div className="panel full">
        <h3>Agent 周复盘</h3>
        <p>{props.weeklyReview?.agent_summary ?? '完成一次任务后生成复盘。'}</p>
        <div className="badge-row">
          {props.weeklyReview?.next_actions.map((action) => <span className="badge" key={action}>{action}</span>)}
        </div>
      </div>
    </section>
  );
}

function WordLab(props: {
  queue: LearningQueue | null;
  currentItem: LearningQueueItem | null;
  selectedIndex: number;
  reviewResult: ReviewResult | null;
  onSelect: (index: number) => void;
  onReview: (rating: Rating) => void;
  onRefresh: (duration: number) => void;
}) {
  return (
    <section className="word-lab">
      <aside className="panel stack">
        <h2>AI 生成队列</h2>
        <p>单词表由 AI 分批生成；不会一次性生成完，待背词快耗尽时才续生成。</p>
        <div className="badge-row">
          {[15, 30, 60].map((duration) => (
            <button className="secondary-button" key={duration} onClick={() => props.onRefresh(duration)}>{duration} 分钟</button>
          ))}
        </div>
        {props.queue ? (
          <div className="hook-box">
            <strong>AI 生成状态</strong>
            <p>已生成 {props.queue.generation_state.batches.length} 批，共 {props.queue.generation_state.generated_words.length} 个词。</p>
            <p>当前队列后剩余待背 {props.queue.generation_state.available_new_words} 个。</p>
            <p>{props.queue.generation_state.next_trigger}</p>
          </div>
        ) : null}
        <div className="queue-list">
          {props.queue?.items.map((item, index) => (
            <button
              className={`queue-item ${index === props.selectedIndex ? 'active' : ''}`}
              key={`${item.card.word}-${index}`}
              onClick={() => props.onSelect(index)}
            >
              <strong>{item.card.word}</strong> · {item.card.meaning_zh}
              <br />
              <small>{item.status === 'review' ? '复习' : '新词'} · Band {item.card.ielts_band}</small>
            </button>
          ))}
        </div>
      </aside>
      <article className="word-card">
        {props.currentItem ? (
          <>
            <div className="word-title">
              <h2>{props.currentItem.card.word}</h2>
              <span>{props.currentItem.card.phonetic}</span>
            </div>
            <div className="badge-row">
              <span className="badge">CEFR {props.currentItem.card.cefr}</span>
              <span className="badge">IELTS Band {props.currentItem.card.ielts_band}</span>
              <span className="badge">{props.currentItem.card.topics.join(' / ')}</span>
            </div>
            <p><strong>中文：</strong>{props.currentItem.card.meaning_zh}</p>
            <p><strong>例句：</strong>{props.currentItem.card.example}</p>
            <div className="hook-box">
              <strong>记忆钩子</strong>
              <ul>{props.currentItem.card.memory_hooks.map((hook) => <li key={hook}>{hook}</li>)}</ul>
            </div>
            <div>
              <strong>固定搭配</strong>
              <div className="badge-row">{props.currentItem.card.collocations.map((item) => <span className="badge" key={item}>{item}</span>)}</div>
            </div>
            <div>
              <strong>词族</strong>
              <div className="badge-row">{props.currentItem.card.family.map((item) => <span className="badge" key={item}>{item}</span>)}</div>
            </div>
            <p><strong>排序原因：</strong>{props.currentItem.reason}</p>
            <p><strong>前后呼应：</strong>{props.currentItem.relation_to_previous}</p>
            <div className="rating-row">
              {(['again', 'hard', 'good', 'easy'] as Rating[]).map((rating) => (
                <button className="rating-button" key={rating} onClick={() => props.onReview(rating)}>{rating}</button>
              ))}
            </div>
            {props.reviewResult ? <div className="hook-box">下次间隔：{props.reviewResult.next_interval_days} 天。{props.reviewResult.reinforcement_task}</div> : null}
          </>
        ) : <p>队列为空，请重新生成。</p>}
      </article>
    </section>
  );
}

function ReadingLab(props: {
  passage: ReadingPassage | null;
  answer: ReadingAnswer | null;
  onExplain: (text: string) => void;
}) {
  if (!props.passage) return <section className="panel">暂无阅读材料。</section>;

  return (
    <section className="reader-layout">
      <article className="reader-card reader-text">
        <span className="kicker">Interactive i+1 Reading</span>
        <h2>{props.passage.title}</h2>
        <p>点击任意句子片段，AI 会解释主干、词汇、句型和可迁移表达。</p>
        {props.passage.paragraphs.map((paragraph) => (
          <p key={paragraph}>
            {paragraph.split('. ').map((sentence) => (
              <span key={sentence} onClick={() => props.onExplain(sentence)}>{sentence}. </span>
            ))}
          </p>
        ))}
      </article>
      <aside className="panel stack">
        <h3>AI 阅读陪练</h3>
        {props.answer ? (
          <>
            <p><strong>选中：</strong>{props.answer.selected_text}</p>
            <p>{props.answer.explanation_zh}</p>
            <div className="hook-box">Simpler English: {props.answer.simpler_english}</div>
            <div className="badge-row">{props.answer.useful_patterns.map((pattern) => <span className="badge" key={pattern}>{pattern}</span>)}</div>
            <p><strong>追问任务：</strong>{props.answer.follow_up_task}</p>
          </>
        ) : <p>点击左侧任意句子开始。</p>}
      </aside>
    </section>
  );
}

function MistakeNotebook(props: {
  mistakes: MistakeRecord[];
  weeklyReview: Awaited<ReturnType<typeof getWeeklyReview>> | null;
  onAddDemoMistake: () => void;
}) {
  return (
    <section className="mistake-grid">
      <aside className="panel stack">
        <h2>AI 错题本</h2>
        <p>错题不是列表，而是错误归因、微练习和复盘队列。</p>
        <button className="primary-button" onClick={props.onAddDemoMistake}>添加一条演示错题</button>
        <div className="hook-box">
          <strong>本周焦点：</strong>{props.weeklyReview?.focus ?? '暂无'}
          <p>{props.weeklyReview?.agent_summary}</p>
        </div>
      </aside>
      <div className="stack">
        {props.mistakes.map((mistake) => (
          <article className="mistake-card" key={mistake.id}>
            <div className="badge-row">
              <span className="badge">{mistake.source}</span>
              <span className="badge">{mistake.error_type}</span>
              <span className="badge">复习：{formatDate(mistake.next_review)}</span>
            </div>
            <h3>{mistake.prompt}</h3>
            <p><strong>你的答案：</strong>{mistake.user_answer}</p>
            <p><strong>修正：</strong>{mistake.correction}</p>
            <p><strong>归因：</strong>{mistake.root_cause}</p>
            <ul>{mistake.micro_drills.map((drill) => <li key={drill}>{drill}</li>)}</ul>
          </article>
        ))}
      </div>
    </section>
  );
}

function AgentTeam({ plan }: { plan: AgentPlan | null }) {
  return (
    <section className="grid">
      <div className="panel full">
        <span className="kicker">Team Agent Runtime</span>
        <h2>每个 Agent 都维护不同记忆，而不是一个聊天机器人包办全部。</h2>
      </div>
      {plan?.roles.map((role) => (
        <article className="panel side" key={role.name}>
          <h3>{role.name}</h3>
          <p>{role.responsibility}</p>
          <div className="badge-row">{role.memory_scope.map((item) => <span className="badge" key={item}>{item}</span>)}</div>
          <p><strong>输出：</strong>{role.output}</p>
        </article>
      ))}
      <div className="panel large">
        <h3>工作流</h3>
        <ol>{plan?.workflow.map((item) => <li key={item}>{item}</li>)}</ol>
      </div>
      <div className="panel side">
        <h3>向量记忆策略</h3>
        <ul>{plan?.vector_memory_policy.map((item) => <li key={item}>{item}</li>)}</ul>
      </div>
    </section>
  );
}
