export const CHORDS = [
  {name:'C', full:'C 大三和弦', mood:'明亮', notes:'C · E · G', frets:[-1,3,2,0,1,0], fingers:[0,3,2,0,1,0]},
  {name:'Dm', full:'D 小三和弦', mood:'细腻', notes:'D · F · A', frets:[-1,-1,0,2,3,1], fingers:[0,0,0,2,3,1]},
  {name:'Em', full:'E 小三和弦', mood:'沉静', notes:'E · G · B', frets:[0,2,2,0,0,0], fingers:[0,2,3,0,0,0]},
  {name:'F', full:'F 大三和弦', mood:'温暖', notes:'F · A · C', frets:[1,3,3,2,1,1], fingers:[1,3,4,2,1,1], barre:1},
  {name:'G', full:'G 大三和弦', mood:'开阔', notes:'G · B · D', frets:[3,2,0,0,0,3], fingers:[2,1,0,0,0,3]},
  {name:'Am', full:'A 小三和弦', mood:'温柔', notes:'A · C · E', frets:[-1,0,2,2,1,0], fingers:[0,0,2,3,1,0]},
  {name:'D', full:'D 大三和弦', mood:'明亮', notes:'D · F♯ · A', frets:[-1,-1,0,2,3,2], fingers:[0,0,0,1,3,2]},
  {name:'E7', full:'E 属七和弦', mood:'张力', notes:'E · G♯ · B · D', frets:[0,2,0,1,0,0], fingers:[0,2,0,1,0,0]},
  {name:'Fm', full:'F 小三和弦', mood:'色彩', notes:'F · A♭ · C', frets:[1,3,3,1,1,1], fingers:[1,3,4,1,1,1], barre:1},
  {name:'G7', full:'G 属七和弦', mood:'回归', notes:'G · B · D · F', frets:[3,2,0,0,0,1], fingers:[3,2,0,0,0,1]},
  {name:'Dsus4', full:'D 挂四和弦', mood:'悬留', notes:'D · G · A', frets:[-1,-1,0,2,3,3], fingers:[0,0,0,1,3,4]}
];
export const DEFAULT_SLOTS=['C','Dm','Em','F','G','Am'];
export const chordIndex=name=>CHORDS.findIndex(c=>c.name===name);
export const slotsFor=score=>score?.chordSlots??DEFAULT_SLOTS;
export function soundingChord(name,semitones=0){const m=/^([A-G])([#b]?)(.*)$/.exec(name);if(!m)return name;const roots={C:0,D:2,E:4,F:5,G:7,A:9,B:11},n=roots[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0);return ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][((n+semitones)%12+12)%12]+m[3];}
export const OPEN_STRINGS = [40,45,50,55,59,64];
export const CONNECTIONS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];
export function chordMidi(chord) { return chord.frets.flatMap((f,i)=>f<0?[]:[OPEN_STRINGS[i]+f]); }
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0));
const valid=p=>p?.length===21&&p.every(q=>Number.isFinite(q.x)&&Number.isFinite(q.y)&&Number.isFinite(q.z??0));
const center=p=>({x:(p[0].x+p[5].x+p[9].x+p[17].x)/4,y:(p[0].y+p[5].y+p[9].y+p[17].y)/4});
const xyDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const median=values=>{const a=[...values].sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:0;};
function angle(a,b,c){const u=[a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0)],v=[c.x-b.x,c.y-b.y,(c.z??0)-(b.z??0)];return Math.acos(clamp(u.reduce((s,n,i)=>s+n*v[i],0)/(Math.hypot(...u)*Math.hypot(...v)||1),-1,1))*180/Math.PI;}

