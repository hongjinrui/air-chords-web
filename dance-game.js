import {CHORDS} from './gestures.js?v=0.6.0';
import {gamePlan,buildTargets,RhythmJudge} from './game-judge.js?v=0.6.0';
import {lyricAt,lyricStart} from './lyrics.js?v=0.6.0';
import {rightInstruction} from './input-modes.js?v=0.6.0';
const $=id=>document.getElementById(id);
const handTrackLabel=t=>(t.muted&&!['cut','chuck'].includes(t.action)?'闷':'')+({down:'下扫',up:'上扫',cut:'握拳止音',chuck:'下拍拍弦',pluck:t.strings.length>1?'合拨':t.strings[0]>=4?'拇指':({3:'食指',2:'中指',1:'无名指'}[t.strings[0]])}[t.action]??'等待');
export class DanceGame{
 constructor(studio){
  this.studio=studio;this.state='idle';this.isOpen=false;this.frame=null;this.lastLyric='';
  try{const s=JSON.parse(localStorage.getItem('air-chords-game-v1')||'{}');if(['easy','score'].includes(s.difficulty))$('gameDifficulty').value=s.difficulty;if(Number.isFinite(s.latency))$('gameLatency').value=Math.max(0,Math.min(250,s.latency));}catch{}
  this.canvas=$('gameTrack');this.ctx=this.canvas.getContext('2d');
  $('enterGame').addEventListener('click',()=>this.open());$('exitGame').addEventListener('click',()=>this.close());
  $('startGame').addEventListener('click',()=>studio.playGame());$('pauseGame').addEventListener('click',()=>studio.pauseGame());$('stopGame').addEventListener('click',()=>studio.stop());
  $('gameSongSelect').addEventListener('change',()=>studio.loadSong($('gameSongSelect').value));
  for(const id of ['gameDifficulty','gameStartBar'])$(id).addEventListener('change',()=>{studio.stop();this.persist();this.preview();});
  $('gameLatency').addEventListener('input',()=>{this.persist();this.optionsChanged();});
  $('gameTempo').addEventListener('change',()=>{const bpm=Number($('gameTempo').value);if(!Number.isFinite(bpm)||bpm<40||bpm>160){$('gameTempo').value=$('tempo').value;return;}studio.onTempo(bpm);studio.tempoChanged();});
  $('gameSettings').addEventListener('click',()=>{const open=document.querySelector('.workspace').classList.toggle('game-settings-open');$('gameSettings').setAttribute('aria-pressed',String(open));});
  this.optionsChanged();
 }
 get options(){return {difficulty:$('gameDifficulty').value,startBar:Number($('gameStartBar').value)||0};}
 get active(){return ['running','paused','finishing'].includes(this.state);}
 persist(){try{localStorage.setItem('air-chords-game-v1',JSON.stringify({input:this.studio.inputMode,difficulty:$('gameDifficulty').value,latency:Number($('gameLatency').value)}));}catch{}}
 optionsChanged(){
  $('gameLatencyValue').textContent=$('gameLatency').value+' ms';$('gameLatency').disabled=this.studio.inputMode!=='gesture';
  $('gameInstruction').textContent=$('gameDifficulty').value==='easy'?'入门档将音符简化为每拍一次自然下扫，保留切音。手势模式张掌下挥；键盘模式按↓。':'原谱档检查每次扫弦、拨弦和闷音。当前演奏方式贯穿整首，不会自动改成另一种输入。';
 }
 syncLibrary(){
  const items=this.studio.library??[];$('gameSongSelect').replaceChildren(...items.map(item=>{const o=document.createElement('option');o.value=item.file;o.textContent=item.title;return o;}));
  const match=items.find(s=>s.title===this.studio.score?.title);if(match){$('gameSongSelect').value=match.file;$('songSelect').value=match.file;}else if(this.studio.score){const o=document.createElement('option');o.value='imported';o.textContent=this.studio.score.title+'（已导入）';$('gameSongSelect').append(o);$('gameSongSelect').value='imported';}
 }
 setScore(score){
  this.score=score;this.syncLibrary();$('gameTempo').value=$('tempo').value;
  const options=[{bar:0,label:'从头开始（含前奏）'}];let previous='';score.bars.forEach((bar,i)=>{if(bar.section!==previous&&i)options.push({bar:i,label:(bar.section||'段落')+' · 第'+(i+1)+'小节'});previous=bar.section;});
  $('gameStartBar').replaceChildren(...options.map(item=>{const o=document.createElement('option');o.value=item.bar;o.textContent=item.label;return o;}));this.preview();
 }
 preview(){if(!this.score)return;this.plan=gamePlan(this.score,this.options);this.judge=new RhythmJudge(buildTargets(this.plan));this.state='idle';this.lastPosition=null;this.optionsChanged();this.updateStats();this.lastLyric='';if(this.isOpen)this.draw();}
 open(){
  if(this.isOpen)return;this.studio.stop();this.isOpen=true;$('dancePanel').hidden=false;document.querySelector('.workspace').classList.add('game-open');$('enterGame').setAttribute('aria-pressed','true');this.preview();this.animate();$('performanceSurface').scrollIntoView({block:'start',behavior:'smooth'});
 }
 close(){this.studio.stop();this.isOpen=false;if(this.frame!==null)cancelAnimationFrame(this.frame);this.frame=null;$('dancePanel').hidden=true;document.querySelector('.workspace').classList.remove('game-open','game-settings-open');$('enterGame').setAttribute('aria-pressed','false');$('gameSettings').setAttribute('aria-pressed','false');}
 attach(plan){
  this.plan=plan;this.judge=new RhythmJudge(buildTargets(plan),{onResult:r=>this.showResult(r)});this.state='running';document.querySelector('.workspace').classList.add('game-running');$('performanceSurface').scrollIntoView({block:'start'});this.lastLyric='';$('gameProgress').textContent='预备拍 · 1';$('pauseGame').disabled=false;$('pauseGame').textContent='暂停';$('startGame').textContent='重新开始';$('gameFeedback').className='';$('gameFeedback').textContent='跟着预备拍准备，提示到竖线时演奏';this.updateStats();
 }
 stop(){document.querySelector('.workspace').classList.remove('game-running');if(this.active){this.state='idle';$('gameFeedback').className='';$('gameFeedback').textContent='已停止。可选起始段落，重新开始。';}$('pauseGame').disabled=true;$('pauseGame').textContent='暂停';$('startGame').textContent='开始跟奏';}
 pause(paused){this.state=paused?'paused':'running';$('pauseGame').textContent=paused?'继续':'暂停';}
 endSoon(){this.state='finishing';}
 timing(){const transport=this.studio.transport,gesture=this.studio.inputMode==='gesture',lag=gesture?Number($('gameLatency').value)/1000:0;return {transport,lag,windowSeconds:gesture?.22:.17};}
 input(input){
  if(!['running','finishing'].includes(this.state))return;
  const expected=this.studio.inputMode,source=input.source==='gesture'?'gesture':'keyboard';
  if(source!==expected){$('gameFeedback').className='';$('gameFeedback').textContent=expected==='gesture'?'当前为手势模式，只有识别到的双手动作计分。':'当前为键盘模式。';return;}
  const {transport,lag,windowSeconds}=this.timing();this.judge.window=windowSeconds/transport.stepSeconds;
  const position=(input.at-transport.startTime-lag)/transport.stepSeconds,h=this.studio.handState;
  const valid=source!=='gesture'||!!(h&&input.at-h.time<.3&&h.performanceValid&&(input.action==='cut'||h.selectionReady&&h.chord===input.chord));
  this.judge.hit(position,{...input,sourceValid:valid});
 }
 showResult(result){
  if(result.kind==='partial'){$('gameFeedback').className='is-partial';$('gameFeedback').textContent=result.reason;}
  else{$('gameFeedback').className=result.kind==='hit'?'is-good':'is-bad';$('gameFeedback').textContent=(result.kind==='hit'?'✓ ':'× ')+this.studio.mapHands(result.reason)+(result.target?' · '+result.target.chord+' · '+rightInstruction(result.target,this.studio.inputMode,{chord:result.target.chord,short:true}):'');}this.updateStats();
 }
 updateStats(){const s=this.judge?.stats;$('gameStats').textContent=s?`命中 ${s.hits}/${s.total} · 连击 ${s.combo} · ${s.accuracy}%`:'命中 0 · 连击 0';}
 animate(){if(!this.isOpen)return;this.draw();this.frame=requestAnimationFrame(()=>this.animate());}
 draw(){
  if(!this.plan||!this.judge)return;
  const active=this.active,t=this.studio.transport,phase=active?t.position:this.lastPosition??(this.judge.targets[0]?.ordinal??2)-2;if(active)this.lastPosition=phase;
  if(!Number.isFinite(phase))return;
  if(['running','finishing'].includes(this.state)){const timing=this.timing();this.judge.window=timing.windowSeconds/t.stepSeconds;this.judge.advance(phase-timing.lag/t.stepSeconds);}
  if(this.state==='finishing'&&this.judge.targets.every(x=>!['pending','partial'].includes(x.state))){this.state='complete';document.querySelector('.workspace').classList.remove('game-running');this.studio.gameFinished();$('pauseGame').disabled=true;$('startGame').textContent='再练一遍';const s=this.judge.stats;$('gameFeedback').className=s.accuracy>=80?'is-good':'is-bad';$('gameFeedback').textContent=`本次完成 · ${s.score} 分 · 最长连击 ${s.best} · 漏弹 ${s.misses} · 错误 ${s.bad+s.extras}`;}
  const target=this.judge.targets.find(x=>['pending','partial'].includes(x.state)&&x.ordinal>=phase-this.judge.window)??this.judge.targets.at(-1);
  if(target){$('gameCueLeft').textContent=this.studio.leftText(target.chord);$('gameCueRight').textContent=this.studio.rightText(target);}
  const index=Math.max(0,Math.min(this.plan.steps.length-1,Math.floor(phase))),step=this.plan.steps[index];
  $('gameProgress').textContent=this.state==='idle'?'准备好后点击开始跟奏':this.state==='paused'?'已暂停':step?.countIn?'预备拍 · '+(Math.floor(step.localStep/this.plan.division)+1):step?'第 '+(step.bar+1)+' / '+this.score.bars.length+' 小节 · 第 '+(Math.floor(step.localStep/this.plan.division)+1)+' 拍':'';
  this.drawLyrics(step,phase-Math.floor(phase));this.drawTrack(phase);
 }
 drawLyrics(step,fraction){
  if(!step)return;const size=this.score.meter==='4/4'?8:6,position=step.bar*size+step.localStep+fraction,active=step.countIn?null:lyricAt(this.score,position);
  const upcoming=(this.score.lyrics?.cues??[]).find(c=>lyricStart(c,size)>position);
  const ready=(this.score.lyrics?.cues??[]).find(c=>(c.endBar??c.bar)*size+(c.endStep??size)>this.options.startBar*size);const text=this.state==='idle'?(ready?'将唱：'+ready.text:this.score.vocalMode==='instrumental'?'纯音乐 · 准备演奏':'准备演奏'):active?.cue.text??(step.countIn?'预备拍 · 准备双手':this.score.vocalMode==='instrumental'?'纯音乐 · 专注手势和节拍':this.score.lyrics?this.score.bars[step.bar]?.section+' · 器乐段':'这份旧谱未附歌词');
  if(text!==this.lastLyric){$('gameLyricCurrent').textContent=text;$('gameLyricTranslation').textContent=active?.cue.translation??'';$('gameLyricNext').textContent=(active?.next??upcoming)?'下一句：'+(active?.next??upcoming).text:'';this.lastLyric=text;}
  $('gameLyricCurrent').style.setProperty('--lyric-progress',(active?.progress??0)*100+'%');
 }
 drawTrack(phase){
  const c=this.ctx,w=this.canvas.clientWidth,h=this.canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);if(w<1||h<1)return;
  if(this.canvas.width!==Math.round(w*dpr)||this.canvas.height!==Math.round(h*dpr)){this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);}c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
  const line=w*.76,gap=84,card=64;c.fillStyle='#0b211d';c.fillRect(0,0,w,h);c.font='13px system-ui';c.textAlign='center';
  for(let beat=Math.floor(phase)-12;beat<phase+12;beat++){if(beat%this.plan.division)continue;const x=line+(phase-beat)*gap;if(x<0||x>w)continue;c.strokeStyle='#a8c4ab22';c.beginPath();c.moveTo(x,25);c.lineTo(x,h-18);c.stroke();c.fillStyle='#9ab19a';if(Math.abs(x-line)>28)c.fillText(String(((Math.floor(beat/this.plan.division)%(this.plan.meter==='4/4'?4:this.plan.meter==='3/4'?3:2))+(this.plan.meter==='4/4'?4:this.plan.meter==='3/4'?3:2))%(this.plan.meter==='4/4'?4:this.plan.meter==='3/4'?3:2)+1),x,17);}
  c.fillStyle='#bfe29422';c.fillRect(line-8,25,16,h-40);c.strokeStyle='#d9f5ac';c.lineWidth=2;c.beginPath();c.moveTo(line,22);c.lineTo(line,h-12);c.stroke();c.fillStyle='#d9f5ac';c.font='13px system-ui';c.fillText('判定',line,17);
  for(const target of this.judge.targets){const x=line+(phase-target.ordinal)*gap;if(x< -card||x>w+card)continue;const hit=target.state==='hit',bad=['bad','miss'].includes(target.state);c.fillStyle=hit?'#266d47':bad?'#8e3545':target.state==='partial'?'#6b6532':'#dce8c6';c.strokeStyle=hit?'#71e5a4':bad?'#ff95a0':'#a5bc82';c.lineWidth=1.2;c.beginPath();if(c.roundRect)c.roundRect(x-card/2,40,card,76,7);else c.rect(x-card/2,40,card,76);c.fill();c.stroke();c.fillStyle=hit||bad?'#ffffff':'#1b3c2d';c.font='14px system-ui';c.fillText((this.studio.chordSlots.indexOf(target.chord)+1)+' '+target.chord,x,60);c.font='bold 14px system-ui';c.fillText(this.studio.inputMode==='gesture'?handTrackLabel(target):rightInstruction(target,'keyboard',{chord:target.chord,short:true}),x,87,card-5);c.font='14px system-ui';c.fillText(hit?'✓':bad?'×':target.action==='pluck'?target.strings.join('+')+'弦':'',x,105);}
 }
}
