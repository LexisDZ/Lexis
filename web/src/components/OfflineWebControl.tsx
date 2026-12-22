'use client';
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
export function OfflineWebControl(){
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 if(Capacitor.isNativePlatform())return null;
 return <details className="fold"><summary>断网也能打开</summary><div className="stack"><p>先联网存一份，下次断网时这个网页也能打开。</p><button className="secondary-button" disabled={busy} onClick={async()=>{setBusy(true);try{if(!('serviceWorker'in navigator))throw Error();await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;setMessage('存好了。');}catch{setMessage('没有存成，请用 HTTPS 或本地地址打开后重试。');}finally{setBusy(false);}}}>存到浏览器</button>{message?<p role="status">{message}</p>:null}</div></details>;
}
