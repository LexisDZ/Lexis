import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Lexis — 离线英语练习',
  description: '在本机完成词汇回忆、阅读复述与间隔复习。',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#eef1f7',
  viewportFit: 'cover',
};

/** Before the first paint, or a dark phone would flash a light page. ThemeControl keeps it up to date afterwards. */
const FIRST_LOOK = "try{var d=document.documentElement,t=localStorage.getItem('lexis-theme'),g=localStorage.getItem('lexis-glass');d.dataset.theme=t==='dark'||t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';if(g==='off')d.dataset.glass='off'}catch(e){}";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: FIRST_LOOK }} /></head>
      <body>{children}</body>
    </html>
  );
}
