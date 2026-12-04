const $=id=>document.getElementById(id);
const seq={down:Array.from({length:8},()=>({action:'down',muted:false})),arp:[5,3,2,3,1,3,2,3].map(string=>({action:'pluck',string,muted:false})),control:Array.from({length:8},(_,i)=>[{action:'down',muted:false},{action:'cut'},{action:'down',muted:true},{action:'down',muted:false}][i%4])};

// Records input events, not video. Results describe a trial, never human accuracy.
export class Rehearsal {
 constructor(studio){this.studio=studio;this.timers=[];this.clicks=[];this.active=false;this.starting=false;this.report=null;
  $('startRehearsal').addEventListener('click',()=>this.start());$('stopRehearsal').addEventListener('click',()=>this.stop());$('exportRehearsal').addEventListener('click',()=>this.download());
 }
 clear(){for(const id of this.timers)clearTimeout(id);this.timers=[];for(const click of this.clicks)click?.stop();this.clicks=[];}
 later(fn,ms){this.timers.push(setTimeout(fn,ms));}
 async start(){
  const s=this.studio;if(s.inputMode!=='gesture'||!s.handState?.calibrated){s.toast('请先选择手势模式，开启摄像头完成双手准备。');return;}
  if(this.starting)return;if(s.chordSlots[0]!=='C'){s.toast('请先选择小星星，以默认的1=C进行这段验收。');return;}
  this.stop();s.stop();s.endLesson();if(s.game.isOpen)s.game.close();this.starting=true;$('startRehearsal').disabled=true;try{await s.guitar.ready();}catch(e){this.starting=false;$('startRehearsal').disabled=false;s.toast(e.message);return;}if(!this.starting)return;this.starting=false;
  const type=$('rehearsalType').value,ctx=s.guitar.ctx,start=ctx.currentTime+4*.75+.1;
  this.report={appVersion:'0.6.0',verification:'input-log; human observation required',type,bpm:80,startedAt:new Date().toISOString(),completed:false,expected:seq[type],inputs:[],note:''};this.startAt=start;this.interval=type==='arp'?.375:.75;this.active=true;$('exportRehearsal').disabled=true;$('startRehearsal').disabled=true;
  for(let i=0;i<4;i++)this.clicks.push(s.guitar.clickAt(start-3+i*.75,i===0));
  seq[type].forEach((target,i)=>{if(type!=='arp'||i%2===0)this.clicks.push(s.guitar.clickAt(start+i*this.interval,i===0));});
  for(let i=0;i<4;i++)this.later(()=>{if(!this.active)return;$('rehearsalStatus').textContent='预备 '+(i+1)+'/4 · '+s.mapHands('左手比1选C；右手张掌停稳');},100+i*750);
  seq[type].forEach((target,i)=>this.later(()=>{if(!this.active)return;$('rehearsalStatus').textContent=(i+1)+'/8 · '+(target.action==='cut'?'五指握拳止音':target.action==='pluck'?'拨'+target.string+'弦':target.muted?'外侧区下扫':'主区域下扫');},(start-ctx.currentTime+i*this.interval)*1000));
  this.later(()=>this.finish(true),(start-ctx.currentTime+8*this.interval+.35)*1000);
 }
 input(input){if(!this.active||input.source!=='gesture'||input.at<this.startAt-.25)return;this.report.inputs.push({offset:Number((input.at-this.startAt).toFixed(3)),action:input.action,string:input.string??null,strings:input.strings??null,chord:input.chord,muted:input.muted});}
 finish(completed=false){if(!this.active)return;this.active=false;this.clear();this.report.completed=completed;const r=this.report,used=new Set();let hits=0;
  for(let i=0;i<r.expected.length;i++){const target=r.expected[i],index=r.inputs.findIndex((input,j)=>!used.has(j)&&Math.abs(input.offset-i*this.interval)<=.25&&input.action===target.action&&(target.action==='cut'||input.chord==='C'&&!!input.muted===!!target.muted)&&(target.action!=='pluck'||input.string===target.string));if(index>=0){used.add(index);hits++;}}
  r.summary={matched:hits,expected:8,unmatchedInputs:r.inputs.length-used.size,missing:8-hits};$('rehearsalStatus').textContent=(completed?'记录结束':'记录已停止')+'：匹配 '+hits+'/8，多余或不符输入 '+r.summary.unmatchedInputs+' 次。请补充是否误响、是否舒适；这不是识别率结论。';$('exportRehearsal').disabled=false;$('startRehearsal').disabled=false;
 }
 stop(){this.starting=false;$('startRehearsal').disabled=false;this.finish(false);}
 download(){if(!this.report)return;this.report.note=$('rehearsalNote').value;const url=URL.createObjectURL(new Blob([JSON.stringify(this.report,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='air-chords-trial-'+this.report.type+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}
