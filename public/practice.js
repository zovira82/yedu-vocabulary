import {spellTokens,hasOriginalExample,uniqueVocabulary,translationUnits} from './study-data.js?v=20261209-recall';

// Old imports sometimes stored sentence pairs only in the example fields.
export function practiceWords(words, scope, compact = true) {
 const active=words.filter(word=>!word.deleted&&!word.suspended&&word.meaning);
 if(scope==='words')return uniqueVocabulary(compact?translationUnits(active):active.filter(word=>word.kind!=='sentence'),true);
 const sentences=active.filter(word=>word.kind==='sentence');
 const seen=new Set(sentences.map(word=>spellTokens(word.word).join(' ')));
 for(const word of active){
  const english=word.example?.trim(),chinese=word.translation?.trim();
  if(word.exampleSource==='generated'||!hasOriginalExample(word)||!chinese||english.length>600||spellTokens(english).length<3||!/[。！？.!?]$/.test(english))continue;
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

const contentKey=word=>JSON.stringify([word.word,word.meaning,word.source||'',word.alternatives||[]]);

// Only learning content is saved; interrupted requests are never resumed automatically.
export function snapshotPractice(state) {
 return {version:1,index:state.index,queue:state.queue.map(item=>({id:item.word.id,content:contentKey(item.word),input:item.input,hints:item.hints,result:item.result,retry:item.retry,noteId:item.noteId}))};
}

export function restorePractice(saved,words) {
 if(!saved||saved.version!==1||!Array.isArray(saved.queue)||!Number.isInteger(saved.index)||saved.index<0||saved.index>saved.queue.length)return newPractice(words);
 const available=new Map(words.map(word=>[word.id,word])),seen=new Set(),changedIds=new Set(),queue=[];
 const correctedRetries=new Set();
 let index=0;
 for(const [position,item] of saved.queue.entries()){
  if(!item||typeof item.input!=='string'||item.input.length>2000)continue;
  const word=available.get(item.id);if(!word)continue;
  const unchanged=item.content===contentKey(word);
  if(!unchanged)changedIds.add(word.id);
  if(!unchanged&&seen.has(word.id))continue;
  const result=item.result;
  const validResult=result&&typeof result.passed==='boolean'&&typeof result.summary==='string'&&typeof result.corrected==='string'&&Array.isArray(result.errors)&&result.errors.every(error=>error&&['original','correction','reason'].every(key=>typeof error[key]==='string'));
  const hints=unchanged&&Number.isInteger(item.hints)?Math.max(0,item.hints):0;
  if(item.retry&&correctedRetries.delete(word.id)&&!result&&!hints&&!item.input.trim())continue;
  let grade=unchanged&&validResult?result:null;
  if(grade?.ai)grade=cleanPracticeGrade(word,item.input,grade);
  const overturned=grade?.passed&&!result.passed;
  if(overturned&&!hints)correctedRetries.add(word.id);
  queue.push({word,input:item.input,hints,result:grade,retry:unchanged&&!!item.retry,noteId:unchanged&&!overturned&&typeof item.noteId==='string'?item.noteId:null});
  seen.add(word.id);
  if(position<saved.index)index++;
 }
 for(const word of words)if(!seen.has(word.id))queue.push({word,input:'',hints:0,result:null,retry:false});
 // A changed answer invalidates its old grade, and must remain reachable on resume.
 const changed=queue.findIndex(item=>!item.result&&changedIds.has(item.word.id));
 if(changed>=0)index=Math.min(index,changed);
 return {queue,index:Math.min(index,queue.length),total:words.length};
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
 const clean=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
 const passed=!!input.trim()&&clean(input)===clean(word.word);
 return {passed,summary:passed?'与参考表达一致。':'拼写或用词与参考表达不同。',corrected:word.word,errors:passed?[]:[{original:input,correction:word.word,reason:'对照参考表达检查拼写、词序和遗漏的词。',knowledge:''}],ai:false};
}

export function cleanPracticeGrade(word,input,result) {
 const caseComment=/大小写|大写|小写|capitaliz|capitalis|capital letters?|lower[ -]?case|upper[ -]?case|letter case/i;
 const feedback=text=>text.split(/(?<=[。！？；;!?])|(?<=\.)\s+|\n+/).filter(sentence=>!caseComment.test(sentence)).join(' ').trim();
 const normalize=text=>text.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
 const parts=text=>normalize(text).split(/\s*[:;,、/]\s*/);
 const answer=normalize(input);
 const unchangedAnswer=answer===normalize(result.corrected);
 const errors=result.errors.filter(({original,correction})=>{
  if(normalize(original)===normalize(correction))return false;
  // A purportedly missing article may already be present in the submitted answer.
  if(unchangedAnswer&&normalize(correction)===answer&&!answer.includes(normalize(original)))return false;
  if(word.kind==='sentence')return true;
  const before=parts(original),after=parts(correction);
  return before.length<2||before.length!==after.length||before.some((part,i)=>!part||part!==after[i]);
 }).map(error=>({...error,reason:feedback(error.reason),knowledge:feedback(error.knowledge||'')}));
 const passed=result.passed||(result.errors.length>0&&!errors.length);
 const summary=(passed===result.passed?feedback(result.summary):'')||(passed?'表达正确。':'请对照标出的修改。');
 const expressions=(Array.isArray(result.expressions)?result.expressions:[]).filter(x=>typeof x?.usage==='string'&&typeof x.english==='string').map(x=>({...x,usage:feedback(x.usage)}));
 return {...result,passed,summary,corrected:passed?input:result.corrected,errors,expressions};
}
