import {CHORDS,DEFAULT_SLOTS,chordIndex,soundingChord,CONNECTIONS,GestureController} from './gestures.js?v=0.6.0';
import {Guitar} from './music.js?v=0.6.0';
import {PerformanceGestures} from './performance-gestures.js?v=0.6.0';
import {Studio} from './studio.js?v=0.6.0';
import {CHORD_KEYS,keyboardCommand} from './input-modes.js?v=0.6.0';
import {AutoHandSetup} from './hand-setup.js?v=0.6.0';
import {Rehearsal} from './rehearsal.js?v=0.6.0';

const $=id=>document.getElementById(id);
const guitar=new Guitar(),gesture=new GestureController(),performanceGesture=new PerformanceGestures();
let handsWereVisible=false;
let studio=null,selected=0,playTimer=null,toastTimer=null;
let stream=null,detector=null,detectorPromise=null,cameraFrame=null,cameraActive=false,startingCamera=false,cameraGeneration=0,lastVideoTime=-1,lastDetectAt=0;
let swapped=false,calibration=null,calibrationSession=null,calibrationReady=false,lastCameraChord=null;
const video=$('webcam'),canvas=$('handCanvas'),ctx=canvas.getContext('2d');
const settings={tempo:84,volume:43,swapped:false,sensitivity:'standard'};
try{const saved=JSON.parse(localStorage.getItem('air-chords-v1')||'{}');if(Number.isFinite(saved.tempo))settings.tempo=Math.max(40,Math.min(160,saved.tempo));if(Number.isFinite(saved.volume))settings.volume=Math.max(0,Math.min(100,saved.volume));settings.swapped=!!saved.swapped;}catch{}
try{const saved=JSON.parse(localStorage.getItem('air-chords-v1')||'{}');if(['standard','sensitive','steady'].includes(saved.sensitivity))settings.sensitivity=saved.sensitivity;const c=saved.calibration;if([2,3,4].includes(c?.version)&&[c.thumbThreshold,c.openThreshold,c.closeThreshold].every(Number.isFinite)&&c.thumbThreshold>=-.5&&c.thumbThreshold<=1.5&&c.closeThreshold>=.16&&c.openThreshold<=.86&&c.openThreshold>c.closeThreshold)calibration=c;}catch{}
$('tempo').value=settings.tempo;$('volume').value=settings.volume;$('sensitivity').value=settings.sensitivity;swapped=settings.swapped;guitar.setVolume(settings.volume/100);
function saveSettings(){try{localStorage.setItem('air-chords-v1',JSON.stringify({tempo:Number($('tempo').value),volume:Number($('volume').value),sensitivity:$('sensitivity').value,swapped,calibration}));}catch{}}
function toast(message){clearTimeout(toastTimer);$('toast').textContent=message;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3200);}
function handNames(){return {selection:swapped?'右手':'左手',performance:swapped?'左手':'右手'};}
function updateHandInstructions(){
 const h=handNames(),keyboard=studio?.inputMode==='keyboard';
 document.querySelector('.camera-intro h1').textContent=keyboard?'键盘就绪，开始弹唱。':'把和弦，交给双手。';
 document.querySelector('.intro-description').innerHTML=keyboard?'左手点按 Q 选 C，右手 H 下扫。<br>空格拨低音，; 止音，按住 Shift 发短音。':h.selection+'比数字选和弦，'+h.performance+'张掌上下挥动扫弦。<br>拇指拨低音，食指、中指、无名指拨高音。';
 $('stageHint').textContent=keyboard?'QWE/ASD选和弦 · H/Y扫弦 · 空格低音 · ;止音':h.selection+'选和弦 · '+h.performance+'挥动扫弦或轻收手指拨弦';
 if(!studio||studio.mode==='idle')$('captionText').textContent=keyboard?'左手选和弦，右手按拍发声。':h.selection+'定和弦，'+h.performance+'按拍发声。';
 $('cameraStatus').textContent=keyboard?'键盘演奏':cameraActive?calibrationReady?'双手已就绪':'正在适应双手':'摄像头未开启';
 $('swapHands').hidden=keyboard;$('cameraStage').classList.toggle('hands-swapped',swapped);
}
function diagram(chord){
  const x=i=>12+i*14,y=f=>23+(f-.5)*19;let svg='<svg viewBox="0 0 94 112" role="img" aria-label="'+chord.name+' 指法，六弦至一弦：'+chord.frets.map(f=>f<0?'不弹':f===0?'空弦':f+'品').join('、')+'">';
  for(let i=0;i<6;i++){svg+=`<path d="M${x(i)} 23V99" stroke="#aab39a" stroke-width=".7"/>`;if(chord.frets[i]===0)svg+=`<circle cx="${x(i)}" cy="13" r="2.5" stroke="#899777" stroke-width=".8"/>`;if(chord.frets[i]<0)svg+=`<path d="m${x(i)-2} 11 4 4m-4 0 4-4" stroke="#a4ad96" stroke-width=".8"/>`;}
  for(let i=0;i<5;i++)svg+=`<path d="M12 ${23+i*19}H82" stroke="${i===0?'#748663':'#aab39a'}" stroke-width="${i===0?'2.6':'.7'}"/>`;
  if(chord.barre)svg+=`<path d="M12 ${y(chord.barre)}H82" stroke="#6a8850" stroke-width="7"/>`;
  chord.frets.forEach((f,i)=>{if(f>0 && !(chord.barre===f))svg+=`<circle cx="${x(i)}" cy="${y(f)}" r="4.2" fill="#6a8850" stroke="none"/>`;});
  return svg+'</svg>';
}
function renderChordCards(slots=DEFAULT_SLOTS){
 $('chordCards').replaceChildren();slots.forEach((name,slot)=>{
  const index=chordIndex(name),chord=CHORDS[index],card=document.createElement('button');card.className='chord-card';card.dataset.chord=index;card.setAttribute('aria-pressed',String(index===selected));card.setAttribute('aria-label',`${slot+1}号槽 ${chord.name}${studio?.inputMode==='keyboard'?'，'+CHORD_KEYS[slot]+'键':''}`);card.innerHTML=`<span><span class="card-name">${chord.name}</span><span class="card-mood">${chord.mood}</span></span><span class="card-key"><span>槽位</span><kbd>${studio?.inputMode==='keyboard'?CHORD_KEYS[slot]+' · ':''}${slot+1}</kbd></span><span class="card-active" aria-hidden="true"></span>`;card.disabled=studio?.inputMode!=='keyboard';card.addEventListener('click',()=>{if(studio?.inputMode==='keyboard')selectChord(index,{source:'keyboard'});});$('chordCards').append(card);
 });
}
renderChordCards();
function selectChord(index,{fromGesture=false,fromScore=false,source='system'}={}){
  const inputSource=fromGesture?'gesture':fromScore?'demo':source;if(['gesture','keyboard'].includes(inputSource)&&studio&&!studio.sourceAllowed(inputSource,{control:fromGesture}))return;
  if(!fromGesture)gesture.syncChord(index);
  const previous=selected,changed=selected!==index;selected=index;const chord=CHORDS[index];$('soundingChord').textContent='实音 '+soundingChord(chord.name,guitar.transpose)+' · 指型不变';$('chordName').textContent=chord.name;$('chordFullName').textContent=chord.full;$('chordNotes').textContent=chord.notes;$('stageCurrent').textContent=chord.name;$('chordDiagram').innerHTML=diagram(chord);$('chordDiagram').setAttribute('aria-label',chord.name+' 吉他指法图');
  document.querySelectorAll('.chord-card').forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.chord)===index)));document.querySelectorAll('.ladder-item').forEach(el=>el.classList.toggle('active',Number(el.dataset.chord)===index));
  if(changed)studio?.onChordChange(previous,index,{fromScore});studio?.acceptChord(index,inputSource);
}
function animatePlay(duration=.6){
  clearTimeout(playTimer);$('cameraStage').classList.remove('playing');void $('cameraStage').offsetWidth;$('cameraStage').classList.add('playing');$('soundMeter').classList.add('active');$('audioStatus').textContent='正在弹奏 · '+CHORDS[selected].name;
  playTimer=setTimeout(()=>{$('cameraStage').classList.remove('playing');$('soundMeter').classList.remove('active');$('audioStatus').textContent='木吉他音色';},Math.max(.6,duration)*1000);
}
function actionFeedback({action,string,strings,muted=false,duration=.6}){if(action==='cut'){clearTimeout(playTimer);$('cameraStage').classList.remove('playing');$('soundMeter').classList.remove('active');$('audioStatus').textContent='切音 · 余音停止';playTimer=setTimeout(()=>$('audioStatus').textContent='木吉他音色',350);return;}animatePlay(duration);$('audioStatus').textContent=action==='chuck'?'拍弦 · 嚓':(muted?'闷音 · ':'')+(strings?'合拨 '+strings.join('、')+' 弦':string?`第 ${string} 弦`:'正在弹奏 · '+CHORDS[selected].name);}
async function perform({direction='down',source='keyboard',velocity,spread}={}){
 if(!studio?.sourceAllowed(source))return;
 const muted=studio.muted;studio.registerAction({action:direction,source,muted});
 try{const duration=await guitar.play(selected,{mode:'strum',direction,palmMute:muted,velocity,spread});if(duration)actionFeedback({action:'play',muted,duration});}catch(e){toast(e.message||'声音未能启动，请重试。');}
}
function stopAuto(){studio?.stop();if(!studio)guitar.damp();clearTimeout(playTimer);$('soundMeter').classList.remove('active');$('audioStatus').textContent='木吉他音色';}
$('playChord').addEventListener('click',()=>perform());
function updateSliders(){for(const id of ['tempo','volume']){const el=$(id),progress=(Number(el.value)-Number(el.min))/(Number(el.max)-Number(el.min))*100;el.style.setProperty('--progress',progress+'%');} $('tempoValue').innerHTML=$('tempo').value+' <small>BPM</small>';$('volumeValue').innerHTML=$('volume').value+'<small>%</small>';}
$('tempo').addEventListener('input',()=>{updateSliders();saveSettings();studio?.tempoChanged();});$('volume').addEventListener('input',()=>{updateSliders();guitar.setVolume(Number($('volume').value)/100);saveSettings();});
$('swapHands').addEventListener('click',()=>{cancelCalibration();stopAuto();swapped=!swapped;lastCameraChord=null;gesture.reset();saveSettings();if(cameraActive)beginCalibration();updateHandInstructions();studio.refreshModeUI();studio.renderRhythm();studio.renderScoreBars();$('swapHands').textContent=swapped?'左右手已互换':'左右手互换';toast(swapped?'右手选和弦，左手弹奏':'左手选和弦，右手弹奏');});
$('sensitivity').addEventListener('change',()=>{gesture.reset();performanceGesture.reset();saveSettings();toast($('sensitivity').value==='sensitive'?'扫弦已设为灵敏：张掌轻挥即可':$('sensitivity').value==='steady'?'扫弦已设为稳健，适合容易误触时使用':'扫弦已设为标准灵敏度');});
function showCalibrationStep(){
 const s=calibrationSession;if(!s)return;const h=handNames();
 const instructions=[`${h.selection}伸开四指，拇指收回；${h.performance}放在画面中间附近，自然张开、略斜向镜头。`,`${h.selection}把拇指也伸开，变成五指；${h.performance}保持张开。`,`${h.selection}保持五指；${h.performance}拇指收回，四指轻轻弯向掌心。`];
 $('calibrationStep').textContent=(s.step+1)+' / 3';$('calibrationInstruction').textContent=instructions[s.step];$('calibrationProgress').value=0;
}
function cancelCalibration(){calibrationSession=null;calibrationReady=false;$('calibrationPanel').hidden=true;document.body.classList.remove('hands-preparing');gesture.reset();performanceGesture.reset();}
function beginCalibration(){
 stopAuto();gesture.reset();performanceGesture.reset();calibrationReady=false;lastCameraChord=null;calibrationSession=new AutoHandSetup();
 document.body.classList.add('hands-preparing');$('calibrationPanel').hidden=false;$('gestureFeedback').hidden=true;$('calibrationStatus').textContent='正在自动适应双手';$('calibrationNote').textContent='按提示保持，会自动进入下一步。';showCalibrationStep();updateHandInstructions();
 document.querySelector('.camera-view').scrollIntoView({block:'start',behavior:'smooth'});
}
function collectCalibration(state,now){
 const s=calibrationSession;if(!s)return;const result=s.update(state,now);
 if(result.changed)showCalibrationStep();$('calibrationProgress').value=result.progress;$('calibrationNote').textContent=result.hint??'';
 if(result.ready){calibration=result.profile;calibrationSession=null;calibrationReady=true;saveSettings();gesture.reset();performanceGesture.reset();document.body.classList.remove('hands-preparing');$('calibrationPanel').hidden=true;$('gestureFeedback').hidden=false;$('calibrationStatus').textContent='双手已就绪 · 开启时自动准备';updateHandInstructions();}
}
const heldShift=new Set();
document.addEventListener('keydown',event=>{
 if($('helpDialog').open)return;
 if(event.code==='Escape'){if(calibrationSession)stopCamera();stopAuto();return;}
 if(studio?.inputMode!=='keyboard')return;
 if(event.ctrlKey||event.metaKey||event.altKey||event.target.matches('input,select,textarea')||event.target.isContentEditable)return;
 if(event.code==='ShiftLeft'||event.code==='ShiftRight'){heldShift.add(event.code);studio.setKeyboardMute(true);return;}
 const command=keyboardCommand(event);if(!command)return;
 event.preventDefault();
 if(command.type==='chord')selectChord(chordIndex(studio.chordSlots[command.slot]),{source:'keyboard'});
 else if(command.type==='transport')studio.pauseGame();
 else if(command.action==='chuck')studio.chuck({source:'keyboard'});
 else if(command.action==='down')perform({source:'keyboard'});
 else if(command.action==='up')studio.strumUp({source:'keyboard'});
 else if(command.action==='cut')studio.cut({source:'keyboard'});
 else if(command.strings)studio.pluckMany(command.strings,{source:'keyboard'});
 else studio.pluck(command.string,{source:'keyboard'});
});
document.addEventListener('keyup',event=>{if(event.code==='ShiftLeft'||event.code==='ShiftRight'){heldShift.delete(event.code);studio?.setKeyboardMute(heldShift.size>0);}});
window.addEventListener('blur',()=>{heldShift.clear();studio?.setKeyboardMute(false);});
$('helpButton').addEventListener('click',()=>$('helpDialog').showModal());$('closeHelp').addEventListener('click',()=>$('helpDialog').close());$('helpStartLesson').addEventListener('click',()=>{$('helpDialog').close();studio.startLesson();});$('helpDialog').addEventListener('click',e=>{if(e.target===$('helpDialog')){const rect=$('helpDialog').getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)$('helpDialog').close();}});

