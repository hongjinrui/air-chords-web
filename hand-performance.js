const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));

// These thresholds are regression-tested heuristics, not measured human accuracy.
// All motion units are palm widths / second, so distance from camera is normalized.
export class HandPerformance {
 constructor(){this.reset();}
 reset(){this.lastSeen=-Infinity;this.last=null;this.readySince=null;this.ready=false;this.fistFrames=0;this.fistLatched=false;this.stroke=null;this.lastAttack=-Infinity;this.lastMotion=-Infinity;this.muted=false;this.clearFingers();}
 clearFingers(){this.fingers=Array.from({length:4},()=>({armed:false,open:0,closed:0,peak:0,speed:0,last:-Infinity}));this.pending=[];this.pendingAt=null;}
 update(state,now,{calibration=null,bassString=5,sensitivity='standard'}={}){
  const r=state.right,out={handled:true,action:null,string:null,strings:null,hint:'张掌停稳一下，再开始',muted:this.muted,muteChanged:false,ready:this.ready};
  if(!(r?.geometryValid??r?.valid)){this.reset();return out;}
  if(now-this.lastSeen>220){this.reset();}this.lastSeen=now;
  const scores=r.longScores,profile=calibration?.performance??{open:[.42,.65,.65,.65],close:[.16,.28,.28,.28]},raw=[r.thumbMetric,...scores.slice(0,3)],p=r.palm??{x:.5,y:.5},span=Math.max(.035,r.imageSpan??.15);
  const normalized=raw.map((v,j)=>clamp((v-(profile.closedValues?.[j]??profile.close[j]))/Math.max(.1,(profile.openValues?.[j]??profile.open[j])-(profile.closedValues?.[j]??profile.close[j]))));
  const last=this.last,dt=last?clamp((now-last.time)/1000,.016,.12):.032;
  const vx=last?(p.x-last.x)*(state.aspect??1)/span/dt:0,vy=last?(p.y-last.y)/span/dt:0,speed=Math.hypot(vx,vy);
  const accel=last?(Math.abs(vy)-Math.abs(last.vy))/dt:0;
  const open=raw.every((v,j)=>v>=profile.open[j])&&scores[3]>(profile.pinkyOpen??.55);
  this.last={x:p.x,y:p.y,time:now,vy,values:normalized};
  const bridge=calibration?.bridge;
  if(bridge){const offset=(p.x-bridge.x)*bridge.direction;const muted=offset>(this.muted?bridge.leave:bridge.enter);if(muted!==this.muted){this.muted=muted;out.muteChanged=true;this.clearFingers();this.stroke=null;this.lastMotion=now;}out.muted=this.muted;}
  if(!this.ready){
   if(open&&speed<1.5){if(this.readySince===null)this.readySince=now;if(now-this.readySince>=120)this.ready=true;}else this.readySince=null;
   out.ready=this.ready;if(!this.ready)return out;
  }
  out.ready=true;
  // Whole fist reserves the little finger as a control discriminator. p+i is free.
  const fourClosed=scores.slice(0,3).every((v,j)=>v<=profile.close[j+1])&&scores[3]<=(profile.pinkyClose??.32),fist=fourClosed&&raw[0]<=profile.close[0],chuckPose=fourClosed&&raw[0]>=profile.open[0];
  if(fist){this.clearFingers();this.stroke=null;out.hint='握拳止音；张开后继续';if(++this.fistFrames>=2&&!this.fistLatched){out.action='cut';this.fistLatched=true;}return out;}
  this.fistFrames=0;this.fistLatched=false;
  // Translation is not finger picking. It also cancels any pending coactivation.
  if(speed>1.5){this.lastMotion=now;this.clearFingers();}
  if(open||chuckPose){
   out.hint=chuckPose?'四指收拢、拇指在外：短促下拍发嚓声':this.muted?'外侧闷音区：扫弦或拨弦发短音':'快扫发声，缓慢回位不弹；手腕停稳可拨弦';
   const dir=Math.sign(vy),threshold={sensitive:1.9,standard:2.5,steady:3.2}[sensitivity]??2.5;
   if(!this.stroke)this.stroke={anchor:p.y,extreme:p.y,direction:0,fired:false,peak:0,accel:0,lastMove:now};
   const s=this.stroke;
   if(speed>22){this.stroke=null;return out;} // tracking jump
   if(!s.direction&&Math.abs(p.y-s.anchor)>span*.09)s.direction=Math.sign(p.y-s.anchor);
   if(s.direction){
    s.extreme=s.direction>0?Math.max(s.extreme,p.y):Math.min(s.extreme,p.y);
    if(dir===-s.direction&&Math.abs(p.y-s.extreme)>span*.13){s.anchor=s.extreme;s.direction=dir;s.extreme=p.y;s.fired=false;s.peak=0;s.accel=0;}
    s.peak=Math.max(s.peak,Math.abs(vy));s.accel=Math.max(s.accel,accel);
    if(Math.abs(vy)>.6)s.lastMove=now;
    if(dir===s.direction&&!s.fired&&Math.abs(p.y-s.anchor)>span*.27&&s.peak>=threshold&&(s.accel>7||s.peak>threshold*1.4)&&Math.abs(vy)>.75*threshold&&Math.abs(vx)<Math.abs(vy)*1.25&&now-this.lastAttack>=130){
     s.fired=true;this.lastAttack=now;this.clearFingers();
     if(!chuckPose||s.direction>0){out.action=chuckPose?'chuck':s.direction>0?'down':'up';out.velocity=clamp(.46+s.peak*.055,.5,.98);out.spread=clamp(.034-s.peak*.0028,.008,.028);out.hint=chuckPose?'拍弦 · 嚓':(out.action==='down'?'下扫':'上扫')+' · '+(out.velocity>.78?'较强':'较轻');}
    }
   }
   if(speed<.4&&now-s.lastMove>120)this.stroke=null;
  }else this.stroke=null;
  if(chuckPose){this.clearFingers();return out;}
  if(speed>1.5||now-this.lastMotion<90)return out;
  for(let j=0;j<4;j++){
   const f=this.fingers[j],value=raw[j];f.peak=Math.max(f.peak,normalized[j]);
   if(last&&f.armed)f.speed=Math.max(f.speed,(last.values[j]-normalized[j])/dt);
   if(value>=profile.open[j]){f.closed=0;if(++f.open>=2){f.armed=true;f.peak=normalized[j];f.speed=0;}}
   else if(value<=profile.close[j]){f.open=0;if(f.armed&&++f.closed>=2&&now-f.last>=130){f.armed=false;f.closed=0;f.last=now;this.pending.push({finger:j,string:[bassString,3,2,1][j],amplitude:f.peak-normalized[j],speed:f.speed});if(this.pendingAt===null)this.pendingAt=now;}}
   else{f.open=0;f.closed=0;}
  }
  if(this.pendingAt!==null&&now-this.pendingAt>=55){
   let hits=this.pending;this.pending=[];this.pendingAt=null;
   // Suppress only a much weaker adjacent motion accompanying a dominant ring
   // attack. Similar-strength concurrent attacks remain an intentional group.
   const ring=hits.find(h=>h.finger===3);if(ring)hits=hits.filter(h=>h.finger!==2||!(ring.speed>h.speed*1.8&&ring.amplitude>h.amplitude*1.2));
   const strings=[...new Set(hits.map(h=>h.string))];out.action='pluck';if(strings.length===1)out.string=strings[0];else out.strings=strings;
   out.hint=strings.length===1?'拨第'+strings[0]+'弦':'合拨'+strings.join('、')+'弦';
  }
  return out;
 }
}