export function analyzeHand(points,{world,aspect=1,thumbThreshold=.28,previousThumb=null,fingerThresholds=null}={}){
  if(!valid(points))return {valid:false,reason:'未检测到完整手部'};
  // Normalized image x/y have different scales. World coordinates are isotropic;
  // the image fallback corrects the aspect ratio before taking angles/distances.
  const p=valid(world)?world:points.map(q=>({x:q.x,y:q.y/aspect,z:q.z??0}));
  const span=distance(p[5],p[17]);
  if(span<1e-5)return {valid:false,reason:'请把手掌朝向摄像头'};
  const clipped=points.some(q=>q.x<.012||q.x>.988||q.y<.012||q.y>.988);
  const imageSpan=Math.hypot((points[5].x-points[17].x)*aspect,points[5].y-points[17].y);
  const tooSmall=imageSpan<.035;
  const longScores=[[5,6,8],[9,10,12],[13,14,16],[17,18,20]].map(([base,pip,tip])=>{
    const bend=clamp((angle(p[base],p[pip],p[tip])-98)/64);
    const reach=clamp((distance(p[tip],p[0])/(distance(p[pip],p[0])||1)-.98)/.36);
    return .65*bend+.35*reach;
  });
  const axis={x:p[5].x-p[17].x,y:p[5].y-p[17].y,z:(p[5].z??0)-(p[17].z??0)};
  const radial=((p[4].x-p[5].x)*axis.x+(p[4].y-p[5].y)*axis.y+((p[4].z??0)-(p[5].z??0))*axis.z)/(span*span);
  const spread=(distance(p[4],p[17])-distance(p[2],p[17]))/span;
  const thumbMetric=.65*radial+.35*spread;
  const longFingers=longScores.map((v,i)=>v>(fingerThresholds?.[i]??.68));
  // A thumb resting over curled fingers can project outside the palm. Personal
  // four/five calibration applies to a full palm; other shapes require a clear
  // thumb spread so a relaxed three does not become four after calibration.
  const thumbBoundary=longFingers.every(Boolean)?thumbThreshold:Math.max(thumbThreshold,.4);
  const threshold=thumbBoundary+(previousThumb===true?-.035:0);
  // A naturally bent but spread thumb still counts; a straight-thumb requirement
  // was the principal cause of five fingers being classified as four.
  const thumb=thumbMetric>threshold&&distance(p[4],p[2])/span>.24;
  const fingers=[thumb,...longFingers];
  const uncertain=longScores.filter(v=>v>.35&&v<.65).length;
  const quality=clipped||tooSmall?0:uncertain>=2?.45:clamp(.75+longScores.reduce((s,v)=>s+Math.abs(v-.5),0)*.1);
  return {valid:quality>.5,geometryValid:!clipped&&!tooSmall,quality,reason:clipped?'请让整只手进入画面':tooSmall?'请把手稍微靠近摄像头':uncertain>=2?'手势过渡中，保持原和弦':'',fingers,count:fingers.filter(Boolean).length,longScores,longOpen:longScores.filter(v=>v>.55).length,openness:longScores.reduce((s,v)=>s+v,0)/4,thumbMetric,imageSpan,palm:center(points)};
}
export function fingerState(points,options){return analyzeHand(points,options).fingers??[false,false,false,false,false];}
export function chordFromFingers(fingers){
  const count=fingers.filter(Boolean).length;
  // A left fist now holds the chord instead of silently switching to Dm.
  if(!count||!fingers.slice(1).some(Boolean))return null;
  if(fingers[0]&&fingers[4]&&count===2)return 5;
  return count-1;
}

