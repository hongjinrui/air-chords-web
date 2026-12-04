import {CHORDS} from './gestures.js?v=0.6.0';
import {scorePlan} from './scores.js?v=0.6.0';

export function gamePlan(score,{difficulty='easy',startBar=0}={}){
 const plan=scorePlan(score,{countIn:true,startBar});
 if(difficulty==='easy')for(const step of plan.steps){if(step.countIn)continue;const cut=step.events.find(e=>['cut','chuck'].includes(e.action));step.events=cut?[cut]:step.localStep%plan.division===0?[{step:step.localStep,action:'down',accent:step.localStep===0}]:[];}
 return plan;
}
export function buildTargets(plan){
 const targets=[];
 plan.steps.forEach((step,ordinal)=>{if(step.countIn)return;for(const event of step.events){if(event.action==='rest')continue;const chord=CHORDS.find(c=>c.name===step.chord),bass=6-chord.frets.findIndex(f=>f>=0);targets.push({id:targets.length,ordinal,bar:step.bar,localStep:step.localStep,chord:step.chord,action:event.action,muted:!!event.palmMute,strings:event.action==='pluck'?(event.strings??[event.string==='bass'?bass:event.string]):[],state:'pending'});}});
 return targets;
}

// Input and expiration share the same compensated musical position. Sound
// playback never awards points; only explicit player input reaches hit().
export class RhythmJudge{
 constructor(targets,{window=.5,onResult=()=>{}}={}){this.targets=targets.map(t=>({...t,state:'pending',received:new Set()}));this.window=window;this.onResult=onResult;this.hits=0;this.bad=0;this.misses=0;this.extras=0;this.combo=0;this.best=0;}
 get stats(){const attempts=this.hits+this.bad+this.misses+this.extras;return {total:this.targets.length,hits:this.hits,bad:this.bad,misses:this.misses,extras:this.extras,combo:this.combo,best:this.best,accuracy:attempts?Math.round(100*this.hits/attempts):0,score:Math.max(0,this.hits*100-this.extras*20)};}
 result(target,kind,reason,offset=0){if(target){target.state=kind;target.reason=reason;}if(kind==='hit'){this.hits++;this.combo++;this.best=Math.max(this.best,this.combo);}else if(kind!=='partial'){this.combo=0;if(kind==='bad')this.bad++;else if(kind==='miss')this.misses++;else if(kind==='extra')this.extras++;}const result={target,kind,reason,offset,stats:this.stats};this.onResult(result);return result;}
 advance(position){for(const t of this.targets)if(['pending','partial'].includes(t.state)&&position>t.ordinal+this.window)this.result(t,'miss','漏弹');}
 hit(position,input){
  if(!Number.isFinite(position)||!this.targets.length)return null;
  if(position<this.targets[0].ordinal-this.window)return null;
  this.advance(position);
  let target=null,distance=Infinity;for(const t of this.targets){const d=Math.abs(t.ordinal-position);if(d<distance){distance=d;target=t;}}
  if(distance>this.window)return this.result(null,'extra','拍点外的动作');
  const offset=position-target.ordinal;
  if(!['pending','partial'].includes(target.state))return this.result(null,'extra','重复弹奏',offset);
  if(input.sourceValid===false)return this.result(target,'bad','左手未稳定或未入镜',offset);
  if(!['cut','chuck'].includes(target.action)&&input.chord!==target.chord)return this.result(target,'bad',`和弦应为 ${target.chord}，当前 ${input.chord??'未识别'}`,offset);
  if(input.action!==target.action)return this.result(target,'bad','右手动作不符',offset);
  if(!['cut','chuck'].includes(target.action)&&!!input.muted!==target.muted)return this.result(target,'bad',target.muted?'这一拍需要闷音':'这一拍需要自然延音',offset);
  if(target.action==='pluck'){
   const strings=input.strings??[input.string];
   if(!strings.length||strings.some(s=>!target.strings.includes(s)||target.received.has(s)))return this.result(target,'bad','拨错弦或重复拨弦',offset);
   strings.forEach(s=>target.received.add(s));
   if(target.received.size<target.strings.length)return this.result(target,'partial','继续合拨其他弦',offset);
  }
  return this.result(target,'hit',Math.abs(offset)<this.window*.4?'精准命中':'命中',offset);
 }
}
