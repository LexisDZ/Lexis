'use client';
import { useEffect, useState } from 'react';
import { saveProfile } from '@/lib/learning-hub';
import type { LearnerProfile } from '@/lib/learning-extension';
import { loadDictionary } from '@/lib/lookup';
import { addPack, GOALS, loadPacks, packOrder } from '@/lib/word-packs';
import { AppIcon } from '../AppIcon';
import { PlacementTest } from '../PlacementTest';
import { onBack } from '../app/back';

const DISMISSED = 'lexis-setup-dismissed';
const LEVELS = [['刚开始', '认识一些简单的词'], ['能读简单句', '读得懂短消息'], ['能读短文', '读得懂普通文章'], ['能表达复杂观点', '能写能聊']] as const;
const MINUTES = [10, 20, 30];
const STEPS = 5;

export function welcomeDismissed(): boolean {
  try { return localStorage.getItem(DISMISSED) === '1'; } catch { return false; }
}

/** First run: what for, how good, how long, how a card works, and who arranges it all. Then straight into the first words. */
export function Welcome({ profile, onDone }: { profile: LearnerProfile; onDone: (minutes: number, then: 'home' | 'words' | 'ai') => void }) {
  const [step, setStep] = useState(0);
  const [testing, setTesting] = useState(false);
  const [draft, setDraft] = useState(profile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Both are big; by the last question they are here.
  useEffect(() => { loadPacks().catch(() => {}); loadDictionary().catch(() => {}); }, []);
  // Android's back key goes one question back, and leaves the app only from the first.
  useEffect(() => onBack(() => { if (testing) { setTesting(false); return true; } if (!step) return false; setStep(step - 1); return true; }), [step, testing]);
  function answer(patch: Partial<LearnerProfile>) {
    setDraft({ ...draft, ...patch });
    setStep(step + 1);
  }
  async function finish(then: 'home' | 'words' | 'ai') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await saveProfile(draft);
      // Without the pack there would be nothing to learn; a failure here still leaves the demo words.
      await addPack(packOrder(draft.goal, draft.level)[0]).catch(() => {});
      try { localStorage.setItem(DISMISSED, '1'); } catch {}
      onDone(draft.dailyMinutes, then);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '没有保存成功，请重试。');
      setBusy(false);
    }
  }
  return <section className="welcome" data-no-lookup="">
    <div className="welcome-top">
      {step || testing ? <button className="icon-button plain" aria-label="上一步" onClick={() => testing ? setTesting(false) : setStep(step - 1)}><AppIcon name="back" /></button> : <span />}
      <span className="welcome-dots" aria-label={`第 ${step + 1} 步，共 ${STEPS} 步`}>{Array.from({ length: STEPS }, (_, dot) => <i key={dot} className={dot === step ? 'on' : ''} />)}</span>
      {step < STEPS - 2 && !testing ? <button className="text-button" disabled={busy} onClick={() => finish('home')}>跳过</button> : <span />}
    </div>
    <div className="welcome-body" key={testing ? 'test' : step}>
      {testing ? <PlacementTest level={draft.level} onDone={(placement) => { setTesting(false); answer({ level: placement.words < 1500 ? '刚开始' : placement.words < 3500 ? '能读简单句' : placement.words < 7000 ? '能读短文' : '能表达复杂观点' }); }} /> : null}
      {!testing && step === 0 ? <><h1>学英语，<br />主要为了什么？</h1>
        <div className="choice-list two">{GOALS.map((goal) => <button key={goal} className="choice" onClick={() => answer({ goal })}><strong>{goal}</strong></button>)}</div></> : null}
      {!testing && step === 1 ? <><h1>现在的英语<br />怎么样？</h1>
        <div className="choice-list">{LEVELS.map(([level, detail]) => <button key={level} className="choice" onClick={() => answer({ level })}><strong>{level}</strong><small>{detail}</small></button>)}
          <button className="choice accent" onClick={() => setTesting(true)}><strong>说不准，测一下</strong><small>两分钟，会的词以后不再问</small></button></div></> : null}
      {!testing && step === 2 ? <><h1>每天<br />学多久？</h1>
        <div className="choice-list">{MINUTES.map((dailyMinutes) => <button key={dailyMinutes} className="choice" onClick={() => answer({ dailyMinutes })}><strong>{dailyMinutes} 分钟</strong></button>)}</div></> : null}
      {!testing && step === 3 ? <><h1>背一个词，<br />就三步</h1>
        <ol className="how-list">
          <li><i>1</i><span><strong>看中文，想英文</strong><small>想不起来就点“不认识”</small></span></li>
          <li><i>2</i><span><strong>看答案</strong><small>单词点一下有释义</small></span></li>
          <li><i>3</i><span><strong>点一下记得怎么样</strong><small>忘了的很快再问，记牢的过几天再问</small></span></li>
        </ol>
        <button className="primary-button big center" onClick={() => setStep(4)}>知道了</button></> : null}
      {!testing && step === 4 ? <><h1>这里有个 Agent，<br />替你安排</h1>
        <ol className="how-list">
          <li><i><AppIcon name="spark" size={20} /></i><span><strong>按你的目标排每天的课</strong><small>跟它说“下周去日本出差”，它就换词换文章</small></span></li>
          <li><i><AppIcon name="chat" size={20} /></i><span><strong>写文章、陪你聊、改句子</strong><small>用的都是你正在背的词</small></span></li>
          <li><i><AppIcon name="target" size={20} /></i><span><strong>记住你哪里总出错</strong><small>以后的词、文章和提示都照着调整</small></span></li>
        </ol>
        <div className="finish-actions"><button className="primary-button big" disabled={busy} onClick={() => finish('words')}>{busy ? '正在准备第一批词…' : '开始背词'}</button>
          <button className="text-button" disabled={busy} onClick={() => finish('ai')}>先连接 AI</button></div>
        <p className="tip center">Agent 要连接一个大模型才会动。不连也能背词、查词、读文章。</p></> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  </section>;
}
