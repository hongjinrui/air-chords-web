export const lyricStart=(cue,size)=>cue.bar*size+(cue.step??0);
export const lyricEnd=(cue,size)=>(cue.endBar??cue.bar)*size+(cue.endStep??size);

export function validateLyrics(score,meter){
 const errors=[],mode=score.vocalMode,lyrics=score.lyrics;
 if(mode!==undefined&&!['vocal','instrumental'].includes(mode))errors.push('vocalMode 需为 vocal 或 instrumental。');
 if(mode==='vocal'&&!lyrics)errors.push('歌曲谱需要带拍点的歌词；纯音乐请标为 instrumental。');
 if(lyrics===undefined)return errors;
 if(!lyrics||typeof lyrics!=='object'||Array.isArray(lyrics))return [...errors,'lyrics 需为对象。'];
 for(const field of ['language','version'])if(typeof lyrics[field]!=='string'||!lyrics[field].trim()||lyrics[field].length>160)errors.push('歌词 '+field+' 需为1–160字。');
 if(!['user-provided','public-domain','licensed','original'].includes(lyrics.source))errors.push('歌词需标明 user-provided、public-domain、licensed 或 original 来源。');
 if(lyrics.sourceUrl!==undefined&&(typeof lyrics.sourceUrl!=='string'||!/^https?:\/\//.test(lyrics.sourceUrl)))errors.push('歌词来源需为 http/https 地址。');
 if(!Array.isArray(lyrics.cues)||!lyrics.cues.length||lyrics.cues.length>512)return [...errors,'歌词 cues 需为1–512项的数组。'];
 if(mode==='instrumental')errors.push('纯音乐不应附带演唱歌词。');
 if(!meter||!Array.isArray(score.bars))return errors;
 const size=meter.labels.length,total=score.bars.length*size;let previous=0;
 for(const [i,cue]of lyrics.cues.entries()){
  const at=`第 ${i+1} 句歌词：`;
  if(!cue||typeof cue!=='object'||Array.isArray(cue)){errors.push(at+'内容无效。');continue;}
  if(!Number.isInteger(cue.bar)||cue.bar<0||cue.bar>=score.bars.length||!Number.isInteger(cue.step??0)||(cue.step??0)<0||(cue.step??0)>=size||!Number.isInteger(cue.endBar??cue.bar)||(cue.endBar??cue.bar)<0||(cue.endBar??cue.bar)>=score.bars.length||!Number.isInteger(cue.endStep??size)||(cue.endStep??size)<0||(cue.endStep??size)>size){errors.push(at+'起止小节或拍点无效。');continue;}
  const start=lyricStart(cue,size),end=lyricEnd(cue,size);
  if(start<previous||end<=start||end>total)errors.push(at+'请按时间排序，不重叠，结束须晚于开始且在全曲内。');previous=end;
  if(typeof cue.text!=='string'||!cue.text.trim()||cue.text.length>300)errors.push(at+'文字需为1–300字。');
  if(cue.translation!==undefined&&(typeof cue.translation!=='string'||cue.translation.length>300))errors.push(at+'译文最多300字。');
 }
 return errors;
}

export function lyricAt(score,position){
 const cues=score?.lyrics?.cues??[],size=score?.meter==='4/4'?8:6;
 const index=cues.findIndex(c=>lyricStart(c,size)<=position&&position<lyricEnd(c,size));
 if(index<0)return null;const cue=cues[index],start=lyricStart(cue,size),end=lyricEnd(cue,size);
 return {cue,index,progress:Math.max(0,Math.min(1,(position-start)/(end-start))),next:cues[index+1]??null};
}
export function lyricsForBar(score,bar){const size=score.meter==='4/4'?8:6;return (score.lyrics?.cues??[]).filter(c=>lyricStart(c,size)<(bar+1)*size&&lyricEnd(c,size)>bar*size);}
