import {spellTokens,spellingMatches,hasOriginalExample} from './study-data.js?v=20261201-practice2';

// Old imports sometimes stored sentence pairs only in the example fields.
export function practiceWords(words, scope) {
 const active=words.filter(word=>!word.suspended&&word.meaning);
 if(scope==='words')return active.filter(word=>word.kind!=='sentence');
 const sentences=active.filter(word=>word.kind==='sentence');
 const seen=new Set(sentences.map(word=>spellTokens(word.word).join(' ')));
 for(const word of active){
  const english=word.example?.trim(),chinese=word.translation?.trim();
  if(!hasOriginalExample(word)||!chinese||english.length>600||spellTokens(english).length<3||!/[。！？.!?]$/.test(english))continue;
  const key=spellTokens(english).join(' ');
  if(seen.has(key))continue;
  seen.add(key);
  sentences.push({id:'original:'+word.id,word:english,meaning:chinese,source:chinese,sourceIndex:word.sourceIndex,kind:'sentence',alternatives:[],fromOriginal:true});
 }
 return sentences.sort((a,b)=>(a.sourceIndex||Number.MAX_SAFE_INTEGER)-(b.sourceIndex||Number.MAX_SAFE_INTEGER));
}

export function newPractice(queue) {
 return {queue:queue.map(word=>({word,input:'',hints:0,result:null,retry:false})),index:0,total:queue.length};
}

export function recordPractice(state, item, result) {
 if(item.result)return;
 item.result=result;
 if(!result.passed||item.hints){
  const position=state.queue.indexOf(item);
  // Revisit after two other items; a short queue naturally retries sooner.
  const retry={word:item.word,input:'',hints:0,result:null,retry:true};
  state.queue.splice(Math.min(position+3,state.queue.length),0,retry);
 }
}

export function practiceSummary(state) {
 const latest=new Map();
 for(const item of state.queue){
  if(!latest.has(item.word.id)||item.result)latest.set(item.word.id,item);
 }
 const mastered=[...latest.values()].filter(item=>item.result?.passed&&!item.hints);
 const remaining=[...latest.values()].filter(item=>!item.result?.passed||item.hints).map(item=>item.word);
 return {mastered:mastered.length,remaining};
}

export function localGrade(word,input) {
 const accepted=[word.word,...(word.alternatives||[])];
 const clean=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ');
 const passed=word.kind==='sentence'?accepted.some(answer=>clean(input)===clean(answer)):spellingMatches(input,accepted);
 return {passed,summary:passed?'与参考表达一致。':'拼写或用词与参考表达不同。',corrected:word.word,errors:passed?[]:[{original:input,correction:word.word,reason:'对照参考表达检查拼写、词序和遗漏的词。',knowledge:''}],ai:false};
}
