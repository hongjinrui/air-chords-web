import {CHORDS,slotsFor} from './gestures.js?v=0.6.0';
import {METERS,PATTERNS,getPattern,actionLabel} from './rhythms.js?v=0.6.0';
import {validateLyrics} from './lyrics.js?v=0.6.0';
const allowed=new Set(CHORDS.map(c=>c.name));
const stringOK=s=>s==='bass'||Number.isInteger(s)&&s>=1&&s<=6;
export function validateScore(data){
 const errors=[];if(!data||typeof data!=='object'||Array.isArray(data))return {valid:false,errors:['谱面必须是 JSON 对象。']};
 if(data.format!=='air-chords-gesture-score'||data.version!==1)errors.push('需要 air-chords-gesture-score 格式，版本 1。');
 if(typeof data.title!=='string'||!data.title.trim()||data.title.length>120)errors.push('标题需为 1–120 个字符。');
 const slots=slotsFor(data);if(!Array.isArray(slots)||slots.length!==6||new Set(slots).size!==6||slots.some(n=>!allowed.has(n)))errors.push('chordSlots 需为六个不同的受支持和弦。');
 if(data.transpose!==undefined&&(!Number.isInteger(data.transpose)||data.transpose< -12||data.transpose>12))errors.push('transpose 需为 -12 到 +12 的整数半音。');
 const assigned=n=>allowed.has(n)&&Array.isArray(slots)&&slots.includes(n);
 const meter=typeof data.meter==='string'&&Object.hasOwn(METERS,data.meter)?METERS[data.meter]:null;
 if(!meter)errors.push('拍号只支持 4/4、3/4、6/8。');
 if(!Number.isFinite(data.bpm)||data.bpm<40||data.bpm>160)errors.push('速度需为 40–160 BPM。');
 if(!Array.isArray(data.bars)||!data.bars.length||data.bars.length>256)errors.push('小节数需为 1–256。');
 if(meter&&Array.isArray(data.bars))data.bars.forEach((bar,i)=>{
  const at=`第 ${i+1} 小节：`;if(!bar||typeof bar!=='object'){errors.push(at+'内容无效。');return;}
  if(!assigned(bar.chord))errors.push(at+'和弦不受支持或未分配到六槽：'+String(bar.chord));
  if(typeof bar.section!=='undefined'&&(typeof bar.section!=='string'||bar.section.length>40))errors.push(at+'段落名过长或无效。');
  if(bar.pattern!==undefined){const p=PATTERNS.find(p=>p.id===bar.pattern);if(!p)errors.push(at+'未知节奏型。');else if(p.meter!==data.meter)errors.push(at+'节奏型拍号与全曲不同。');}
  if(!bar.pattern&&!Array.isArray(bar.events))errors.push(at+'需要 pattern 或 events。');
  if(bar.events!==undefined){if(!Array.isArray(bar.events)||bar.events.length>48)errors.push(at+'自定义事件需为不超过48项的数组。');else bar.events.forEach(e=>{
   if(!e||!Number.isInteger(e.step)||e.step<0||e.step>=meter.labels.length||!['down','up','cut','chuck','pluck','rest'].includes(e.action)){errors.push(at+'事件拍点或动作无效。');return;}
   if(e.action==='pluck'&&(e.strings===undefined?!stringOK(e.string):!(Array.isArray(e.strings)&&e.strings.length>=1&&e.strings.length<=6&&e.strings.every(s=>Number.isInteger(s)&&s>=1&&s<=6)&&new Set(e.strings).size===e.strings.length)))errors.push(at+'拨弦需指定 string 或 strings。');
   if(e.palmMute!==undefined&&typeof e.palmMute!=='boolean')errors.push(at+'palmMute 需为布尔值。');if(e.accent!==undefined&&typeof e.accent!=='boolean')errors.push(at+'accent 需为布尔值。');
  });}
  if(bar.changes!==undefined){const seen=new Set();if(!Array.isArray(bar.changes)||bar.changes.length>8)errors.push(at+'换和弦标记无效。');else for(const c of bar.changes){if(!c||!Number.isInteger(c.step)||c.step<=0||c.step>=meter.labels.length||!assigned(c.chord)||seen.has(c.step))errors.push(at+'换和弦拍点、和弦或重复拍点无效。');else seen.add(c.step);}}
 });
 if(data.notes!==undefined&&(!Array.isArray(data.notes)||data.notes.length>12||data.notes.some(n=>typeof n!=='string'||n.length>300)))errors.push('说明最多12条，每条最多300字。');
 if(data.sourceUrl!==undefined&&(typeof data.sourceUrl!=='string'||!/^https?:\/\//.test(data.sourceUrl)))errors.push('来源需为 http/https 地址。');
 errors.push(...validateLyrics(data,meter));
 if(errors.length)return {valid:false,errors};
 if(meter&&Array.isArray(data.bars))for(const [index,bar]of data.bars.entries()){
  if(!bar||typeof bar!=='object')continue;const at=`第 ${index+1} 小节：`;let previous=-1;
  const events=Array.isArray(bar.events)?bar.events:PATTERNS.find(p=>p.id===bar.pattern)?.events??[];
  for(const e of events){if(!e||!Number.isInteger(e.step))continue;if(e.step<=previous)errors.push(at+'同格只放一个动作，事件请按拍点升序填写。');previous=e.step;
   if(e.action==='pluck'&&allowed.has(bar.chord)){const name=chordAtStep(bar,e.step),chord=CHORDS.find(c=>c.name===name);if(chord)for(const s of e.strings??[e.string])if(Number.isInteger(s)&&s>=1&&s<=6&&chord.frets[6-s]<0)errors.push(at+name+' 和弦不弹第 '+s+' 弦。');}
  }
  let last=0;if(Array.isArray(bar.changes))for(const c of bar.changes){if(c&&Number.isInteger(c.step)){if(c.step<=last)errors.push(at+'换和弦标记请按拍点升序填写。');last=c.step;}}
 }
 return {valid:errors.length===0,errors};
}
export function barEvents(bar){return bar.events??getPattern(bar.pattern).events;}
export function chordAtStep(bar,step){let chord=bar.chord;for(const change of [...(bar.changes??[])].sort((a,b)=>a.step-b.step))if(change.step<=step)chord=change.chord;return chord;}
export function scorePlan(score,{countIn=false,startBar=0}={}){
 const result=validateScore(score);if(!result.valid)throw new Error(result.errors.slice(0,3).join(' '));const meter=METERS[score.meter],steps=[];
 if(!Number.isInteger(startBar)||startBar<0||startBar>=score.bars.length)throw new Error('起始小节无效。');
 if(countIn)meter.labels.forEach((label,localStep)=>steps.push({bar:-1,localStep,label,chord:score.bars[startBar].chord,events:[],countIn:true}));
 score.bars.slice(startBar).forEach((bar,i)=>meter.labels.forEach((label,localStep)=>steps.push({bar:startBar+i,localStep,label,chord:chordAtStep(bar,localStep),pattern:bar.pattern??'custom',events:barEvents(bar).filter(e=>e.step===localStep)})));
 return {meter:score.meter,division:meter.division,steps};
}
export function scoreRows(score){const m=METERS[score.meter];return score.bars.map((bar,i)=>({number:i+1,section:bar.section??'',left:[{step:0,chord:bar.chord},...(bar.changes??[])].map(c=>{const beat=Math.floor(c.step/m.division)+1,sub=c.step%m.division,where=sub?(m.division===2?`第${beat}拍后半拍`:`第${beat}大拍第${sub+1}分拍`):`第${beat}拍`;return `${slotsFor(score).indexOf(c.chord)+1} ${c.chord}${c.step?'（'+where+'）':''}`;}).join(' / '),right:m.labels.map((_,step)=>barEvents(bar).filter(e=>e.step===step).map(actionLabel).join('+')||'—')}));}