export class HandRoleTracker{
  constructor(){this.reset();}
  reset(){this.tracks={left:null,right:null};}
  assign(landmarks,handedness,now,swapped=false){
    const hands=landmarks.map((p,i)=>({index:i,point:valid(p)?center(p):null})).filter(h=>h.point);
    const live=role=>this.tracks[role]&&now-this.tracks[role].time<650;
    const roles={left:null,right:null};
    const cost=(role,hand)=>{
      const track=this.tracks[role];if(!live(role))return 0;
      const dt=Math.min(now-track.time,120);const predicted={x:track.point.x+track.vx*dt,y:track.point.y+track.vy*dt};
      return xyDistance(predicted,hand.point);
    };
    if(hands.length>=2){
      const [a,b]=hands;
      if(live('left')||live('right')){
        if(cost('left',a)+cost('right',b)<=cost('left',b)+cost('right',a)){roles.left=a;roles.right=b;}else{roles.left=b;roles.right=a;}
      }else{
        // Screen halves provide a deterministic initial assignment even when
        // MediaPipe briefly reports two identical Left/Right labels.
        const ordered=[a,b].sort((x,y)=>x.point.x-y.point.x);roles.left=ordered[swapped?0:1];roles.right=ordered[swapped?1:0];
      }
    }else if(hands.length===1){
      const hand=hands[0],leftCost=live('left')?cost('left',hand):Infinity,rightCost=live('right')?cost('right',hand):Infinity;
      if(Math.min(leftCost,rightCost)<.3&&Math.abs(leftCost-rightCost)>.035){roles[leftCost<rightCost?'left':'right']=hand;}
      else if(!live('left')&&!live('right')&&Math.abs(hand.point.x-.5)>.07){const screenLeft=hand.point.x>.5;roles[screenLeft!==swapped?'left':'right']=hand;}
    }
    const indexes={left:null,right:null};
    for(const role of ['left','right'])if(roles[role]){
      const hand=roles[role],old=this.tracks[role],dt=old?now-old.time:0;
      this.tracks[role]={point:hand.point,time:now,vx:old&&dt>0&&dt<200?.5*old.vx+.5*(hand.point.x-old.point.x)/dt:0,vy:old&&dt>0&&dt<200?.5*old.vy+.5*(hand.point.y-old.point.y)/dt:0};indexes[role]=hand.index;
    }
    return indexes;
  }
}

