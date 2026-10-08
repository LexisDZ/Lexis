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

type View = 'dashboard' | 'words' | 'reading' | 'mistakes' | 'agents';

const tabs: Array<{ id: View; label: string }> = [
  { id: 'dashboard', label: '今日档案' },
  { id: 'words', label: '主动回忆' },
  { id: 'reading', label: '交互阅读' },
  { id: 'mistakes', label: '错题修复' },
  { id: 'agents', label: '学习工具' },
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(value));
}

function taskLabel(task: TaskType) {
  return task === 'meaning_to_form' ? '意义 → 词形' : task === 'form_to_meaning' ? '词形 → 意义' : '搭配迁移';
}

export function LexisApp() {
  const [view, setView] = useState<View>('dashboard');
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

  useEffect(() => {
    startTransition(() => {
      Promise.all([
        getLearningQueue(30),
        getReadingPassages(),
        getMistakes(),
        getWeeklyReview(),
        getAgentPlan(),
        getEvidence(),
      ])
        .then(([nextQueue, nextPassages, nextMistakes, nextReview, nextPlan, nextEvidence]) => {
          setQueue(nextQueue);
          setPassages(nextPassages);
          setMistakes(nextMistakes);
          setWeeklyReview(nextReview);
          setAgentPlan(nextPlan);
          setEvidence(nextEvidence);
          setError(null);
        })
        .catch(() => setError('无法连接后端。请先启动 backend 的 FastAPI 服务。'));
    });
  }, []);

  const currentItem = queue?.items[selectedIndex] ?? null;
  const taskKey = currentItem ? `${queue?.session_id}:${selectedIndex}:${currentItem.card.word}:${currentItem.task_type}` : '';
  activeTaskRef.current = taskKey;
  const activePassage = passages[0] ?? null;
  const dueCount = queue?.items.filter((item) => item.status === 'review').length ?? 0;
  const newCount = queue?.items.filter((item) => item.status === 'new').length ?? 0;
  const objectiveCount = evidence.reduce((sum, item) => sum + item.objective_attempts, 0);

  useEffect(() => {
    setRevealed(false);
    setRecallResponse('');
    setReconstructionResponse('');
    setConfidence(3);
    setReviewResult(null);
    setCompletedReconstruction(null);
    setFrozenRecall(null);
    setFrozenConfidence(null);
  }, [taskKey]);

  const sortedMistakes = useMemo(
    () => [...mistakes].sort((left, right) => right.created_at.localeCompare(left.created_at)),
    [mistakes],
  );

  function refreshQueue(duration: number) {
    if (reviewRequestRef.current || reconstructionRequestRef.current) return;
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
        recall_attempted: Boolean(answer),
        recall_response: answer || undefined,
        confidence: confidenceAtReveal,
        hints_used: 0,
      })
        .then((result) => {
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
    if (!currentItem || !reviewResult || !reconstructionResponse.trim() || reconstructionRequestRef.current) return;
    if (completedReconstruction === taskKey) {
      setSelectedIndex((index) => Math.min(index + 1, (queue?.items.length ?? 1) - 1));
      return;
    }
    reconstructionRequestRef.current = true;
    setReconstructionPending(true);
    const owner = taskKey;
    try {
      await recordAttempt({
        word: currentItem.card.word,
        task_type: "collocation",
        response: reconstructionResponse.trim(),
      });
      setCompletedReconstruction(owner);
      if (activeTaskRef.current === owner) {
        setSelectedIndex((index) => Math.min(index + 1, (queue?.items.length ?? 1) - 1));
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
    if (!activePassage) return;
    const selected = text.trim();
    if (!selected) return;
    setReadingRetelling('');
    setReadingRetellingSaved(false);
    setReadingAnswer(null);
    startTransition(() => {
      explainReadingSelection(activePassage.id, selected, '请解释这段，并给出一个需要主动复述的迁移任务。')
        .then(setReadingAnswer)
        .catch(() => setError('阅读解释失败。'));
    });
  }

  async function saveReadingRetelling() {
    if (!activePassage || !readingAnswer || !readingRetelling.trim() || readingRetellingPending || readingRetellingSaved) return;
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
      setReadingRetellingPending(false);
    }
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
          <span className="kicker">Evidence-centred English Lab</span>
          <h1>不是翻卡，而是让英语能力在新语境中出现。</h1>
          <p className="hero-copy">
            Lexis 现在把主动回忆、最小反馈、重建、变式和延迟证据放进同一个学习循环。AI 只提供受约束的内容和反馈，不替你宣布掌握。
          </p>
        </div>
        <aside className="agent-rail" aria-label="learning tool overview">
          {['诊断目标', '主动回忆', '最小反馈', '语境迁移', '延迟复测'].map((label, index) => (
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
      {isPending ? <p>正在保存学习证据...</p> : null}

      {view === 'dashboard' ? (
        <Dashboard
          dueCount={dueCount}
          newCount={newCount}
          evidenceCount={objectiveCount}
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

      {view === 'reading' ? <ReadingLab passage={activePassage} answer={readingAnswer} onExplain={explainSelection} retelling={readingRetelling} onRetelling={setReadingRetelling} retellingSaved={readingRetellingSaved} retellingPending={readingRetellingPending} onSaveRetelling={saveReadingRetelling} /> : null}
      {view === 'mistakes' ? <MistakeNotebook mistakes={sortedMistakes} weeklyReview={weeklyReview} onAddDemoMistake={addDemoMistake} /> : null}
      {view === 'agents' ? <AgentTools plan={agentPlan} /> : null}
    </main>
  );
}

function Dashboard(props: {
  dueCount: number;
  newCount: number;
  evidenceCount: number;
  mistakeCount: number;
  queue: LearningQueue | null;
  weeklyReview: Awaited<ReturnType<typeof getWeeklyReview>> | null;
  onStartWords: () => void;
  onStartReading: () => void;
}) {
  return (
    <section className="grid">
      <div className="panel large">
        <span className="kicker">今日学习循环</span>
        <h2>回忆 → 反馈 → 重建 → 变式 → 延迟复测</h2>
        <p className="hero-copy">当前队列不再把即时自评当成掌握证明；每次回答会保留任务类型、回忆文本、信心和证据质量。</p>
        <div className="metric-grid">
          <div className="metric"><strong>{props.dueCount}</strong><span>到期任务</span></div>
          <div className="metric"><strong>{props.newCount}</strong><span>新目标</span></div>
          <div className="metric"><strong>{props.evidenceCount}</strong><span>客观尝试</span></div>
          <div className="metric"><strong>{props.mistakeCount}</strong><span>待修复错误</span></div>
        </div>
        <div className="rating-row">
          <button className="primary-button" onClick={props.onStartWords}>开始主动回忆</button>
          <button className="secondary-button" onClick={props.onStartReading}>进入迁移阅读</button>
        </div>
      </div>
      <aside className="panel side stack">
        <h3>当前目标</h3>
        <p>{props.queue?.learning_objective ?? '加载学习目标中。'}</p>
        <div className="hook-box">
          <strong>本周修复焦点：</strong>{props.weeklyReview?.focus ?? '暂无'}
          <p>{props.weeklyReview?.agent_summary ?? '完成一次任务后生成复盘。'}</p>
        </div>
      </aside>
    </section>
  );
}

function WordLab(props: {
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
  const taskType = props.currentItem?.task_type ?? "meaning_to_form";
  const prompt = card?.example.replace(new RegExp(`\\b${card.word}\\b`, "ig"), "_____");
  const taskPrompt = taskType === "meaning_to_form"
    ? "根据中文意义和句内语境，主动回忆目标词形。"
    : taskType === "form_to_meaning"
      ? "看到目标词后，不看中文提示，用简短中文写出意思。"
      : "根据挖空句和固定搭配，写出最合适的目标词形。";
  const answerPlaceholder = taskType === "form_to_meaning"
    ? "写出词义或你能回忆到的意思…"
    : "写出目标词形；不确定也可以写部分答案…";
  return (
    <section className="word-lab">
      <aside className="panel stack">
        <h2>技能目标队列</h2>
        <p>先尝试，再显示答案。IELTS band 只保留为旧种子字段，不作为单词难度。</p>
        <div className="badge-row">
          {[15, 30, 60].map((duration) => <button className="secondary-button" key={duration} onClick={() => props.onRefresh(duration)}>{duration} 分钟</button>)}
        </div>
        {props.queue ? <div className="hook-box"><strong>Session 目标</strong><p>{props.queue.learning_objective}</p><p>队列剩余新目标：{props.queue.generation_state.available_new_words}</p></div> : null}
        <div className="queue-list">
          {props.queue?.items.map((item, index) => (
            <button className={`queue-item ${index === props.selectedIndex ? 'active' : ''}`} key={`${item.card.word}-${index}`} disabled={props.reviewPending || props.reconstructionPending} onClick={() => props.onSelect(index)}>
              <strong>{item.task_type === "form_to_meaning" ? item.card.word : `目标 ${index + 1}`}</strong><br />
              <small>{item.status === 'review' ? '复习' : '新目标'} · CEFR {item.card.cefr} · {taskLabel(item.task_type)}</small>
            </button>
          ))}
        </div>
      </aside>
      <article className="word-card">
        {props.currentItem && card ? (
          <>
            <div className="word-title"><h2>{props.revealed || taskType === "form_to_meaning" ? card.word : "先回忆"}</h2><span>{props.revealed || taskType === "form_to_meaning" ? card.phonetic : "答案隐藏"}</span></div>
            <div className="badge-row"><span className="badge">CEFR {card.cefr}</span><span className="badge">{taskLabel(taskType)}</span><span className="badge">{card.topics.join(" / ")}</span></div>
            <div className="hook-box">
              <strong>练习目标</strong>
              <p>{taskPrompt}</p>
              <p>{props.currentItem.learning_objective}</p>
              {taskType === "form_to_meaning" ? <p><strong>目标词：</strong>{card.word}</p> : <p><strong>中文线索：</strong>{card.meaning_zh}</p>}
              {taskType !== "form_to_meaning" ? <p><strong>句内线索：</strong>{prompt}</p> : null}
            </div>
            <label><strong>{taskType === "form_to_meaning" ? "回忆词义" : "回忆词形"}</strong><textarea value={props.recallResponse} disabled={props.revealed} onChange={(event) => props.onRecallResponse(event.target.value.slice(0, 500))} placeholder={answerPlaceholder} rows={4} /></label>
            <div className="rating-row"><button className="primary-button" disabled={props.revealed} onClick={props.onReveal}>{props.revealed ? '答案已显示' : '显示答案并进入反馈'}</button><label className="badge">信心 <select value={props.confidence} disabled={props.revealed} onChange={(event) => props.onConfidence(Number(event.target.value))}><option value={1}>1 / 很不确定</option><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option><option value={5}>5 / 很确定</option></select></label></div>
            {props.revealed ? (
              <>
                <p><strong>目标形式：</strong>{card.word} · {card.phonetic}</p><p><strong>参考词义：</strong>{card.meaning_zh}</p>
                <p><strong>例句：</strong>{card.example}</p>
                <div><strong>固定搭配</strong><div className="badge-row">{card.collocations.map((item) => <span className="badge" key={item}>{item}</span>)}</div></div>
                <div><strong>内容状态：</strong>{card.provenance ?? 'legacy_seed_unverified'} / {card.quality_status ?? 'unverified'}</div>
                {!props.reviewResult ? <div className="rating-row">{(["again", "hard", "good", "easy"] as Rating[]).map((rating) => <button className="rating-button" disabled={props.reviewPending} key={rating} onClick={() => props.onReview(rating)}>{rating}</button>)}</div> : null}
              </>
            ) : <p>答案尚未显示；当前只有主动回忆尝试，不产生掌握结论。</p>}
            {props.reviewResult ? <div className="hook-box"><strong>反馈：{props.reviewResult.correctness === "correct" ? "确定性校验正确" : props.reviewResult.correctness === "incorrect" ? "确定性校验未通过" : "保留为未判定证据"}</strong><p>证据类型：{props.reviewResult.evidence_quality}。下次间隔：{props.reviewResult.next_interval_days} 天。</p><p>{props.reviewResult.reinforcement_task}</p><label><strong>完成重建后再继续</strong><textarea value={props.reconstructionResponse} onChange={(event) => props.onReconstructionResponse(event.target.value.slice(0, 500))} placeholder="用目标词和搭配写一个不同于原例句的新句子…" rows={3} /></label><button className="primary-button" disabled={!props.reconstructionResponse.trim()} onClick={props.onNext}>保存重建并进入下一项</button></div> : null}
          </>
        ) : <p>队列为空，请重新生成。</p>}
      </article>
    </section>
  );
}

function ReadingLab(props: { passage: ReadingPassage | null; answer: ReadingAnswer | null; onExplain: (text: string) => void; retelling: string; onRetelling: (value: string) => void; retellingSaved: boolean; retellingPending: boolean; onSaveRetelling: () => void }) {
  if (!props.passage) return <section className="panel">暂无阅读材料。</section>;
  return <section className="reader-layout"><article className="reader-card reader-text"><span className="kicker">Comprehensible input + transfer</span><h2>{props.passage.title}</h2><p>先连续阅读，再点击少量句子进行精读；解释之后必须完成复述或迁移。</p>{props.passage.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph.split('. ').map((sentence) => <span key={sentence} onClick={() => props.onExplain(sentence)}>{sentence}. </span>)}</p>)}</article><aside className="panel stack"><h3>阅读陪练</h3>{props.answer ? <><p><strong>选中：</strong>{props.answer.selected_text}</p><p>{props.answer.explanation_zh}</p><div className="hook-box">Simpler English: {props.answer.simpler_english}</div><div className="badge-row">{props.answer.useful_patterns.map((pattern) => <span className="badge" key={pattern}>{pattern}</span>)}</div><p><strong>迁移任务：</strong>{props.answer.follow_up_task}</p><label><strong>用自己的英语复述</strong><textarea rows={4} maxLength={500} disabled={props.retellingSaved || props.retellingPending} value={props.retelling} onChange={(event) => props.onRetelling(event.target.value)} /></label><button className="primary-button" disabled={!props.retelling.trim() || props.retellingSaved || props.retellingPending} onClick={props.onSaveRetelling}>{props.retellingSaved ? '复述已保存' : props.retellingPending ? '保存中' : '保存复述'}</button></> : <p>点击少量句子开始精读。</p>}</aside></section>;
}

function MistakeNotebook(props: { mistakes: MistakeRecord[]; weeklyReview: Awaited<ReturnType<typeof getWeeklyReview>> | null; onAddDemoMistake: () => void }) {
  return <section className="mistake-grid"><aside className="panel stack"><h2>错题修复</h2><p>错误归因是候选解释，不是绝对事实；修复必须包含重做和新语境迁移。</p><button className="primary-button" onClick={props.onAddDemoMistake}>添加演示错误</button><div className="hook-box"><strong>本周焦点：</strong>{props.weeklyReview?.focus ?? '暂无'}<p>{props.weeklyReview?.agent_summary}</p></div></aside><div className="stack">{props.mistakes.map((mistake) => <article className="mistake-card" key={mistake.id}><div className="badge-row"><span className="badge">{mistake.source}</span><span className="badge">{mistake.error_type}</span><span className="badge">复习：{formatDate(mistake.next_review)}</span></div><h3>{mistake.prompt}</h3><p><strong>你的答案：</strong>{mistake.user_answer}</p><p><strong>修正：</strong>{mistake.correction}</p><p><strong>候选根因：</strong>{mistake.root_cause}</p><ul>{mistake.micro_drills.map((drill) => <li key={drill}>{drill}</li>)}</ul></article>)}</div></section>;
}

function AgentTools({ plan }: { plan: AgentPlan | null }) {
  return <section className="grid"><div className="panel full"><span className="kicker">Constrained tutor tools</span><h2>确定性学习引擎负责状态，AI 只负责候选内容、反馈和研究分析。</h2></div>{plan?.roles.map((role) => <article className="panel side" key={role.name}><h3>{role.name}</h3><p>{role.responsibility}</p><div className="badge-row">{role.memory_scope.map((item) => <span className="badge" key={item}>{item}</span>)}</div><p><strong>输出：</strong>{role.output}</p></article>)}<div className="panel large"><h3>工作流</h3><ol>{plan?.workflow.map((item) => <li key={item}>{item}</li>)}</ol></div><div className="panel side"><h3>边界</h3><ul>{plan?.vector_memory_policy.map((item) => <li key={item}>{item}</li>)}</ul></div></section>;
}
