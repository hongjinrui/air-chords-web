const hit=(step,action,extra={})=>({step,action,...extra});
export const METERS={
 '4/4':{beats:4,division:2,labels:['1','与','2','与','3','与','4','与'],beatName:'四分音符'},
 '3/4':{beats:3,division:2,labels:['1','与','2','与','3','与'],beatName:'四分音符'},
 '6/8':{beats:2,division:3,labels:['1','la','li','2','la','li'],beatName:'附点四分音符（大拍）'}
};
export const PATTERNS=[
 {id:'down-4',name:'四拍入门',meter:'4/4',kind:'strum',description:'每拍一次下扫；第一拍略重。',events:[hit(0,'down',{accent:true}),hit(2,'down'),hit(4,'down'),hit(6,'down')]},
 {id:'pop-8',name:'流行八分',meter:'4/4',kind:'strum',description:'下、空、下上、空上、下上。空拍缓慢回位，不做发力扫弦。',events:[hit(0,'down',{accent:true}),hit(2,'down'),hit(3,'up'),hit(5,'up'),hit(6,'down'),hit(7,'up')]},
 {id:'pop-cut',name:'流行切音',meter:'4/4',kind:'strum',description:'第2、4拍切断余音；切音本身不发新音。',events:[hit(0,'down',{accent:true}),hit(2,'cut'),hit(3,'up'),hit(4,'down'),hit(6,'cut'),hit(7,'up')]},
 {id:'pop-chuck',name:'流行拍弦',meter:'4/4',kind:'strum',description:'第2、4拍发嚓声并收音；拍弦和安静止音是两种动作。',events:[hit(0,'down',{accent:true}),hit(2,'chuck'),hit(3,'up'),hit(4,'down'),hit(6,'chuck'),hit(7,'up')]},
 {id:'muted-8',name:'八分闷扫',meter:'4/4',kind:'strum',description:'每个八分音符发出短促闷音，1、3拍稍重。',events:Array.from({length:8},(_,step)=>hit(step,step%2?'up':'down',{palmMute:true,accent:step===0||step===4}))},
 {id:'arp-8',name:'八分分解',meter:'4/4',kind:'arpeggio',description:'低音、3、2、3、1、3、2、3弦。低音弦随和弦自动选择。',events:['bass',3,2,3,1,3,2,3].map((string,step)=>hit(step,'pluck',{string,accent:step===0}))},
 {id:'waltz-3',name:'三拍圆舞曲',meter:'3/4',kind:'arpeggio',description:'第一拍低音，第2、3拍轻拨高音三弦。',events:[hit(0,'pluck',{string:'bass',accent:true}),hit(2,'pluck',{strings:[3,2,1]}),hit(4,'pluck',{strings:[3,2,1]})]},
 {id:'sway-6',name:'六八摇摆',meter:'6/8',kind:'arpeggio',description:'两大拍、每拍三等分：低音、3、2、1、2、3弦。速度按大拍计算。',events:['bass',3,2,1,2,3].map((string,step)=>hit(step,'pluck',{string,accent:step===0||step===3}))}
];
export function getPattern(id){const p=PATTERNS.find(p=>p.id===id);if(!p)throw new Error('未知节奏型：'+id);return p;}
export function actionLabel(event){if(!event)return '—';if(event.action==='cut')return '止';if(event.action==='chuck')return 'X拍';if(event.action==='rest')return '—';const prefix=event.palmMute?'闷':'';if(event.action==='down')return prefix+'下';if(event.action==='up')return prefix+'上';if(event.action==='pluck')return prefix+'拨'+(event.strings?.join('+')??(event.string==='bass'?'低':event.string));return '?';}
export function patternPlan(patternId){const p=getPattern(patternId),m=METERS[p.meter];return {meter:p.meter,division:m.division,steps:m.labels.map((label,localStep)=>({bar:0,localStep,label,pattern:p.id,chord:null,events:p.events.filter(e=>e.step===localStep)}))};}

