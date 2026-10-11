'use client';
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
export function OfflineWebControl(){
 const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);
 if(Capacitor.isNativePlatform())return null;
 return <section className="panel stack"><h3>浏览器离线使用</h3><p>先在线缓存此版本，下次断网也能打开。缓存仅含静态资源。</p><button className="secondary-button" disabled={busy} onClick={async()=>{setBusy(true);try{if(!('serviceWorker'in navigator))throw Error();await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;setMessage('离线资源已准备好。');}catch{setMessage('缓存失败，请使用 HTTPS 或本地开发地址后重试。');}finally{setBusy(false);}}}>准备离线资源</button>{message?<p role="status">{message}</p>:null}</section>;
}
