'use client';
import {useEffect,useRef} from 'react';
import {createActiveClock} from '@/lib/active-clock';
export function useActiveClock(key:string,enabled=true){
 const clock=useRef<ReturnType<typeof createActiveClock>|null>(null);
 if(!clock.current)clock.current=createActiveClock();
 useEffect(()=>{clock.current!.reset();},[key]);
 useEffect(()=>{const update=()=>document.hidden||!enabled?clock.current!.pause():clock.current!.resume();update();document.addEventListener('visibilitychange',update);return()=>{clock.current!.pause();document.removeEventListener('visibilitychange',update);};},[enabled,key]);
 return clock.current;
}
