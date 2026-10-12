export interface ConversationTurn { role:'user'|'assistant';text:string; }
export interface ConversationReply {reply:string;feedback:string;next_question:string;}
export function conversationPrompt(goal:string,history:ConversationTurn[],input:string){
 if(!goal.trim()||goal.length>200||!input.trim()||input.length>2000||history.length>20)throw Error('请填写目标和不超过2000字的回答；每轮对话最多10次交流。');
 const context={task:'Continue a goal-directed English conversation. Respond to the learner, provide one brief correction without inventing an error, and ask a contextual follow-up. Do not score mastery.',goal,history,input,contract:{reply:'English response',feedback:'Concise Chinese feedback or no correction needed',next_question:'English follow-up question'}};
 const prompt=JSON.stringify(context);if(prompt.length>11500)throw Error('本轮上下文已满，请开始新对话。');return prompt;
}
export function parseConversationReply(raw:string):ConversationReply{
 const r=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''));
 if(!r||['reply','feedback','next_question'].some(key=>typeof r[key]!=='string'||!r[key].trim()||r[key].length>2000))throw Error('对话回复格式无效。');return r;
}
