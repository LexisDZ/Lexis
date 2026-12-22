'use client';
import { useEffect, useState } from 'react';
import { canRemind, nativeReminder, nextTime } from '@/lib/reminder';

const clockOf = (at: number) => { const date = new Date(at); return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`; };

/** A daily reminder with a time, in the settings. */
export function ReminderControl() {
  const [time, setTime] = useState('20:00');
  const [on, setOn] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (canRemind()) nativeReminder.status().then(({ at, daily }) => { if (at > Date.now() || daily) { setOn(true); setTime(clockOf(at)); } }).catch(() => {});
  }, []);
  if (!canRemind()) return null;
  async function apply(next: boolean, at = time) {
    setBusy(true);
    setMessage('');
    try {
      if (next) await nativeReminder.schedule({ at: nextTime(at), daily: true }); else await nativeReminder.cancel();
      setOn(next);
      setMessage(next ? `好，每天 ${at} 提醒你。当天学过了就不打扰。` : '不再提醒。');
    } catch (error) { setMessage(error instanceof Error ? error.message : '没有设成，请重试。'); } finally { setBusy(false); }
  }
  return <section className="panel stack">
    <label className="switch-row"><input type="checkbox" checked={on} disabled={busy} onChange={(event) => apply(event.target.checked)} />每天提醒我</label>
    {on ? <label>几点<input type="time" value={time} disabled={busy} onChange={(event) => { if (!event.target.value) return; setTime(event.target.value); apply(true, event.target.value); }} /></label> : null}
    {message ? <p role="status">{message}</p> : null}
  </section>;
}

const OFFERED = 'lexis-reminder-offered';
/** After a round, twice at most: the same time tomorrow, with one tap. */
export function ReminderOffer() {
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!canRemind()) return;
    nativeReminder.status().then(({ at, daily }) => {
      const offered = Number(localStorage.getItem(OFFERED) ?? 0);
      if (daily || at > Date.now() || offered >= 2) return;
      localStorage.setItem(OFFERED, String(offered + 1));
      setShow(true);
    }).catch(() => {});
  }, []);
  if (!show) return null;
  if (message) return <p className="tip" role="status">{message}</p>;
  const time = clockOf(Date.now());
  return <button className="text-button" onClick={() => nativeReminder.schedule({ at: nextTime(time), daily: true }).then(() => setMessage(`好，每天 ${time} 提醒你，可以在设置里改。`)).catch((error) => setMessage(error instanceof Error ? error.message : '没有设成。'))}>每天这个时候提醒我</button>;
}
