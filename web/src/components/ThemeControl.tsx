'use client';
import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
const systemLook = registerPlugin<{ apply(options: { dark: boolean }): Promise<void> }>('SystemLook');
type Theme = 'system' | 'light' | 'dark';
export function ThemeControl({ hidden = false }: { hidden?: boolean }) {
  const [theme, setTheme] = useState<Theme>('system');
  useEffect(() => {
    let preference: Theme = 'system';
    try { const saved = localStorage.getItem('lexis-theme'); if (saved === 'light' || saved === 'dark') preference = saved; } catch {}
    setTheme(preference);
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { const dark = preference === 'dark' || (preference === 'system' && media.matches); document.documentElement.dataset.theme = dark ? 'dark' : 'light'; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0b0d' : '#eef1f7'); if (Capacitor.isNativePlatform()) systemLook.apply({ dark }).catch(() => {}); };
    const change = (event: Event) => { preference = (event as CustomEvent<Theme>).detail; setTheme(preference); apply(); };
    apply(); media.addEventListener('change', apply); window.addEventListener('lexis-theme', change);
    return () => { media.removeEventListener('change', apply); window.removeEventListener('lexis-theme', change); };
  }, []);
  function choose(value: Theme) { setTheme(value); try { localStorage.setItem('lexis-theme', value); } catch {} window.dispatchEvent(new CustomEvent('lexis-theme', { detail: value })); }
  // Clearer to read and lighter on slow phones. Follows the system's own setting until the learner picks one.
  const [plain, setPlain] = useState(false);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem('lexis-glass'); } catch {}
    setPlain(saved ? saved === 'off' : matchMedia('(prefers-reduced-transparency: reduce)').matches);
  }, []);
  useEffect(() => { document.documentElement.dataset.glass = plain ? 'off' : 'on'; }, [plain]);
  function choosePlain(value: boolean) { setPlain(value); try { localStorage.setItem('lexis-glass', value ? 'off' : 'on'); } catch {} }
  return hidden ? null : <section className="panel stack">
    <div className="segmented" role="group" aria-label="外观模式">{([{ id: 'system', label: '跟随系统' }, { id: 'light', label: '浅色' }, { id: 'dark', label: '深色' }] as const).map((option) => <button key={option.id} aria-pressed={theme === option.id} onClick={() => choose(option.id)}>{option.label}</button>)}</div>
    <label><input type="checkbox" checked={plain} onChange={(event) => choosePlain(event.target.checked)} />减少透明效果</label>
  </section>;
}
