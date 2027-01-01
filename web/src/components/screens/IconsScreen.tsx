'use client';
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { clearIcons, iconOf, launcherPicture, saveIcon } from '@/lib/icon-pictures';
import { ICON_PLACES, type IconPlace } from '@/lib/icons';
import { systemLook } from '@/lib/system-look';
import { changeCompanion, useCompanion } from '../companion/useCompanion';
import { showIcons, SlotIcon, useOwnIcons } from '../SlotIcon';

const PLACES = Object.keys(ICON_PLACES) as IconPlace[];

/** Every icon that can be another picture. Tapping one opens the phone's own picture chooser. */
export function IconsScreen() {
  const who = useCompanion(), own = useOwnIcons();
  const [message, setMessage] = useState('');
  const [phone, setPhone] = useState(false);
  useEffect(() => { setPhone(Capacitor.isNativePlatform()); }, []);
  const mine = PLACES.filter((place) => own[place]);
  async function run(work: () => Promise<unknown>, done = '') { setMessage(''); try { await work(); setMessage(done); } catch (reason) { setMessage(reason instanceof Error ? reason.message : '没有成功，请重试。'); } }
  const choose = (place: IconPlace, file: File | undefined) => { if (file) run(async () => showIcons(await saveIcon(place, await iconOf(file))), `“${ICON_PLACES[place].name}”换好了。`); };
  return <section className="stack">
    {who ? <div className="segmented" role="group" aria-label="图标样式">
      <button aria-pressed={!who.plainIcons} onClick={() => run(() => changeCompanion({ plain_icons: false }))}>跟着{who.companion.short}</button>
      <button aria-pressed={who.plainIcons} onClick={() => run(() => changeCompanion({ plain_icons: true }))}>简洁线条</button>
    </div> : null}
    <div className="icon-grid" role="group" aria-label="选一个图标来换">
      {PLACES.map((place) => <div className="icon-pick" key={place}>
        <label><span className="icon-stage"><SlotIcon place={place} size={40} /></span>{ICON_PLACES[place].name}<input className="sr-only" type="file" accept="image/*" aria-label={`给“${ICON_PLACES[place].name}”换图片`} onChange={(event) => { choose(place, event.target.files?.[0]); event.target.value = ''; }} /></label>
        {own[place] ? <button className="text-button" aria-label={`“${ICON_PLACES[place].name}”用回原来的`} onClick={() => run(async () => showIcons(await saveIcon(place)))}>用回原来的</button> : null}
      </div>)}
    </div>
    {message ? <p role="status" className="tip center">{message}</p> : <p className="tip center">点一个图标，选张自己的图。会裁成正方形，只存在这台设备上。</p>}
    {mine.length > 1 ? <button className="secondary-button" onClick={() => run(async () => { await clearIcons(); showIcons({}); }, '都用回原来的了。')}>全部用回原来的</button> : null}
    {phone ? <section className="panel stack">
      <h2>手机桌面上的图标</h2>
      {who ? <label><input type="checkbox" checked={!who.keepLauncher} onChange={(event) => run(() => changeCompanion({ keep_launcher: !event.target.checked }), '离开应用后换上。')} />跟着{who.companion.short}变</label> : null}
      <label className="file-button">用自己的图片放一个到桌面<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) run(async () => { const { asked } = await systemLook.pin({ picture: await launcherPicture(file) }); if (!asked) throw Error('这台手机的桌面不支持。'); }); }} /></label>
      <small>跟着形象变的图标会在你离开应用后换上，有的桌面要等几秒，还可能挪个位置。</small>
    </section> : null}
  </section>;
}