export function createCalibration(stages){
  if(stages.some(stage=>stage.length<8))throw new Error('采集不足，请保持手势后重试。');
  const four=median(stages[0].map(s=>s.thumbMetric)),five=median(stages[1].map(s=>s.thumbMetric));
  if(five-four<.12)throw new Error('四指和五指的拇指位置太接近，请在四指时收起拇指，再试一次。');
  const open=median(stages[1].map(s=>s.openness)),closed=median(stages[2].map(s=>s.openness));
  if(open-closed<.25)throw new Error('右手张开和握拳的差别不够明显，请再试一次。');
  const fingerThresholds=[0,1,2,3].map(i=>clamp(median([...stages[0],...stages[1]].map(s=>s.longScores?.[i]??.9))-.13,.5,.74));
  return {version:2,thumbThreshold:clamp((four+five)/2,-.5,1.5),fingerThresholds,openThreshold:clamp(closed+(open-closed)*.62,.45,.86),closeThreshold:clamp(closed+(open-closed)*.28,.16,.48)};
}
const SENSITIVITY={sensitive:{open:1,close:1,cooldown:150},standard:{open:2,close:2,cooldown:180},steady:{open:3,close:3,cooldown:230}};
export class GestureController{
  constructor(){this.tracker=new HandRoleTracker();this.reset();}
  reset(){this.tracker.reset();this.history=[];this.locked=-1;this.armed=false;this.lastHit=-Infinity;this.openFrames=0;this.closeFrames=0;this.rightSeen=-Infinity;this.lastThumb=null;this.swipe=null;this.lastNow=-Infinity;this.suppressed=false;}
  syncChord(index){this.locked=index;this.history=[];}
  disarmPerformance(){this.armed=false;this.openFrames=0;this.closeFrames=0;this.swipe=null;}
  update(landmarks,handedness,now,{swapped=false,mode='grip',worldLandmarks=[],aspect=1,sensitivity='standard',calibration=null,suppress=false}={}){
    if(now-this.lastNow>300){this.openFrames=0;this.closeFrames=0;this.armed=false;this.swipe=null;this.history=[];}
    if(this.suppressed!==suppress){this.openFrames=0;this.closeFrames=0;this.armed=false;this.swipe=null;this.history=[];this.suppressed=suppress;}
    this.lastNow=now;
    const roles=this.tracker.assign(landmarks,handedness,now,swapped);
    const inspect=role=>roles[role]===null?null:analyzeHand(landmarks[roles[role]],{world:worldLandmarks[roles[role]],aspect,thumbThreshold:calibration?.thumbThreshold??.28,fingerThresholds:role==='left'?calibration?.fingerThresholds:null,previousThumb:role==='left'?this.lastThumb:null});
    const left=inspect('left'),right=inspect('right');
    const result={chord:null,trigger:false,direction:'down',leftCount:left?.valid?left.count:null,rightCount:right?.valid?right.count:null,armed:this.armed,roles,left,right,candidate:null,progress:0,leftStatus:left?.reason||'等待选和弦的手',rightStatus:right?.reason||'等待弹奏的手'};
    if(suppress)return result;
    if(left?.valid){
      this.lastThumb=left.fingers[0];const candidate=chordFromFingers(left.fingers);
      if(candidate===null){this.history=[];result.leftStatus='握拳保持当前和弦';}
      else{
        this.history.push({candidate,time:now,weight:left.quality});this.history=this.history.filter(s=>now-s.time<=260);
        const votes=new Map();for(const sample of this.history)votes.set(sample.candidate,(votes.get(sample.candidate)||0)+sample.weight);
        const winner=[...votes].sort((a,b)=>b[1]-a[1])[0];const total=[...votes.values()].reduce((s,n)=>s+n,0);const same=this.history.filter(s=>s.candidate===winner[0]);
        const span=now-same[0].time;result.candidate=winner[0];result.progress=clamp(Math.min(same.length/3,span/110)*winner[1]/total);result.leftStatus='保持手势，正在确认';
        if(same.length>=3&&span>=110&&winner[1]/total>=.72){result.leftStatus='已锁定';result.progress=1;if(winner[0]!==this.locked){this.locked=winner[0];result.chord=winner[0];}}
      }
    }else{this.history=[];}
    const config=SENSITIVITY[sensitivity]||SENSITIVITY.standard;
    if(right?.valid){
      const gap=now-this.rightSeen;this.rightSeen=now;if(gap>220){this.armed=false;this.openFrames=0;this.closeFrames=0;this.swipe=null;}
      if(mode==='grip'){
        const isOpen=right.openness>=(calibration?.openThreshold??.62)&&right.longOpen>=3;
        const isClosed=right.openness<=(calibration?.closeThreshold??.36)&&right.longOpen<=1;
        if(isOpen){this.closeFrames=0;if(++this.openFrames>=config.open)this.armed=true;result.rightStatus=this.armed?'已准备，握拳即弹':'正在确认张开手掌';}
        else if(isClosed){this.openFrames=0;this.closeFrames++;if(this.armed&&this.closeFrames>=config.close&&now-this.lastHit>=config.cooldown){result.trigger=true;this.lastHit=now;this.armed=false;}result.rightStatus=result.trigger?'已弹奏，张开继续':this.armed?'正在确认握拳':'张开手掌，准备下一次';}
        else{this.closeFrames=0;this.openFrames=0;result.rightStatus=this.armed?'已准备，轻轻握拳':'张开手掌即可准备';}
      }else{
        result.rightStatus='上下挥动，完成一次扫弦';
        const point=right.palm;
        if(!this.swipe)this.swipe={y:point.y,x:point.x,anchor:point.y,extreme:point.y,direction:0,fired:false,time:now};
        const s=this.swipe,dt=Math.max(1,now-s.time),alpha=1-Math.exp(-dt/35),oldY=s.y;s.y+=alpha*(point.y-s.y);s.x+=alpha*(point.x-s.x);const delta=s.y-oldY,dir=Math.sign(delta),scale=right.imageSpan;
        if(Math.abs(delta)<scale*2.5){
          if(!s.direction&&Math.abs(s.y-s.anchor)>scale*.12)s.direction=Math.sign(s.y-s.anchor);
          if(s.direction>0)s.extreme=Math.max(s.extreme,s.y);else if(s.direction<0)s.extreme=Math.min(s.extreme,s.y);
          if(s.direction&&dir===-s.direction&&Math.abs(s.y-s.extreme)>scale*.14){s.anchor=s.extreme;s.direction=dir;s.extreme=s.y;s.fired=false;}
          if(s.direction&&!s.fired&&Math.abs(s.y-s.anchor)>scale*.36&&now-this.lastHit>config.cooldown){result.trigger=true;result.direction=s.direction>0?'down':'up';s.fired=true;this.lastHit=now;}
        }else{this.swipe=null;}
        s.time=now;
      }
    }else{
      this.openFrames=0;this.closeFrames=0;
      if(now-this.rightSeen>160){this.armed=false;this.swipe=null;}
    }
    result.armed=this.armed;return result;
  }
}