// Queue Web Audio events ahead; drawing and hand inference do not set the clock.
export class AudioTransport{
 constructor({context,onEvent,onPulse=()=>{},onStep=()=>{},onCancel=()=>{},onFinish=()=>{},setTimer=(fn,ms)=>setTimeout(fn,ms),clearTimer=id=>clearTimeout(id),lookahead=.15,interval=25}){Object.assign(this,{context,onEvent,onPulse,onStep,onCancel,onFinish,setTimer,clearTimer,lookahead,interval});this.running=false;this.visualTimers=new Set();this.timer=null;this.runId=0;}
 start(plan,{bpm=84,loop=true,practice=false}={}){this.stop();if(!plan.steps.length)throw new Error('节奏中没有拍点。');Object.assign(this,{plan,bpm,loop,practice});this.stepSeconds=60/bpm/plan.division;this.startTime=this.context().currentTime+.08;this.nextOrdinal=0;this.running=true;this.runId++;this.pump();}
 scheduleVisual(time,info){const run=this.runId;let id;id=this.setTimer(()=>{this.visualTimers.delete(id);if(this.running&&run===this.runId)this.onStep(info);},Math.max(0,(time-this.context().currentTime)*1000));this.visualTimers.add(id);}
 pump(){
  if(!this.running)return;const now=this.context().currentTime,earliest=Math.max(0,Math.ceil((now-this.startTime-.01)/this.stepSeconds));if(this.nextOrdinal<earliest)this.nextOrdinal=earliest;
  while(this.running){const ordinal=this.nextOrdinal,time=this.startTime+ordinal*this.stepSeconds;if(time>=now+this.lookahead)break;
   if(!this.loop&&ordinal>=this.plan.steps.length){const run=this.runId;let end;end=this.setTimer(()=>{this.visualTimers.delete(end);if(this.running&&run===this.runId){this.running=false;this.clearTimer(this.timer);this.timer=null;this.onFinish();}},Math.max(0,(time-now)*1000));this.visualTimers.add(end);return;}
   const index=ordinal%this.plan.steps.length,step=this.plan.steps[index],info={...step,index,ordinal,time,cycle:Math.floor(ordinal/this.plan.steps.length),practice:this.practice};
   this.onPulse(time,info);if(!this.practice)for(const event of step.events)this.onEvent(event,time,info);this.scheduleVisual(time,info);this.nextOrdinal++;
  }
  const run=this.runId;this.timer=this.setTimer(()=>{if(run===this.runId)this.pump();},this.interval);
 }
 reschedule({bpm=this.bpm}={}){if(this.paused){this.bpm=bpm;this.stepSeconds=60/bpm/this.plan.division;return;}if(!this.running)return;const now=this.context().currentTime,phase=(now-this.startTime)/this.stepSeconds;this.onCancel(now+.02,false);this.clearTimer(this.timer);for(const t of this.visualTimers)this.clearTimer(t);this.visualTimers.clear();this.bpm=bpm;this.stepSeconds=60/bpm/this.plan.division;this.startTime=now-phase*this.stepSeconds;this.nextOrdinal=Math.max(0,Math.ceil(phase+.025/this.stepSeconds));this.runId++;this.pump();}
 get position(){return this.paused?this.pausedPhase:(this.context()?.currentTime-this.startTime)/this.stepSeconds;}
 pause(){if(!this.running)return;const phase=this.position;this.stop();this.pausedPhase=phase;this.paused=true;}
 resume(){if(!this.paused)return;const phase=this.pausedPhase;this.paused=false;this.running=true;this.startTime=this.context().currentTime-phase*this.stepSeconds;this.nextOrdinal=Math.max(0,Math.ceil(phase+.025/this.stepSeconds));this.runId++;this.pump();}
 stop(){this.running=false;this.paused=false;this.pausedPhase=null;this.runId++;if(this.timer!==null)this.clearTimer(this.timer);this.timer=null;for(const t of this.visualTimers)this.clearTimer(t);this.visualTimers.clear();this.onCancel(this.context()?.currentTime??0,true);}
}
