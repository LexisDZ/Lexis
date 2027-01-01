'use client';
import { useEffect, useRef, useState } from 'react';
import { AGENTS, API_FORMATS, defaultRoutingConfig, type RoutingConfig, type ModelProfile } from '@/lib/model-router';
import { checkModel, CHECKS, type CheckResult } from '@/lib/model-check';
import { costOf, loadPrice, savePrice, usageSummary, type Price } from '@/lib/model-usage';
import { isNativeModelStorage, listModels, loadModelConfig, resetModelConfig, runAgent, saveModelConfig } from '@/lib/model-connection';

const FORMATS = { openai_chat: 'OpenAI Chat / 兼容接口', openai_responses: 'OpenAI Responses', anthropic: 'Anthropic Messages', gemini: 'Gemini generateContent', ollama: 'Ollama Chat' };
/** Fills in the address and format, so a known service needs only a model name and a key. */
const SERVICES: ReadonlyArray<{ name: string; format: ModelProfile['format']; baseUrl: string; keys: string }> = [
  { name: 'DeepSeek', format: 'openai_chat', baseUrl: 'https://api.deepseek.com', keys: 'platform.deepseek.com' },
  { name: 'OpenAI', format: 'openai_chat', baseUrl: 'https://api.openai.com/v1', keys: 'platform.openai.com' },
  { name: 'Anthropic', format: 'anthropic', baseUrl: 'https://api.anthropic.com', keys: 'console.anthropic.com' },
  { name: 'Gemini', format: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com', keys: 'aistudio.google.com' },
];
const OTHER = '其他';
const serviceOf = (profile: ModelProfile) => SERVICES.find((service) => service.baseUrl === profile.baseUrl && service.format === profile.format)?.name;

/** `onConnected` lets the agent start at once: words and a theme for the goal, instead of waiting for tomorrow. */
export function ModelSettingsPanel({ onConnected, working, onHome }: { onConnected?: () => void; working?: string; onHome?: () => void }) {
  const [names, setNames] = useState<string[]>([]);
  const [justConnected, setJustConnected] = useState(false);
  const [config, setConfig] = useState<RoutingConfig>(defaultRoutingConfig);
  const [connected, setConnected] = useState(false);
  const [service, setService] = useState(SERVICES[0].name);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [resetConfirm, setResetConfirm] = useState(false);
  const lock = useRef(false);
  const main = config.models.find((item) => item.id === config.mainModelId) ?? config.models[0];

  /** Shows what is stored. An empty profile starts from the first service, so nobody faces a blank address. */
  function show(value: RoutingConfig) {
    const stored = value.models.find((item) => item.id === value.mainModelId) ?? value.models[0];
    setConnected(value.enabled);
    setService(stored.baseUrl ? serviceOf(stored) ?? OTHER : SERVICES[0].name);
    setConfig(stored.baseUrl ? value : { ...value, models: value.models.map((item) => item.id === stored.id ? { ...item, format: SERVICES[0].format, baseUrl: SERVICES[0].baseUrl } : item) });
  }
  useEffect(() => {
    let active = true;
    loadModelConfig().then((value) => { if (active) show(value); })
      .catch(() => { if (active) setMessage('AI 设置读取不了，请在“更多”里清除后重新填写。学习记录不受影响。'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  function update(id: string, patch: Partial<ModelProfile>) { setConfig((value) => ({ ...value, models: value.models.map((item) => item.id === id ? { ...item, ...patch } : item) })); }
  function chooseService(name: string) {
    const known = SERVICES.find((item) => item.name === name);
    setService(name);
    setNames([]);
    update(main.id, known ? { format: known.format, baseUrl: known.baseUrl, hasKey: false } : { baseUrl: '', hasKey: false });
  }
  /** The service knows its own model names, so nobody has to type one. Works before anything is saved. */
  async function findModels() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage('正在向服务商要模型列表…');
    try {
      const found = await listModels(main);
      if (!found.length) throw Error();
      setNames(found);
      if (!main.model || !found.includes(main.model)) update(main.id, { model: found[0] });
      setMessage(`找到 ${found.length} 个模型，先替你选了一个，可以换。`);
    } catch { setMessage('没有拿到列表。请检查密钥，或者直接填模型名。'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function save(enabled: boolean, done: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setMessage('');
    try {
      await saveModelConfig({ ...config, enabled }); show(await loadModelConfig());
      if (enabled) {
        // A wrong key should show here, not the first time an article is asked for.
        setMessage('已保存，正在试着连接…');
        const answered = await runAgent('translation', 'Hello.').then(() => true, () => false);
        setMessage(answered ? '连上了。' : '已保存，但没有收到回答。请检查模型名、密钥和网络。');
        if (answered) { setJustConnected(true); onConnected?.(); }
      } else setMessage(done);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : '保存失败。'); }
    finally { lock.current = false; setBusy(false); }
  }
  async function reset() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await resetModelConfig(); show(defaultRoutingConfig()); setResetConfirm(false); setMessage('AI 设置和密钥已清除，学习记录还在。'); }
    catch { setMessage('清除失败。'); }
    finally { lock.current = false; setBusy(false); }
  }
  const fields = (profile: ModelProfile) => <>
    <label>接口格式<select aria-label={profile.id + ' API格式'} value={profile.format} disabled={busy} onChange={(event) => update(profile.id, { format: event.target.value as ModelProfile['format'] })}>{API_FORMATS.map((format) => <option key={format} value={format}>{FORMATS[format]}</option>)}</select></label>
    <label>服务地址<input aria-label={profile.id + ' 地址'} placeholder="https://服务域名/v1" value={profile.baseUrl} disabled={busy} onChange={(event) => update(profile.id, { baseUrl: event.target.value.trim(), hasKey: false })} /></label>
  </>;
  const access = (profile: ModelProfile) => <>
    <label>密钥（API Key）<input aria-label={profile.id + ' 密钥'} type="password" autoComplete="off" value={profile.apiKey ?? ''} disabled={busy} placeholder={profile.hasKey ? '已保存，不改就留空' : '在服务商网站申请'} onChange={(event) => update(profile.id, { apiKey: event.target.value })} /></label>
    <label>模型名<input aria-label={profile.id + ' 模型'} list={profile.id === main.id && names.length ? 'model-names' : undefined} placeholder={profile.id === main.id ? '点下面的按钮自动填' : '例如服务商文档里的名字'} value={profile.model} disabled={busy} onChange={(event) => update(profile.id, { model: event.target.value })} /></label>
  </>;
  const insecure = (profile: ModelProfile) => <label><input type="checkbox" checked={!!profile.allowInsecure} disabled={busy} onChange={(event) => update(profile.id, { allowInsecure: event.target.checked })} />允许不加密的本地地址（不能带密钥）</label>;

  return <section className="stack model-settings">
    <div className="panel stack">
      {connected ? <p className="connected"><i aria-hidden="true" />正在使用 {main.model}</p> : <p>选一家大模型服务，填上模型名和密钥。不连接也能背词和查词。</p>}
      <label>服务商<select aria-label="服务商" disabled={busy} value={service} onChange={(event) => chooseService(event.target.value)}>{[...SERVICES.map((item) => item.name), OTHER].map((name) => <option key={name}>{name}</option>)}</select></label>
      {service === OTHER ? fields(main) : null}
      {access(main)}
      {names.length ? <><datalist id="model-names">{names.map((name) => <option key={name} value={name} />)}</datalist><label>选一个模型<select aria-label="选一个模型" disabled={busy} value={names.includes(main.model) ? main.model : ''} onChange={(event) => update(main.id, { model: event.target.value })}>{names.includes(main.model) ? null : <option value="">自己填的</option>}{names.map((name) => <option key={name}>{name}</option>)}</select></label></>
        : <button className="secondary-button" disabled={busy || !main.baseUrl || !(main.apiKey || main.hasKey || service === OTHER)} onClick={findModels}>自动找模型名</button>}
      {SERVICES.find((item) => item.name === service) && !main.hasKey ? <p className="tip">密钥在 {SERVICES.find((item) => item.name === service)!.keys} 里申请，粘贴过来就行。</p> : null}
      {service === OTHER ? insecure(main) : null}
      <button className="primary-button" disabled={busy} onClick={() => save(true, '')}>{connected ? '保存' : '连接'}</button>
      {message ? <p role="status">{message}</p> : null}
      {justConnected ? <div className="hook-box"><p>{working || '准备好了，首页已经按你的目标排好。'}</p>{onHome ? <button className="primary-button" onClick={onHome}>去看今天的课</button> : null}</div> : null}
      <small>点“{connected ? '保存' : '连接'}”会发一句 Hello 试试。连接后，学习计划、词库里的单词，以及你查的句子和写的回答，会发给这家服务。{isNativeModelStorage() ? '密钥加密存在手机里，备份不会带上它。' : '浏览器只在当前页面记住密钥，刷新后要重填。'}</small>
      {connected ? <button className="text-button center" disabled={busy} onClick={() => save(false, '已断开，填过的内容还在。')}>断开</button> : null}
    </div>
    {connected ? <CheckPanel /> : null}
    {connected ? <UsagePanel /> : null}
    <details className="fold quiet"><summary>更多</summary><div className="more-list">
      <div><h3>什么时候会发送</h3><p>每天第一次打开时，AI 定今天的主题，新词快用完时再选一次词，可在“添加新词”里关掉；开始背词时，它从备选里挑今天的新词，并写好今天的文章。文章写完会先自查，太难会重写一次。跟它聊天时，会发送你的计划、进度和对话。你写的句子会发去批改。学够一定数量后自动复盘，会发送总出错的词、你写错的答案和最近写的英文句子，可在“学习复盘”里关掉。复盘记下的弱点，之后会随选词、写文章、讲解和对话一起发送。写文章、双击句子、拆解句子、点“AI 语境讲解”和对话时，会发送相关的内容。点一下单词只查手机里的词典，不联网。</p></div>
      <div><h3>给不同任务用不同模型</h3><p>翻译、提示和句子简化默认用“轻量模型”，没填就用主模型。指定的模型出错时，会换主模型再试一次。</p></div>
      {config.models.filter((profile) => profile.id !== main.id).map((profile) => <details key={profile.id} className="fold model-fold"><summary><span>{profile.name}<br /><small>{profile.model || '没填，用主模型'}</small></span></summary><div className="stack">
        <label>名称<input aria-label={profile.id + ' 名称'} value={profile.name} disabled={busy} onChange={(event) => update(profile.id, { name: event.target.value })} /></label>
        {fields(profile)}{access(profile)}{insecure(profile)}
        <button className="secondary-button" disabled={busy || AGENTS.some((agent) => config.routes[agent.id] === profile.id)} onClick={() => setConfig({ ...config, models: config.models.filter((item) => item.id !== profile.id) })}>删除这个模型</button>
      </div></details>)}
      <button className="secondary-button" disabled={busy || config.models.length >= 10} onClick={() => setConfig({ ...config, models: [...config.models, { id: crypto.randomUUID(), name: '新模型', format: 'openai_chat', baseUrl: '', model: '' }] })}>添加模型</button>
      <label>主模型的名称<input aria-label={main.id + ' 名称'} value={main.name} disabled={busy} onChange={(event) => update(main.id, { name: event.target.value })} /></label>
      <label>主模型<select aria-label="主模型" disabled={busy} value={config.mainModelId} onChange={(event) => { const next = config.models.find((item) => item.id === event.target.value)!; setConfig({ ...config, mainModelId: next.id }); setService(serviceOf(next) ?? OTHER); }}>{config.models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <details className="fold"><summary>每个任务用哪个模型</summary><div className="stack">{AGENTS.map((agent) => <label key={agent.id}>{agent.name}<select aria-label={agent.name + ' 路由'} disabled={busy} value={config.routes[agent.id]} onChange={(event) => setConfig({ ...config, routes: { ...config.routes, [agent.id]: event.target.value } })}>{config.models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>)}</div></details>
      <button className="secondary-button" disabled={busy} onClick={() => save(connected, '已保存。')}>保存更多设置</button>
      {resetConfirm ? <div className="stack"><p>确认清除全部 AI 设置和密钥？学习记录不会删。</p><div className="card-actions"><button className="secondary-button" disabled={busy} onClick={() => setResetConfirm(false)}>取消</button><button className="secondary-button danger" disabled={busy} onClick={reset}>确认清除</button></div></div>
        : <button className="text-button danger" disabled={busy} onClick={() => setResetConfirm(true)}>清除 AI 设置和密钥</button>}
    </div></details>
  </section>;
}

/** Tokens as the service counted them. Money only with prices the learner typed in: the app knows none. */
function UsagePanel() {
  const [price, setPrice] = useState<Price>({ input: 0, output: 0 });
  const [usage, setUsage] = useState<ReturnType<typeof usageSummary> | null>(null);
  useEffect(() => { setPrice(loadPrice()); setUsage(usageSummary()); }, []);
  if (!usage) return null;
  const change = (patch: Partial<Price>) => { const next = { ...price, ...patch }; setPrice(next); savePrice(next); };
  const show = (count: number) => count >= 10000 ? `${(count / 10000).toFixed(1)} 万` : String(count), priced = price.input > 0 || price.output > 0;
  return <details className="fold"><summary>用了多少<span className="fold-meta">{priced ? `本月约 ${costOf(usage.month, price).toFixed(2)} 元` : `本月 ${usage.month.calls} 次`}</span></summary><div className="more-list">
    <p>今天 {usage.today.calls} 次，{show(usage.today.input + usage.today.output)} token。本月 {usage.month.calls} 次，读 {show(usage.month.input)}、写 {show(usage.month.output)} token。</p>
    <p>想看花了多少钱，填上服务商的单价（元 / 百万 token）：</p>
    <div className="card-actions"><label>读（输入）<input type="number" min={0} step="any" value={price.input || ''} onChange={(event) => change({ input: Math.max(0, Number(event.target.value)) })} /></label><label>写（输出）<input type="number" min={0} step="any" value={price.output || ''} onChange={(event) => change({ output: Math.max(0, Number(event.target.value)) })} /></label></div>
    <small>次数和 token 是服务商报的数，只存在这台设备上。钱是按你填的单价估算的，以服务商账单为准。</small>
  </div></details>;
}

/** Is this model good enough for the job? Ten small tasks, judged by the app's own rules, with the answers to look at. */
function CheckPanel() {
  const [results, setResults] = useState<CheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState('');
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  async function run() {
    stop.current = false;
    setResults([]);
    setCopied('');
    setRunning(true);
    try { await checkModel((result) => setResults((all) => [...all, result]), () => stop.current); } finally { setRunning(false); }
  }
  const passed = results.filter((result) => result.ok).length, over = !running && results.length > 0;
  return <details className="fold"><summary>测一测这个模型<span className="fold-meta">{over ? `${passed} / ${results.length}` : ''}</span></summary><div className="stack">
    <p>让它做 {CHECKS} 件 App 里真会用到的事，看看能不能胜任。会发 {CHECKS} 次请求，用的是固定的句子，不会改你的任何东西。</p>
    {results.length ? <ul className="check-list">{results.map((result) => <li key={result.name} className={result.ok ? 'ok' : 'bad'}><details><summary>{result.ok ? '✓' : '✗'} {result.name}<small>{result.seconds} 秒</small></summary>{result.detail ? <p>{result.detail}</p> : null}{result.answer ? <pre>{result.answer}</pre> : null}</details></li>)}</ul> : null}
    {over ? <p role="status">{results.length < CHECKS || results.some((result) => !result.answer) ? '没有测完，还不能下结论。看看上面的原因，再测一次。' : passed >= CHECKS - 1 ? '能胜任。' : passed >= CHECKS - 3 ? '大体能用，偶尔会出错。' : '不太合适，建议换一个模型。'}</p> : null}
    <button className="secondary-button" onClick={() => running ? stop.current = true : run()}>{running ? `停下（${results.length} / ${CHECKS}）` : over ? '再测一次' : '开始测'}</button>
    {over ? <button className="text-button center" onClick={() => navigator.clipboard.writeText(results.map((result) => `${result.ok ? '通过' : '没过'} ${result.name}（${result.seconds} 秒）${result.detail}\n${result.answer}`).join('\n\n')).then(() => setCopied('已复制。'), () => setCopied('没有复制成功。'))}>{copied || '复制结果'}</button> : null}
  </div></details>;
}
