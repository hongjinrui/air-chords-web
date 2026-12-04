import {CHORDS,DEFAULT_SLOTS,slotsFor,soundingChord} from './gestures.js?v=0.6.0';
import {PATTERNS,METERS,getPattern,patternPlan,AudioTransport} from './rhythms.js?v=0.6.0';
import {stringMidi,bassString} from './music.js?v=0.6.0';
import {validateScore,scorePlan,barEvents,chordAtStep} from './scores.js?v=0.6.0';
import {DanceGame} from './dance-game.js?v=0.6.0';
import {gamePlan,buildTargets} from './game-judge.js?v=0.6.0';
import {lyricsForBar} from './lyrics.js?v=0.6.0';
import {STRING_KEYS,CHORD_KEYS,leftInstruction,rightInstruction,gestureCompatible,gestureFinger} from './input-modes.js?v=0.6.0';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const noteName=midi=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][midi%12]+(Math.floor(midi/12)-1);

export class Studio{
 constructor({guitar,getChord,setChord,feedback,toast,onTempo,onInputMode,getHands,onSlots,onTranspose}){
  Object.assign(this,{guitar,getChord,setChord,feedback,toast,onTempo,onInputMode,getHands,onSlots,onTranspose});
  this.chordSlots=[...DEFAULT_SLOTS];this.mode='idle';this.intent=0;this.songRequest=0;this.handState=null;this.score=null;this.pattern='down-4';this.inputMode='gesture';this.handMuted=false;this.keyboardMuted=false;this.selectedString=bassString(getChord());this.lessonStep=null;
  try{const s=JSON.parse(localStorage.getItem('air-chords-studio-v1')||'{}');if(PATTERNS.some(p=>p.id===s.pattern))this.pattern=s.pattern;if(['gesture','keyboard'].includes(s.inputMode))this.inputMode=s.inputMode;}catch{}
  for(const p of PATTERNS){const o=el('option','',p.name+' · '+p.meter);o.value=p.id;$('rhythmSelect').append(o);}$('rhythmSelect').value=this.pattern;
  this.transport=new AudioTransport({
   context:()=>guitar.ctx,
   onEvent:(event,time,info)=>guitar.actionAt(event,time,{chordIndex:info.chord?CHORDS.findIndex(c=>c.name===info.chord):getChord(),palmMute:false,group:'transport'}),
   onPulse:(time,info)=>{if((['practice','game'].includes(this.mode)||info.countIn||$('metronome').checked)&&info.localStep%this.transport.plan.division===0)guitar.clickAt(time,info.localStep===0);},
   onStep:info=>this.step(info),onCancel:(time,all)=>guitar.cancelPending('transport',time,all),onFinish:()=>this.finished()
  });
  $('gestureInputMode').addEventListener('click',()=>this.setInputMode('gesture'));$('keyboardInputMode').addEventListener('click',()=>this.setInputMode('keyboard'));
  $('rhythmSelect').addEventListener('change',()=>{this.pattern=$('rhythmSelect').value;this.persist();this.renderRhythm();if(this.mode==='loop')this.loop();});
  $('previewRhythm').addEventListener('click',()=>this.begin(patternPlan(this.pattern),'preview'));$('autoPlay').addEventListener('change',()=>{$('autoPlay').checked?this.loop():this.stop();});
  $('chuckSound').addEventListener('click',()=>this.chuck({source:'keyboard'}));
  $('transpose').addEventListener('change',()=>{this.stop();this.setTranspose(Number($('transpose').value));if(this.score)this.score.transpose=this.guitar.transpose;});
  this.renderSlots();
  $('cutSound').addEventListener('click',()=>this.cut({source:'keyboard'}));$('pluckTreble').addEventListener('click',()=>this.pluckMany([3,2,1],{source:'keyboard'}));
  $('palmMute').addEventListener('pointerdown',()=>{if(this.inputMode==='keyboard')this.setKeyboardMute(true);});
  for(const type of ['pointerup','pointercancel','pointerleave'])$('palmMute').addEventListener(type,()=>{if(this.inputMode==='keyboard')this.setKeyboardMute(false);});
  for(let i=0;i<6;i++){const string=6-i,b=el('button','string-button');b.dataset.string=string;b.append(el('span','string-name',string+' 弦'),el('span','string-line'),el('span','string-note'),el('kbd','',STRING_KEYS[i]));b.addEventListener('click',()=>{this.chooseString(string);this.pluck(string,{source:'keyboard'});});$('stringButtons').append(b);}
  $('songSelect').addEventListener('change',()=>this.loadSong($('songSelect').value));$('demoScore').addEventListener('click',()=>this.playScore(false));$('practiceScore').addEventListener('click',()=>this.playScore(true));$('stopScore').addEventListener('click',()=>this.stop());
  $('importScore').addEventListener('click',()=>$('scoreFile').click());$('scoreFile').addEventListener('change',e=>this.importFile(e.target.files[0]));$('downloadScore').addEventListener('click',()=>this.downloadScore());
  $('beginLesson').addEventListener('click',()=>this.startLesson());$('endLesson').addEventListener('click',()=>this.endLesson());$('lessonSong').addEventListener('click',async()=>{this.endLesson();await this.loadSong('twinkle.json');this.game.open();});
  this.game=new DanceGame(this);this.refreshModeUI();this.renderRhythm();this.renderStrings();this.renderMute();this.loadLibrary();
 }
 get muted(){return this.inputMode==='keyboard'?this.keyboardMuted:this.handMuted;}
 get demonstrating(){return this.mode==='demo';}
 mapHands(text){const h=this.getHands?.()??{selection:'左手',performance:'右手'};return this.inputMode==='gesture'?text.replace(/左手|右手/g,hand=>hand==='左手'?h.selection:h.performance):text;}
 leftText(name){return this.mapHands(leftInstruction(name,this.inputMode,this.chordSlots));}
 rightText(event,options={}){return this.mapHands(rightInstruction(event,this.inputMode,{chord:event.chord??CHORDS[this.getChord()].name,...options}));}
 persist(){try{localStorage.setItem('air-chords-studio-v1',JSON.stringify({pattern:this.pattern,inputMode:this.inputMode}));}catch{}}
 sourceAllowed(source,{control=false}={}){const h=this.handState;return source===this.inputMode&&(source!=='gesture'||!!h?.calibrated&&(control||h.performanceValid&&h.selectionReady&&Math.abs((this.guitar.ctx?.currentTime??0)-h.time)<.3));}
 setInputMode(mode){
  if(mode===this.inputMode)return;
  if(this.game.active){this.toast('先停止本次跟奏，再选择另一种演奏方式。');return;}
  this.stop();this.endLesson();this.inputMode=mode;this.keyboardMuted=false;this.persist();this.onInputMode?.(mode);this.refreshModeUI();this.renderStrings();this.renderRhythm();this.renderScoreBars();this.renderMute();this.renderSlots();this.game.preview();
 }
 refreshModeUI(){
  document.body.dataset.inputMode=this.inputMode;
  $('gestureInputMode').setAttribute('aria-pressed',String(this.inputMode==='gesture'));$('keyboardInputMode').setAttribute('aria-pressed',String(this.inputMode==='keyboard'));
  $('gameInputModeLabel').textContent=this.inputMode==='gesture'?'手势模式':'键盘模式';
  $('inputModeSummary').textContent=this.inputMode==='gesture'?'左手数字选和弦；右手张掌扫弦，轻收手指拨弦。开启摄像头后自动准备。':'左手点按 QWE / ASD 选六个和弦后松开；右手 H下扫、Y上扫、空格拨低音。;止音、单引号拍弦、Shift按住闷音。';
  $('pickingHint').textContent=this.inputMode==='gesture'?'轻收对应手指就拨响：拇指＝当前和弦低音，食指＝3弦，中指＝2弦，无名指＝1弦。手不需要对准画面，松开手指后可再拨。':'右手六个弦键分两排：U I O＝6、5、4弦；J K L＝3、2、1弦。M合拨3、2、1弦；空格拨当前和弦低音。';
  $('scoreReadingGuide').textContent=this.inputMode==='gesture'?'这是手势谱。先按左手提示选和弦，再从左到右看每拍：上格是拍头，下格是半拍后。整首无需键盘。':'这是键盘谱。先按左手和弦键，再从左到右看每拍：上格是拍头，下格是半拍后。整首无需摄像头。';
  $('modeOperationSummary').textContent=this.inputMode==='gesture'?'张掌上下挥动扫弦。拇指拨低音，食指、中指、无名指分别拨3、2、1弦。':'H下扫、Y上扫；U I O / J K L逐弦；M合拨，空格低音。';
  $('playChord').querySelector('span').textContent=this.inputMode==='gesture'?'张掌下挥，弹下扫':'下扫';$('playChord').querySelector('kbd').textContent='H';
  $('cutSound').querySelector('kbd').textContent=';';$('palmMute').querySelector('kbd').textContent='Shift';
  $('stageHint').textContent=this.inputMode==='gesture'?'左手选和弦，右手挥动扫弦或轻收手指拨弦':'键盘模式 · 左手数字选和弦 · 右手按键发声';
  for(const [slot,card]of [...$('chordCards').children].entries()){card.querySelector('.card-key span').textContent=this.inputMode==='gesture'?this.mapHands('左手手势'):'和弦键';card.querySelector('kbd').textContent=(this.inputMode==='keyboard'?CHORD_KEYS[slot]+' · ':'')+(slot+1);card.setAttribute('aria-label',(slot+1)+'号槽 '+this.chordSlots[slot]+(this.inputMode==='keyboard'?'，'+CHORD_KEYS[slot]+'键':''));}$('chordModeHint').textContent=this.inputMode==='gesture'?this.mapHands('左手比数字选和弦'):'左手点按 QWE / ASD，选中后松开';$('inputModeSummary').textContent=this.mapHands($('inputModeSummary').textContent);$('pickingHint').textContent=this.mapHands($('pickingHint').textContent);$('scoreReadingGuide').textContent=this.mapHands($('scoreReadingGuide').textContent);$('songbookHeading').textContent=this.inputMode==='gesture'?'歌词与手势谱':'歌词与键盘谱';this.setControlsLocked(this.game?.active??false);this.renderHelp();this.modeChanged('unified');
 }
 setControlsLocked(locked){
  $('gestureInputMode').disabled=locked;$('keyboardInputMode').disabled=locked;
  for(const id of ['playChord','cutSound','palmMute','pluckTreble','chuckSound'])$(id).disabled=this.inputMode!=='keyboard';
  for(const card of $('chordCards').children)card.disabled=this.inputMode!=='keyboard';
  $('transpose').disabled=locked;for(const select of $('slotEditor').querySelectorAll('select'))select.disabled=locked;
 }
 renderHelp(){
  $('helpModeName').textContent=this.inputMode==='gesture'?'手势模式：双手弹完整首歌':'键盘模式：键盘弹完整首歌';
  const steps=this.inputMode==='gesture'?['开启摄像头，让双手完整入镜。左手举1根食指，等C标签亮起。','右手张掌短促下扫；缓慢回位不弹。短促上挥是上扫。','右手拇指从外侧向掌心轻收，拨响C的低音5弦。松开再拨；食指、中指、无名指分别拨3、2、1弦。','右手五指全部收紧成拳，停止余音；松开再继续。']:['左手点按Q（或1），选中C和弦后松开。按键只换和弦，右手弹奏时才发声。','右手按H下一扫，按Y上一扫，每按一次只弹一次。','按I拨第5弦。U I O拨6、5、4弦；J K L拨3、2、1弦。','右手小指按 ; 停止余音。按住Shift再弹是闷音，松开Shift恢复自然延音。'];
  $('helpSteps').replaceChildren(...steps.map(t=>el('li','',this.mapHands(t))));
  $('helpExtraActions').textContent=this.inputMode==='gesture'?'合拨：食指、中指、无名指一起轻收，一次拨响3、2、1弦。闷音：右手移到外侧着色区弹奏，移回恢复。拍弦：四指收拢、拇指留外，向下短拍，发嚓声。':'合拨：按M，一次拨响3、2、1弦；也可同时按J、K、L。闷音：按住Shift时弹出的音更短，松开恢复。';
 }
 makeBeatGrid(events,meter,chordForStep){
  const m=METERS[meter],grid=el('div','beat-grid');grid.style.setProperty('--beats',m.beats);
  for(let beat=0;beat<m.beats;beat++){const group=el('div','beat-group');group.append(el('strong','beat-title','第'+(beat+1)+(meter==='6/8'?'大拍':'拍')));
   for(let sub=0;sub<m.division;sub++){const step=beat*m.division+sub,event=events.find(e=>e.step===step)??{action:'rest'},cell=el('div','beat-action');cell.dataset.step=step;cell.append(el('small','subbeat-label',sub===0?'拍头':m.division===2?'半拍后':'第'+(sub+1)+'小格'),el('span','action-instruction',rightInstruction(event,this.inputMode,{chord:chordForStep(step),short:true})));cell.title=this.mapHands(rightInstruction(event,this.inputMode,{chord:chordForStep(step)}));group.append(cell);}grid.append(group);
  }return grid;
 }
 renderRhythm(){const p=getPattern(this.pattern),m=METERS[p.meter];$('rhythmDescription').textContent='每拍先做上格，再做下格。“等，不弹”会保留余音。'+p.description;$('rhythmMeter').textContent=p.meter+' · 每小节 '+m.beats+(p.meter==='6/8'?' 大拍':' 拍');$('rhythmGrid').replaceChildren(this.makeBeatGrid(p.events,p.meter,()=>CHORDS[this.getChord()].name));}
 renderStrings(){
  const chord=this.getChord(),name=CHORDS[chord].name,hand=this.inputMode==='gesture';
  for(const b of $('stringButtons').children){const string=Number(b.dataset.string),midi=stringMidi(chord,string,this.guitar.transpose),finger=gestureFinger(string,name);b.hidden=hand&&!finger;b.disabled=hand||midi===null;b.classList.toggle('unplayable',midi===null);b.setAttribute('aria-pressed',String(string===this.selectedString));b.setAttribute('aria-label',midi===null?`${string}弦，当前和弦不弹`:`第${string}弦，${noteName(midi)}`);b.querySelector('.string-name').textContent=hand?finger:string+'弦';b.querySelector('.string-note').textContent=midi===null?'不弹':hand?(string>=4?'低音 · ':'')+string+'弦':noteName(midi);}
 }
 chooseString(string){if(Number.isInteger(string)&&string>=1&&string<=6){this.selectedString=string;this.renderStrings();}}
 modeChanged(){}
 onChordChange(previous,next,{fromScore=false}={}){this.guitar.generation++;if(this.guitar.ctx){this.guitar.cancelPending('manual',this.guitar.ctx.currentTime+.015);for(const v of this.guitar.voices)if(v.start<=this.guitar.ctx.currentTime&&v.midi!==stringMidi(next,v.string,this.guitar.transpose))this.guitar.stopVoice(v,this.guitar.ctx.currentTime,.02);}this.renderStrings();this.renderRhythm();if(this.mode==='loop'&&!fromScore)this.transport.reschedule();this.updateExpected();}
 acceptChord(index,source){if(this.lessonStep===0&&index===0&&source===this.inputMode){this.lessonStep=1;this.renderLesson();}}
 observeHands(state){this.handState=state;if(state.selectionReady&&state.chord==='C')this.acceptChord(0,'gesture');}
 tempoChanged(){$('gameTempo').value=$('tempo').value;if(this.transport.running||this.transport.paused)this.transport.reschedule({bpm:Number($('tempo').value)});}
 registerAction(input){
  if(!this.sourceAllowed(input.source))return false;
  const action={chord:CHORDS[this.getChord()].name,muted:this.muted,at:this.guitar.ctx?.currentTime??0,...input};
  this.rehearsal?.input(action);this.game.input(action);this.lessonAction(action);return true;
 }
 async pluck(string=this.selectedString,{source='keyboard'}={}){if(!this.sourceAllowed(source))return;if(string==='bass')string=bassString(this.getChord());this.registerAction({action:'pluck',string,source});if(stringMidi(this.getChord(),string)===null){this.toast('当前和弦不弹第 '+string+' 弦。');return;}const muted=this.muted;try{if(await this.guitar.pluck(this.getChord(),string,{palmMute:muted}))this.feedback({action:'pluck',string,muted,duration:.5});}catch(e){this.toast(e.message);}}
 async pluckMany(strings,{source='keyboard'}={}){if(!this.sourceAllowed(source))return;this.registerAction({action:'pluck',strings,source});const muted=this.muted;try{if(await this.guitar.pluckGroup(this.getChord(),strings,{palmMute:muted}))this.feedback({action:'pluck',strings,muted,duration:.5});}catch(e){this.toast(e.message);}}
 async strumUp({source='keyboard'}={}){if(!this.sourceAllowed(source))return;this.registerAction({action:'up',source});const muted=this.muted;try{const d=await this.guitar.play(this.getChord(),{direction:'up',palmMute:muted});if(d)this.feedback({action:'play',muted,duration:d});}catch(e){this.toast(e.message);}}
 cut({source='keyboard'}={}){if(!this.sourceAllowed(source))return;this.registerAction({action:'cut',source});this.guitar.cutAt();this.feedback({action:'cut',duration:.25});}
 async chuck({source='keyboard',velocity=.8}={}){if(!this.sourceAllowed(source))return;this.registerAction({action:'chuck',source});try{if(await this.guitar.chuck({velocity}))this.feedback({action:'chuck',duration:.2});}catch(e){this.toast(e.message);}}
 setMute(value){if(this.handMuted===!!value)return;this.handMuted=!!value;if(this.handMuted)this.guitar.cutAt();this.renderMute();}
 setKeyboardMute(value){if(this.inputMode!=='keyboard')return;const changed=this.keyboardMuted!==!!value;this.keyboardMuted=!!value;if(changed&&value)this.guitar.cutAt();this.renderMute();}
 renderMute(){$('palmMute').setAttribute('aria-pressed',String(this.muted));$('palmMute').querySelector('span').textContent=this.inputMode==='keyboard'?'按住发短音':this.muted?'外侧区 · 闷音':'主区域 · 自然延音';$('cameraStage').classList.toggle('muted-mode',this.muted);}
 setTranspose(value){this.guitar.setTranspose(value);$('transpose').value=String(value);$('transposeStatus').textContent=value===0?'原音高':(value>0?'+':'')+value+' 半音'+(value>0?' · 相当于变调夹'+value+'品':'');this.onTranspose?.();this.renderStrings();}
 renderSlots(){
  const used=new Set(this.score?.bars.flatMap(b=>[b.chord,...(b.changes??[]).map(c=>c.chord)])??[]);
  $('slotEditor').replaceChildren(...this.chordSlots.map((name,i)=>{const label=el('label','slot-field'),select=el('select');label.append(el('span','',this.inputMode==='keyboard'?`${i+1} · ${CHORD_KEYS[i]}`:String(i+1)));select.setAttribute('aria-label','槽位'+(i+1));
   for(const chord of CHORDS){const o=el('option','',chord.name);o.value=chord.name;o.selected=chord.name===name;select.append(o);}select.addEventListener('change',()=>{const slots=[...this.chordSlots];slots[i]=select.value;if(new Set(slots).size!==6||[...used].some(n=>!slots.includes(n))){this.toast('六槽不能重复，也不能移除本曲用到的和弦。请先导入使用新和弦的改编谱。');select.value=name;return;}this.stop();this.chordSlots=slots;if(this.score)this.score.chordSlots=slots;this.onSlots?.(slots);this.renderSlots();this.renderScoreBars();this.game.preview();});label.append(select);return label;}));
  $('slotSummary').textContent=this.chordSlots.map((n,i)=>`${i+1}=${n}`).join(' · ');
 }
 async begin(plan,mode,{loop=false}={}){
  if(mode!=='game'&&this.game.isOpen)this.game.close();this.stop();const token=++this.intent;$('captionText').textContent='正在准备音色…';
  try{await this.guitar.ready();if(token!==this.intent)return;if(mode==='game'&&this.inputMode==='gesture'&&!this.handState?.calibrated){this.toast('请先完成摄像头里的双手准备。');return;}this.mode=mode;$('autoPlay').checked=mode==='loop';$('demoScore').setAttribute('aria-pressed',String(mode==='demo'));$('practiceScore').setAttribute('aria-pressed',String(mode==='practice'));this.transport.start(plan,{bpm:Number($('tempo').value),loop,practice:['practice','game'].includes(mode)});if(mode==='game'){this.game.attach(plan);$('captionText').textContent=this.inputMode==='gesture'?'跟着拍点，用双手弹奏。':'跟着拍点，用键盘弹奏。';this.setControlsLocked(true);$('performanceSurface').focus({preventScroll:true});}}
  catch(e){console.error('Audio transport failed',e);if(token===this.intent){this.stop();this.toast(e.message||'未能开始，请重试。');}}
 }
 loop(){return this.begin(patternPlan(this.pattern),'loop',{loop:true});}
 stop(){this.rehearsal?.stop();this.intent++;this.transport?.stop();this.game?.stop();this.guitar.damp();this.mode='idle';$('autoPlay').checked=false;$('demoScore').setAttribute('aria-pressed','false');$('practiceScore').setAttribute('aria-pressed','false');$('captionText').textContent=this.mapHands('左手定和弦，右手按拍发声。');$('scoreProgress').textContent=this.score?'已停止，可选择起始段落重新练。':'选择一首歌开始。';document.querySelectorAll('.beat-action.active,.score-bar.active').forEach(n=>n.classList.remove('active'));this.setControlsLocked(false);}
 finished(){if(this.mode==='game'){this.game.endSoon();return;}const mode=this.mode;this.mode='idle';$('autoPlay').checked=false;$('demoScore').setAttribute('aria-pressed','false');$('practiceScore').setAttribute('aria-pressed','false');$('captionText').textContent='本段结束。';$('scoreProgress').textContent=mode==='practice'?'练习结束，可再放慢一些。':'示范结束，可开始自己弹。';}
 async playGame(){if(!this.score)return;if(this.inputMode==='gesture'&&!this.handState?.calibrated){$('gameFeedback').textContent='先开启摄像头，按提示做3个动作，双手就绪后再开始。';this.toast('开启摄像头，按提示完成双手自动准备。');return;}this.endLesson();const plan=gamePlan(this.score,this.game.options);if(this.inputMode==='gesture'){const unsupported=buildTargets(plan).find(t=>!gestureCompatible(t));if(unsupported){this.toast('第'+(unsupported.bar+1)+'小节的弦号超出当前手指分工。请选入门版或先改编，整首仍用手势完成。');return;}}await this.begin(plan,'game');}
 async pauseGame(){if(this.mode!=='game')return;if(this.transport.paused){const token=this.intent;await this.guitar.init();if(token===this.intent&&this.mode==='game'&&this.transport.paused){this.transport.resume();this.game.pause(false);$('performanceSurface').focus({preventScroll:true});}}else if(this.transport.running){this.transport.pause();this.guitar.damp();this.game.pause(true);}}
 gameFinished(){this.mode='idle';this.setControlsLocked(false);$('captionText').textContent='跟奏完成。';$('scoreProgress').textContent='可选择起始段落，再练一遍。';}
 step(info){
  if(['loop','preview'].includes(this.mode)){$('captionText').textContent=getPattern(this.pattern).name+' · 第 '+(Math.floor(info.localStep/this.transport.plan.division)+1)+' 拍';for(const cell of $('rhythmGrid').querySelectorAll('[data-step]'))cell.classList.toggle('active',Number(cell.dataset.step)===info.localStep);}
  if(['demo','practice','game'].includes(this.mode)){
   if(info.countIn){$('scoreProgress').textContent='预备拍 · '+(Math.floor(info.localStep/this.transport.plan.division)+1);$('scoreExpected').textContent=this.leftText(info.chord);}
   else{this.expected=info.chord;if(this.mode==='demo')this.setChord(CHORDS.findIndex(c=>c.name===info.chord),{fromScore:true});$('scoreProgress').textContent=`第 ${info.bar+1} / ${this.score.bars.length} 小节 · 第 ${Math.floor(info.localStep/this.transport.plan.division)+1} 拍`;for(const box of $('scoreBars').children){const active=Number(box.dataset.bar)===info.bar;box.classList.toggle('active',active);if(active){for(const cell of box.querySelectorAll('[data-step]'))cell.classList.toggle('active',Number(cell.dataset.step)===info.localStep);if(info.localStep===0){const list=$('scoreBars'),r=box.getBoundingClientRect(),frame=list.getBoundingClientRect();if(r.top<frame.top||r.bottom>frame.bottom)list.scrollTop+=r.top-frame.top-2;}}}this.updateExpected();}
  }
  if(!info.practice&&!info.countIn&&info.events.length){if(info.events.some(e=>e.action==='cut'))this.feedback({action:'cut',duration:.2});else if(info.events.some(e=>['down','up','pluck'].includes(e.action)))this.feedback({action:'pattern',duration:.22});}
 }
 updateExpected(){if(!this.expected||!['practice','demo'].includes(this.mode))return;const match=CHORDS[this.getChord()].name===this.expected;$('scoreExpected').textContent=this.leftText(this.expected)+(this.mode==='practice'?(match?' · 和弦已准备':' · 等你选和弦'):' · 示范中自动换和弦');$('scoreExpected').classList.toggle('matched',match);}
 async loadLibrary(){try{const r=await fetch(new URL('./songbook/index.json',import.meta.url));if(!r.ok)throw new Error();this.library=await r.json();$('songSelect').replaceChildren(...this.library.map(s=>{const o=el('option','',s.title);o.value=s.file;return o;}));if(this.library.length)await this.loadSong(this.library[0].file);}catch(e){$('scoreTitle').textContent='示例谱暂未加载，可导入JSON';}}
 async loadSong(file){const request=++this.songRequest;try{const entry=this.library?.find(s=>s.file===file);if(!entry)return;const r=await fetch(new URL('./songbook/'+entry.file,import.meta.url));if(!r.ok)throw new Error('未能载入谱面。');const score=await r.json();if(request===this.songRequest)this.loadScore(score);}catch(e){this.toast(e.message);}}
 loadScore(score){const result=validateScore(score);if(!result.valid)throw new Error(result.errors.slice(0,3).join(' '));this.stop();this.songRequest++;this.score=structuredClone(score);this.chordSlots=[...slotsFor(score)];this.onSlots?.(this.chordSlots);this.renderSlots();this.setTranspose(score.transpose??0);this.expected=null;this.onTempo(score.bpm);$('scoreTitle').textContent=score.title;$('scoreMeta').textContent=`${score.meter} · ${score.bpm} BPM · ${score.bars.length} 小节 · 简化伴奏`;$('scoreLyricsInfo').textContent=score.lyrics?'歌词：'+score.lyrics.version+' · 按句对应本谱':score.vocalMode==='instrumental'?'纯音乐':'旧版谱未附歌词';$('scoreNotes').replaceChildren(...(score.notes??[]).map(t=>el('li','',t)));this.renderScoreBars();$('scoreProgress').textContent='先听示范，再选择滚动跟奏。';$('scoreExpected').textContent='左手先选和弦，右手到拍点再弹。';$('scoreError').hidden=true;this.game.setScore(score);}
 renderScoreBars(){
  if(!this.score)return;const score=this.score,m=METERS[score.meter];$('scoreBars').replaceChildren(...score.bars.map((bar,index)=>{
   const box=el('article','score-bar');box.dataset.bar=index;box.append(el('div','score-bar-heading',`第 ${index+1} 小节${bar.section?' · '+bar.section:''}`));
   for(const cue of lyricsForBar(score,index)){box.append(el('p','score-lyric',(cue.bar<index?'（接上一句）':'')+cue.text));if(cue.translation)box.append(el('p','score-lyric-translation',cue.translation));}
   const left=el('div','score-left-actions');for(const change of [{step:0,chord:bar.chord},...(bar.changes??[])])left.append(el('p','',this.leftText(change.chord)+' · 第'+(Math.floor(change.step/m.division)+1)+'拍'+(change.step%m.division?'后半拍':'')));box.append(left,this.makeBeatGrid(barEvents(bar),score.meter,step=>chordAtStep(bar,step)));return box;
  }));
 }
 async importFile(file){if(!file)return;try{if(file.size>120000)throw new Error('谱面超过120 KB，请分段导入。');this.loadScore(JSON.parse(await file.text()));this.toast('已在本机载入谱面。');}catch(e){$('scoreError').textContent=e instanceof SyntaxError?'这不是有效的JSON文件。':e.message;$('scoreError').hidden=false;}finally{$('scoreFile').value='';}}
 playScore(practice){if(this.score)this.begin(scorePlan(this.score,{countIn:true}),practice?'practice':'demo');}
 downloadScore(){if(!this.score)return;const blob=new Blob([JSON.stringify(this.score,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=this.score.title.replace(/[\\/:*?"<>|]/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 async startLesson(){await this.loadSong('twinkle.json');if(this.game.isOpen)this.game.close();this.stop();this.lessonStep=0;$('lessonPanel').hidden=false;this.renderLesson();$('performanceSurface').scrollIntoView({block:'start',behavior:'smooth'});$('performanceSurface').focus({preventScroll:true});}
 endLesson(){this.lessonStep=null;$('lessonPanel').hidden=true;}
 renderLesson(){const tasks=this.inputMode==='gesture'?['左手只举食指，等 C 标签亮起。右手先不动。','保持左手的 C。右手五指张开，向下挥动一次。','右手拇指向掌心轻收一下，拨C的低音5弦，再松开。','右手五指全部收紧成拳，停住余音。']:['左手点按 Q（或1），选 C 和弦，然后松开。','右手按 H，下扫一次。','右手按 I，拨第5弦。','右手小指按 ;，停住余音。'];$('lessonGoal').textContent=this.lessonStep>=4?'四步完成。你已经能选和弦、扫弦、拨弦和停音。':this.mapHands(tasks[this.lessonStep]);$('lessonProgress').textContent='入门练习 '+Math.min(4,this.lessonStep+1)+' / 4';$('lessonFeedback').textContent=this.lessonStep>=4?'✓ 完成，可开始练歌':'按提示完成后会自动进入下一步';$('lessonFeedback').className=this.lessonStep>=4?'is-good':'';$('lessonSong').hidden=this.lessonStep<4;}
 lessonAction(input){if(this.lessonStep===null||this.lessonStep===0||this.lessonStep>=4)return;const h=this.handState,valid=input.source!=='gesture'||h?.selectionReady&&h.chord===input.chord&&input.at-h.time<.3;const correct=(this.lessonStep===3||valid&&input.chord==='C')&&(this.lessonStep===1?input.action==='down':this.lessonStep===2?input.action==='pluck'&&input.string===5:input.action==='cut');if(correct){this.lessonStep++;this.renderLesson();}else{$('lessonFeedback').className='is-bad';$('lessonFeedback').textContent='还差一点，按上面的提示再试一次。';}}
}
