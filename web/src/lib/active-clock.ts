// Count visible task time, never time spent with the application in background.
export function createActiveClock(now:()=>number=()=>performance.now()){
 let total=0,start=now(),running=true;
 return {pause(){if(running){total+=Math.max(0,now()-start);running=false;}},resume(){if(!running){start=now();running=true;}},reset(){total=0;start=now();},elapsed(){return Math.min(86400000,Math.round(total+(running?Math.max(0,now()-start):0)));}};
}
