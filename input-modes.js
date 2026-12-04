import {CHORDS,DEFAULT_SLOTS} from './gestures.js?v=0.6.0';
export const STRING_KEYS=['U','I','O','J','K','L'];
export const CHORD_KEYS=['Q','W','E','A','S','D'];
export const KEYBOARD_BINDINGS={chords:'Q W E / A S D (1–6 aliases; tap to latch)',chordKeys:CHORD_KEYS,down:'H / ArrowDown',up:'Y / ArrowUp',bass:'Space',cut:'Semicolon',chuck:'Quote',palmMute:'Shift (hold)',treble:'M',pause:'P',strings:['U:6','I:5','O:4','J:3','K:2','L:1'],stop:'Escape'};
export const GESTURE_BINDINGS={chords:'左手比1–5或拇指加小指的6；握拳保持。默认C Dm Em F G Am，以当前歌曲六槽为准',down:'右手张掌短促下挥；缓慢回位不弹',up:'右手张掌短促上挥',pluck:'手腕停稳，手掌略斜向摄像头；拇指轻收拨低音，食指3、中指2、无名指1；小指自然放松，松开再拨',treble:'食指、中指、无名指一起轻收，小指自然放松，合拨3、2、1弦',cut:'五指全部收紧成拳，停止余音；松开后可再次止音',chuck:'四根长手指收拢，拇指留在外侧，整掌短促下拍，发嚓声并收掉余音',palmMute:'移到演奏手外侧的着色区域内弹短音；移回正常区恢复延音，不用开关手势'};
export function gestureFinger(string,chord='C'){
 const shape=CHORDS.find(c=>c.name===chord);if(!shape)return null;const bass=6-shape.frets.findIndex(f=>f>=0);
 return string===bass?'拇指':({3:'食指',2:'中指',1:'无名指'}[string]??null);
}
export function keyboardCommand(event){
 if(event.ctrlKey||event.metaKey||event.altKey||event.repeat)return null;
 const code=event.code;
 if(/^(Digit|Numpad)[1-6]$/.test(code))return {type:'chord',slot:Number(code.at(-1))-1};
 const c=CHORD_KEYS.indexOf(code?.replace('Key',''));if(c>=0)return {type:'chord',slot:c};
 if(code==='KeyH'||code==='ArrowDown'||code==='KeyY'||code==='ArrowUp')return {type:'action',action:code==='KeyH'||code==='ArrowDown'?'down':'up'};
 if(code==='Space')return {type:'action',action:'pluck',string:'bass'};
 if(code==='Semicolon')return {type:'action',action:'cut'};
 if(code==='Quote')return {type:'action',action:'chuck'};
 if(code==='KeyM')return {type:'action',action:'pluck',strings:[3,2,1]};
 if(code==='KeyP')return {type:'transport',action:'pause'};
 const i=STRING_KEYS.indexOf(code?.replace('Key',''));return i>=0?{type:'action',action:'pluck',string:6-i}:null;
}
export function eventStrings(event,chordName){if(event.strings)return [...event.strings];if(event.action!=='pluck')return [];const chord=CHORDS.find(c=>c.name===chordName);return [event.string==='bass'?6-chord.frets.findIndex(f=>f>=0):event.string];}
export function leftInstruction(name,mode,slots=DEFAULT_SLOTS){const number=slots.indexOf(name)+1;if(!number)return name+' 未分配槽位';return mode==='gesture'?`左手比 ${number}${number===6?'（拇指＋小指）':''}，选 ${name}`:`左手点按 ${CHORD_KEYS[number-1]}（或 ${number}），选 ${name}`;}
export function rightInstruction(event,mode,{chord='C',short=false}={}){
 const muted=event.palmMute??event.muted,strings=eventStrings(event,chord);
 if(event.action==='rest'||!event.action)return short?'等，不弹':'这一格不弹，让余音自然延续';
 if(mode==='keyboard'){
  const key=event.action==='cut'?';':event.action==='chuck'?"'":event.action==='down'?'H':event.action==='up'?'Y':event.string==='bass'?'Space':strings.length===3&&[1,2,3].every(s=>strings.includes(s))?'M':strings.map(s=>STRING_KEYS[6-s]).join('+');
  const label=event.action==='cut'?'止住余音':event.action==='chuck'?'拍弦，发嚓声':event.action==='down'?'下扫':event.action==='up'?'上扫':strings.length>1?'合拨'+strings.join('、')+'弦':'拨第'+strings[0]+'弦';
  const pm=muted&&!['cut','chuck'].includes(event.action);return short?(pm?'Shift+':'')+key:`${pm?'按住 Shift，':''}按 ${key}，${label}`;
 }
 if(event.action==='cut')return short?'握拳止音':'右手五指全部收紧成拳，停止余音';
 if(event.action==='chuck')return short?'拇指在外·下拍':'右手四指收拢、拇指留在外侧，整掌短促下拍，发嚓声';
 if(event.action==='down'||event.action==='up')return (muted?(short?'外侧闷音·':'移到演奏手外侧闷音区，'):'' )+(short?(event.action==='down'?'快下扫':'快上扫'):(event.action==='down'?'右手张掌短促下挥，缓慢回位':'右手张掌短促上挥'));
 const fingers=strings.map(s=>gestureFinger(s,chord));if(fingers.some(f=>!f))return '此弦号需先改编';
 const prefix=muted?(short?'外侧闷音·':'外侧闷音区内，'):'';
 if(strings.length>1)return prefix+(short?'合拨'+strings.join('+'):`右手${fingers.join('、')}一起轻收，小指放松，合拨 ${strings.join('、')} 弦`);
 return prefix+(short?fingers[0]+strings[0]+'弦':`右手${fingers[0]}轻收，拨${strings[0]>=4?'低音 ':''}第 ${strings[0]} 弦；松开再拨，小指放松`);
}
export function gestureCompatible(target){return target.action!=='pluck'||target.strings.length>0&&target.strings.every(s=>gestureFinger(s,target.chord));}
