'use client';
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { festivalOf, greetingOf, hasPose, lineOf, REACT, type ActiveCompanion, type Reaction } from '@/lib/companions';
import { Figure } from './useCompanion';

const PLACE = 'lexis-companion-place';
/** Side of the screen and how far down, from 0 to 1, between the title and the tab bar. */
interface Place { side: 'left' | 'right'; y: number; }
/** Beside the ring on the home page, where nothing else stands. */
const START: Place = { side: 'right', y: .14 };
const readPlace = (): Place => { try { const saved = JSON.parse(localStorage.getItem(PLACE) ?? ''); if (['left', 'right'].includes(saved.side) && saved.y >= 0 && saved.y <= 1) return { side: saved.side, y: saved.y }; } catch {} return START; };
const QUIET = 120000, HOLD = 450, MOVED = 7;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Said hello since the app was opened. */
let greeted = '';

/**
 * The figure on the screen. One tap opens the agent. It can be dragged to any height on either side, patted by holding
 * it, and it falls asleep when nothing happens. `peek`: on a screen with something to read or answer it only looks round
 * the edge, inside the empty margin.
 */
export function CompanionPet({ who, peek, busy, greet, onAsk }: { who: ActiveCompanion; peek: boolean; /** The agent is working in the background. */ busy: boolean; /** A good moment for a first hello. */ greet: boolean; onAsk: () => void }) {
  const { companion, form } = who, { id } = companion;
  const [place, setPlace] = useState<Place>(START);
  const [pose, setPose] = useState('idle');
  const [says, setSays] = useState('');
  const [out, setOut] = useState(false);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLButtonElement>(null), back = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), hush = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), last = useRef(0), misses = useRef(0), hits = useRef(0);
  const grip = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean; held: boolean; turns: number; way: number; at: number; hold: ReturnType<typeof setTimeout> } | null>(null);
  const quiet = useRef(false);
  useEffect(() => { setPlace(readPlace()); }, []);

  /** A pose for a while, then the resting one. */
  const act = useCallback((next: string, ms: number, words = '') => {
    clearTimeout(back.current);
    setPose(next);
    back.current = setTimeout(() => { setPose('idle'); setOut(false); }, ms);
    if (words) { clearTimeout(hush.current); setSays(words); hush.current = setTimeout(() => setSays(''), Math.max(2600, ms)); }
  }, []);
  useEffect(() => () => { clearTimeout(back.current); clearTimeout(hush.current); }, []);

  // Another character introduces itself; the same one says hello once per opening of the app.
  useEffect(() => {
    if (!greet || greeted === id) return;
    const timer = setTimeout(() => { greeted = id; const { pose: hello, text } = greetingOf(companion); act(hello, 5200, text); }, 700);
    return () => clearTimeout(timer);
  }, [greet, id, companion, act]);

  useEffect(() => {
    const seen = (event: Event) => {
      const what = (event as CustomEvent<Reaction>).detail;
      last.current = Date.now();
      if (what === 'done') { setOut(true); act('proud', 4600, lineOf(companion, 'done')); }
      // Every fifth right answer gets a word; the others a hop.
      else if (what === 'right') act('happy', 1700, ++hits.current % 5 ? '' : lineOf(companion, 'right'));
      // The first miss of a round and then every fourth: company, not a comment on everything.
      else act('forgiven', 2600, misses.current++ % 4 ? '' : lineOf(companion, 'missed'));
    };
    window.addEventListener(REACT, seen);
    return () => window.removeEventListener(REACT, seen);
  }, [companion, act]);

  // Small movements of its own while nothing happens, and sleep when it stays that way.
  useEffect(() => {
    if (calm() || peek || busy) return;
    let timer: ReturnType<typeof setTimeout>;
    const wake = () => { last.current = Date.now(); if (quiet.current) { quiet.current = false; setPose('idle'); } };
    last.current ||= Date.now();
    const next = () => {
      timer = setTimeout(() => {
        if (!document.hidden && !grip.current) {
          if (Date.now() - last.current > QUIET) { if (!quiet.current) { quiet.current = true; clearTimeout(back.current); setPose('sleeping'); } }
          else if (form === 'full') act(['calm', 'smile', 'laugh', 'shy'][Math.floor(Math.random() * 4)], 2600);
          else {
            // Dressed for a feast it does not blink: that picture is without the costume.
            const rest = [...festivalOf(new Date()) ? [] : ['idle-blink', 'idle-blink'], 'idle-2', 'idle-3', 'hum', 'stretch', 'drink', 'yawn', ...companion.own].filter((name) => hasPose(id, name)), chosen = rest[Math.floor(Math.random() * rest.length)];
            act(chosen, chosen === 'idle-blink' ? 220 : 3200);
          }
        }
        next();
      }, 5000 + Math.random() * 6000);
    };
    next();
    document.addEventListener('pointerdown', wake, true);
    document.addEventListener('keydown', wake, true);
    return () => { clearTimeout(timer); if (quiet.current) { quiet.current = false; setPose('idle'); } document.removeEventListener('pointerdown', wake, true); document.removeEventListener('keydown', wake, true); };
  }, [peek, busy, form, companion, id, act]);

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.button) return;
    const area = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = { x: event.clientX, y: event.clientY, dx: event.clientX - area.left, dy: event.clientY - area.top, moved: false, held: false, turns: 0, way: 0, at: event.clientX, hold: setTimeout(() => { if (grip.current && !grip.current.moved) { grip.current.held = true; act('pat', 2600, lineOf(companion, 'poke')); } }, HOLD) };
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const hand = grip.current;
    if (!hand || !box.current) return;
    if (!hand.moved && Math.hypot(event.clientX - hand.x, event.clientY - hand.y) < MOVED) return;
    if (!hand.moved) { hand.moved = true; clearTimeout(hand.hold); clearTimeout(back.current); setDragging(true); setSays(''); setPose('surprised'); }
    box.current.style.left = `${event.clientX - hand.dx}px`;
    box.current.style.top = `${event.clientY - hand.dy}px`;
    const step = event.clientX - hand.at;
    if (Math.abs(step) > 24) { const way = Math.sign(step); if (hand.way && way !== hand.way && ++hand.turns === 4) setPose('dizzy'); hand.way = way; hand.at = event.clientX; }
  }
  function up(event: PointerEvent<HTMLButtonElement>) {
    const hand = grip.current;
    if (!hand) return;
    clearTimeout(hand.hold);
    // The click that follows clears it; this is for a browser that sends none.
    setTimeout(() => { if (grip.current === hand) grip.current = null; }, 300);
    if (!hand.moved) { if (!hand.held) grip.current = null; return; }
    const area = box.current!.getBoundingClientRect(), style = getComputedStyle(box.current!), top = parseFloat(style.getPropertyValue('--pet-top')) || 0, room = window.innerHeight - top - (parseFloat(style.getPropertyValue('--pet-bottom')) || 0) - area.height;
    const next: Place = { side: area.left + area.width / 2 < window.innerWidth / 2 ? 'left' : 'right', y: Math.min(1, Math.max(0, (area.top - top) / Math.max(1, room))) };
    box.current!.style.left = box.current!.style.top = '';
    setPlace(next);
    try { localStorage.setItem(PLACE, JSON.stringify(next)); } catch {}
    setDragging(false);
    act(hand.turns >= 4 ? 'dizzy' : 'forgiven', hand.turns >= 4 ? 2800 : 1200);
    if (event.type === 'pointercancel') grip.current = null;
  }
  function tap() {
    // A drag and a pat end with a click of their own, which asks for nothing.
    const hand = grip.current;
    grip.current = null;
    if (hand?.moved || hand?.held) return;
    onAsk();
  }

  const edge = peek && !out && !dragging, resting = pose === 'idle';
  const feast = resting && !busy && form === 'q' ? festivalOf(new Date())?.pose : undefined;
  const shown = edge && form === 'q' ? `edge_${place.side}${resting ? '' : '_peek'}` : resting ? busy ? 'searching' : feast ?? 'idle' : pose;
  return <div className={`pet ${form} ${place.side} ${edge ? 'peek' : ''} ${dragging ? 'dragging' : ''}`} data-no-lookup="" style={{ '--pet-y': place.y } as CSSProperties}>
    <button ref={box} className="pet-body" aria-label={`${companion.name}：点一下问 AI`} data-act={resting ? undefined : pose} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={tap} onContextMenu={(event) => event.preventDefault()}>
      <Figure id={id} form={form} pose={shown} />
      {says && !dragging ? <span className="pet-says" aria-hidden="true">{says}</span> : null}
    </button>
  </div>;
}
