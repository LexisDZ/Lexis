'use client';
type Handler = () => boolean;
const handlers: Handler[] = [];
/**
 * One place for "back" on Android. The shell calls `window.lexisHandleBack()`; whatever opened last answers first (a
 * sheet, a question in the guide), then the router. It returns false only at home, where the key leaves the app. The
 * WebView's own back list is not used: it skips every entry made without a tap, such as the round opened after the guide.
 */
export function onBack(handler: Handler): () => void {
  handlers.push(handler);
  (window as unknown as { lexisHandleBack?: () => boolean }).lexisHandleBack = () => [...handlers].reverse().some((item) => item());
  return () => { handlers.splice(handlers.indexOf(handler), 1); };
}
