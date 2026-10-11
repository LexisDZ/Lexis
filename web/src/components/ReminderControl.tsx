'use client';
import { useEffect,useState } from 'react';
import { Capacitor,registerPlugin } from '@capacitor/core';
const reminder=registerPlugin<{schedule(options:{at:number}):Promise<void>;cancel():Promise<void>;status():Promise<{at:number}>}>('LearningReminder');
export function ReminderControl(){
 const [time,setTime]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[at,setAt]=useState(0);
 useEffect(()=>{if(Capacitor.isNativePlatform())reminder.status().then(x=>setAt(x.at)).catch(()=>{});},[]);
 if(!Capacitor.isNativePlatform())return null;
 return <section className="panel stack"><h3>下次学习提醒</h3><p>本机一次性通知，系统省电可能延后；随时可以取消。</p>{at>Date.now()?<p>已安排：{new Date(at).toLocaleString()}</p>:null}<label>提醒时间<input type="datetime-local" value={time} onChange={e=>setTime(e.target.value)}/></label><button className="secondary-button" disabled={busy||!time} onClick={async()=>{setBusy(true);try{const value=new Date(time).getTime();await reminder.schedule({at:value});setAt(value);setMessage('提醒已安排。');}catch(e){setMessage(e instanceof Error?e.message:'提醒未安排');}finally{setBusy(false);}}}>设置本机提醒</button><button className="text-button" disabled={busy||!at} onClick={async()=>{try{await reminder.cancel();setAt(0);setMessage('提醒已取消。');}catch{setMessage('取消失败，请重试。');}}}>取消提醒</button>{message?<p role="status">{message}</p>:null}</section>;
}