async function getDetector(){
  if(detector)return detector;
  if(!detectorPromise)detectorPromise=(async()=>{
    const {FilesetResolver,HandLandmarker}=await import('./assets/vision/vision_bundle.mjs');
    const vision=await FilesetResolver.forVisionTasks(new URL('./assets/vision/wasm/',import.meta.url).href);
    const options={baseOptions:{modelAssetPath:new URL('./assets/vision/hand_landmarker.task',import.meta.url).href,delegate:'GPU'},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.6,minHandPresenceConfidence:.55,minTrackingConfidence:.55};
    try{detector=await HandLandmarker.createFromOptions(vision,options);}catch{options.baseOptions.delegate='CPU';detector=await HandLandmarker.createFromOptions(vision,options);}
    return detector;
  })().catch(e=>{detectorPromise=null;throw e;});
  return detectorPromise;
}
function resizeCanvas(){const ratio=Math.min(window.devicePixelRatio||1,2);const rect=canvas.getBoundingClientRect();if(canvas.width!==Math.round(rect.width*ratio)||canvas.height!==Math.round(rect.height*ratio)){canvas.width=Math.round(rect.width*ratio);canvas.height=Math.round(rect.height*ratio);}}
function canvasPoint(point){const w=canvas.width,h=canvas.height,vw=video.videoWidth||w,vh=video.videoHeight||h;const scale=Math.min(w/vw,h/vh),dx=(w-vw*scale)/2,dy=(h-vh*scale)/2;return {x:w-(point.x*vw*scale+dx),y:point.y*vh*scale+dy};}
function drawHands(result,roles){
  resizeCanvas();ctx.clearRect(0,0,canvas.width,canvas.height);const ratio=Math.min(window.devicePixelRatio||1,2);
  if(calibrationReady&&calibration?.bridge){const b=calibration.bridge,edge=canvasPoint({x:b.x+b.direction*b.enter,y:0}).x;ctx.fillStyle='rgba(213,174,102,.13)';ctx.fillRect(b.direction>0?0:edge,0,b.direction>0?edge:canvas.width-edge,canvas.height);ctx.setLineDash([6*ratio,5*ratio]);ctx.strokeStyle='#dbbd7c';ctx.beginPath();ctx.moveTo(edge,0);ctx.lineTo(edge,canvas.height);ctx.stroke();ctx.setLineDash([]);}
  result.landmarks.forEach((points,i)=>{const choosing=roles.left===i;const coords=points.map(canvasPoint);ctx.strokeStyle=choosing?'#d8ee9e':roles.right===i?'#eef3dd':'#a3b5a1';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=1.3*ratio;ctx.globalAlpha=.85;for(const [a,b]of CONNECTIONS){ctx.beginPath();ctx.moveTo(coords[a].x,coords[a].y);ctx.lineTo(coords[b].x,coords[b].y);ctx.stroke();}for(const index of [0,4,8,12,16,20]){ctx.beginPath();ctx.arc(coords[index].x,coords[index].y,(index===0?3.2:2.3)*ratio,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;});
}
function cameraLoop(now){
  if(!cameraActive)return;
  if(video.readyState>=2 && video.currentTime!==lastVideoTime && now-lastDetectAt>=32){
    lastVideoTime=video.currentTime;lastDetectAt=now;
    try{
      const result=detector.detectForVideo(video,now),mode='unified',calibrating=!!calibrationSession;const state=gesture.update(result.landmarks,result.handedness,now,{swapped,mode:mode==='unified'?'swipe':mode,worldLandmarks:result.worldLandmarks,aspect:video.videoWidth/video.videoHeight,sensitivity:$('sensitivity').value,calibration,suppress:calibrating||studio?.demonstrating});state.aspect=video.videoWidth/video.videoHeight;drawHands(result,state.roles);
      if(state.chord!==null)selectChord(chordIndex(studio.chordSlots[state.chord]),{fromGesture:true});
      if(!calibrating&&state.leftStatus==='已锁定'&&Number.isInteger(state.candidate))lastCameraChord=studio.chordSlots[state.candidate];
      studio.observeHands({cameraActive:true,time:guitar.ctx?.currentTime??0,chord:lastCameraChord,selectionReady:!calibrating&&lastCameraChord===CHORDS[selected].name&&!!state.left?.geometryValid,calibrated:calibrationReady,performanceValid:!calibrating&&!!(state.right?.geometryValid??state.right?.valid)});
      const visible=!!state.left?.geometryValid&&!!state.right?.geometryValid;if(handsWereVisible&&!visible){guitar.generation++;guitar.cancelPending('manual');}handsWereVisible=visible;
      let action={handled:false,hint:null};
      if(calibrating||studio.demonstrating||!state.left?.geometryValid){if(calibrating)collectCalibration(state,now);performanceGesture.reset();studio.setMute(false);}else{
        const bassString=6-CHORDS[selected].frets.findIndex(f=>f>=0);
        action=performanceGesture.update(state,now,{mode,landmarks:result.landmarks,worldLandmarks:result.worldLandmarks,aspect:video.videoWidth/video.videoHeight,calibration,bassString,sensitivity:$('sensitivity').value});
        if(action.handled)gesture.disarmPerformance();if(action.string!==null&&action.string!==undefined&&action.string!==studio.selectedString)studio.chooseString(action.string);
        studio.setMute(!!action.muted);$('handTone').textContent=action.muted?'外侧区 · 闷音':'主区域 · 自然延音';
        if(action.action==='down'||action.action==='up')perform({direction:action.action,velocity:action.velocity,spread:action.spread,source:'gesture'});else if(action.action==='chuck')studio.chuck({source:'gesture',velocity:action.velocity});else if(action.action==='cut')studio.cut({source:'gesture'});else if(action.action==='mute')studio.setMute(!studio.muted);else if(action.action==='pluck'){if(action.strings)studio.pluckMany(action.strings,{source:'gesture'});else studio.pluck(action.string,{source:'gesture'});}
      }
      const selectionHand=swapped?'右手':'左手',playHand=swapped?'左手':'右手';
      $('leftFeedback').textContent=state.leftCount===null?selectionHand+'：'+state.leftStatus:state.leftStatus==='已锁定'?`${selectionHand}：${CHORDS[selected].name} 已锁定`:state.candidate!==null?`${selectionHand}：${state.leftCount} 指 · 确认 ${Math.round(state.progress*100)}%`:selectionHand+'：'+state.leftStatus;
      $('rightFeedback').textContent=playHand+'：'+(action.hint||state.rightStatus);$('rightFeedback').classList.toggle('ready',state.armed&&!action.handled);$('leftFeedback').classList.toggle('ready',state.leftStatus==='已锁定');
    }catch(e){console.error('Hand detection failed',e);stopCamera();showCameraMessage('手势识别暂时中断，请重新开启摄像头，或在顶部选择键盘模式。');return;}
  }
  cameraFrame=requestAnimationFrame(cameraLoop);
}
function showCameraMessage(message){$('cameraMessage').textContent=message;$('cameraMessage').hidden=false;}
async function startCamera(){
  if(startingCamera||cameraActive)return;if(studio?.inputMode!=='gesture'){toast('先选择手势模式，再开启摄像头。');return;}
  if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia){showCameraMessage('摄像头需要在 HTTPS 或 localhost 中打开。也可在顶部选择键盘模式。');return;}
  startingCamera=true;const generation=++cameraGeneration;$('startCamera').disabled=true;$('startCamera').querySelector('span').textContent='正在准备摄像头…';$('cameraMessage').hidden=true;
  let acquired=null;
  try{
    await guitar.init();
    const detectorReady=getDetector();detectorReady.catch(()=>{});
    acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:960},height:{ideal:540}},audio:false});
    stream=acquired;video.srcObject=stream;await video.play();$('startCamera').querySelector('span').textContent='正在加载手势识别…';await detectorReady;
    if(generation!==cameraGeneration){acquired.getTracks().forEach(t=>t.stop());return;}
    cameraActive=true;lastCameraChord=null;studio.observeHands({cameraActive:true,time:guitar.ctx?.currentTime??0,calibrated:false,selectionReady:false,performanceValid:false});lastVideoTime=-1;lastDetectAt=0;gesture.reset();$('cameraStage').classList.add('camera-on');$('cameraIntro').hidden=true;$('stopCamera').hidden=false;$('gestureFeedback').hidden=true;
    updateHandInstructions();beginCalibration();stream.getVideoTracks()[0].addEventListener('ended',()=>{if(cameraActive){stopCamera();showCameraMessage('摄像头已断开。重新连接后可再次开启。');}},{once:true});cameraFrame=requestAnimationFrame(cameraLoop);
  }catch(error){
    if(acquired)acquired.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;
    const messages={NotAllowedError:'摄像头权限未开启。请在浏览器地址栏允许摄像头后重试；也可在页面顶部选择键盘模式。',NotFoundError:'没有找到摄像头。连接摄像头后重试，或在页面顶部选择键盘模式。',NotReadableError:'摄像头可能正被其他应用占用，请关闭占用的应用后重试。',OverconstrainedError:'当前摄像头无法使用，请换一个摄像头后重试。'};
    showCameraMessage(messages[error.name]||'手势识别未能加载，请检查连接后重试，或在页面顶部选择键盘模式。');console.error('Camera start failed',error);
  }finally{startingCamera=false;$('startCamera').disabled=false;$('startCamera').querySelector('span').textContent='开启手势演奏';}
}
function stopCamera(){
  cancelCalibration();studio?.rehearsal?.stop();studio?.setMute(false);
  studio?.observeHands({cameraActive:false,time:guitar.ctx?.currentTime??0,calibrated:false,selectionReady:false,performanceValid:false});if(studio?.mode==='game'&&studio.transport.running)studio.pauseGame();
  cameraActive=false;cameraGeneration++;if(cameraFrame)cancelAnimationFrame(cameraFrame);cameraFrame=null;
  if(stream)stream.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;ctx.clearRect(0,0,canvas.width,canvas.height);gesture.reset();performanceGesture.reset();$('cameraStage').classList.remove('camera-on');$('cameraIntro').hidden=false;$('stopCamera').hidden=true;$('gestureFeedback').hidden=true;$('cameraStatus').textContent='CAMERA OFF';updateHandInstructions();studio?.modeChanged();
}
$('startCamera').addEventListener('click',startCamera);$('stopCamera').addEventListener('click',stopCamera);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopAuto();});
window.addEventListener('pagehide',()=>{stopCamera();stopAuto();});
new ResizeObserver(()=>{if(cameraActive)resizeCanvas();}).observe($('cameraStage'));
studio=new Studio({guitar,getChord:()=>selected,setChord:selectChord,feedback:actionFeedback,toast,getHands:handNames,onInputMode:mode=>{heldShift.clear();gesture.reset();performanceGesture.reset();lastCameraChord=null;if(mode==='keyboard')stopCamera();updateHandInstructions();},onSlots:slots=>{renderChordCards(slots);lastCameraChord=null;gesture.reset();performanceGesture.reset();selectChord(chordIndex(slots[0]));},onTranspose:()=>selectChord(selected),onTempo:bpm=>{$('tempo').value=bpm;updateSliders();saveSettings();}});
studio.rehearsal=new Rehearsal(studio);
if(studio.inputMode==='keyboard')stopCamera();studio.modeChanged();selectChord(selected);updateSliders();if(swapped)$('swapHands').textContent='左右手已互换';
updateHandInstructions();
$('calibrationStatus').textContent='开启摄像头后自动适应双手';
// Prime small audio samples only; camera assets are loaded after the camera button is pressed.
document.addEventListener('pointerdown',()=>{guitar.init().then(()=>guitar.loading).then(tone=>{if(tone==='synth')toast('采样暂未加载，已使用本地拨弦音色。');}).catch(()=>{});},{once:true});
