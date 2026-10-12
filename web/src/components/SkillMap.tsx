'use client';
import {buildSkillMap} from '@/lib/skill-map';
import type {AttemptRecord} from '@/lib/types';
import type {PracticeEvent} from '@/lib/learning-extension';
export function SkillMap({attempts,events}:{attempts:AttemptRecord[];events:PracticeEvent[]}){
 return <section className="panel stack"><h2>我的能力地图</h2><p>分别观察不同技能。记录数量不是掌握分数，开放产出保留待核对状态。</p>{buildSkillMap(attempts,events).map(row=><details className="fold" key={row.id}><summary><span>{row.label}<br/><small>{row.status}</small></span></summary><div className="stack"><p>练习 {row.attempts} 次 · 有提示 {row.assisted} 次 · 即时重建 {row.reconstruction} 次</p><p>{row.measured?`无提示确定性校验：${row.correct} / ${row.measured}`:'暂无无提示确定性测量'}</p><p>延迟测量 {row.delayed} 次</p></div></details>)}</section>;
}
