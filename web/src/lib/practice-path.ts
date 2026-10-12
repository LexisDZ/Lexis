export const PRACTICE_PATH = [
 {label:'建立表达',context:'给朋友解释一个真实决定',instruction:'用目标词写2–3句，表达一个清楚的意思。'},
 {label:'换个语境',context:'给同事提出一个工作建议',instruction:'不要照抄上一段，换角色和表达目的，仍使用同一目标词。'},
 {label:'简化重述',context:'向不了解背景的人说明',instruction:'用更简单的英语重述上一段，保留核心意思，再用目标词总结。'},
] as const;
export function practicePathPrompt(word:string,index:number){const step=PRACTICE_PATH[index];if(!step)throw Error('无效练习步骤');return `${step.label}：${step.context}。${step.instruction}目标词：${word}。`;}
