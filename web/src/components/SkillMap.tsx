'use client';
import {buildSkillMap} from '@/lib/skill-map';
import type {AttemptRecord} from '@/lib/types';
import type {PracticeEvent} from '@/lib/learning-extension';
export function SkillMap({attempts,events}:{attempts:AttemptRecord[];events:PracticeEvent[]}){
 return <details className="fold"><summary>各项练得怎么样</summary><div className="skill-list">{buildSkillMap(attempts,events).map(row=><div key={row.id}><strong>{row.label}</strong><small>{row.status}</small><span>{row.measured?`对 ${row.correct} / ${row.measured}`:''}</span>{row.attempts?<small>练过 {row.attempts} 次{row.assisted?`，看过提示 ${row.assisted} 次`:''}{row.reconstruction?`，造句 ${row.reconstruction} 次`:''}{row.delayed?`，隔天抽查 ${row.delayed} 次`:''}</small>:null}</div>)}<small>对错只算没看提示、能自动核对的。</small></div></details>;
}
