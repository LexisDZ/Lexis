export const PRACTICE_PATH = [
 {label:'讲给朋友',context:'给朋友讲一个真实的决定',instruction:'写 2–3 句。'},
 {label:'换个场合',context:'给同事提出一个工作建议',instruction:'重新写一段，别照抄上一段。'},
 {label:'说得更简单',context:'讲给不了解情况的人听',instruction:'用更简单的英语说一遍上一段。'},
] as const;
export function practicePathPrompt(word:string,index:number){const step=PRACTICE_PATH[index];if(!step)throw Error('无效练习步骤');return `用 ${word}，${step.context}。${step.instruction}`;}
