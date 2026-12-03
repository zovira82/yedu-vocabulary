export const examplePolicy='材料有对应英文原句时，逐字保留完整原句和已有译文，缺译文可翻译。没有原句的词或短语可补一个简短、自然、符合本义的例句，exampleSource 填 generated；有原句填 material。材料原有标明 AI 补例的句子仍算 generated。搭配归入 collocations，不当作完整原句。';

// Prefer an explicitly paired example even if the model returns a replacement.
export function preserveInputExamples(words, inputRows){
 const byWord=new Map();
 for(const row of inputRows.filter(row=>row.example&&row.exampleSource!=='generated'&&row.exampleStatus!=='unverified')){
  const key=row.word.toLowerCase();if(!byWord.has(key))byWord.set(key,[]);byWord.get(key).push(row);
 }
 return words.map(word=>{
  const candidates=byWord.get(String(word.word||'').toLowerCase())||[];
  const source=candidates.length===1?candidates[0]:candidates.find(row=>row.source&&row.source===word.source);
  if(!source)return word;
  return {...word,example:source.example,exampleSource:source.exampleSource||'material',translation:source.translation||(word.example===source.example?word.translation:'')};
 });
}

export function sourcedWord(row,input){
 const compact=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
 const sample=compact(row.example);
 const generated=row.exampleSource==='generated'||sample&&!compact(input).includes(sample);
 return {...row,ai:true,exampleSource:sample?(generated?'generated':row.exampleSource==='material-translation'?'material-translation':'material'):''};
}

export async function readVocabularyResponse(response,text){
 const invalid=()=>Object.assign(Error('DeepSeek 的回复不是有效词表。'),{code:'BAD_RESPONSE'});
 let envelope;
 try{envelope=await response.json();}catch{throw invalid();}
 const choice=envelope?.choices?.[0];
 if(choice?.finish_reason==='length')throw Object.assign(Error('词表输出不完整。'),{code:'OUTPUT_LIMIT'});
 let parsed;
 try{parsed=JSON.parse(choice.message.content.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));}catch{throw invalid();}
 const words=Array.isArray(parsed)?parsed:parsed?.words;
 if(!Array.isArray(words)||!words.length||words.length>500||words.some(w=>typeof w?.word!=='string'||typeof w.meaning!=='string'))throw invalid();
 return {words:words.map(row=>sourcedWord(row,text))};
}

// Keep a numbered headword with its definition, phrases and examples.
export async function collectVocabulary(text,request,onBatch=()=>{}){
 let rows;
 try{const json=JSON.parse(text);rows=Array.isArray(json)?json:json?.words;}catch{}
 const structured=Array.isArray(rows);
 const numbered=text.trim().split(/\n(?=\s*\d+[.、)．]\s*[A-Za-z])/);
 const units=structured?rows:numbered.length>1?numbered:text.split(/\n\s*\n/);
 const serialize=items=>structured?JSON.stringify(items):items.join('\n');
 const queue=[];let batch=[],size=0;
 for(const unit of units){
  const length=structured?JSON.stringify(unit).length:unit.length;
  if(batch.length&&(batch.length>=12||size+length>4500)){queue.push(batch);batch=[];size=0;}
  batch.push(unit);size+=length+1;
 }
 if(batch.length)queue.push(batch);
 let done=0,total=queue.length;
 async function run(items){
  const part=serialize(items);
  onBatch(Math.min(done+1,total),total);
  try{
   if(part.length>29000)throw Object.assign(Error('输入过长'),{code:'OUTPUT_LIMIT'});
   let result;
   try{result=await request(part);}catch(error){
    if(error.code!=='BAD_RESPONSE')throw error;
    result=await request(part);
   }
   done++;
   return result.words;
  }catch(error){
   if(error.code!=='OUTPUT_LIMIT')throw error;
   if(items.length>1){const mid=Math.ceil(items.length/2);total++;return [...await run(items.slice(0,mid)),...await run(items.slice(mid))];}
   if(!structured&&part.length>160){
    const mid=Math.floor(part.length/2),region=part.slice(Math.floor(mid/2),mid+1);
    const boundaries=[...region.matchAll(/\n|[。！？.!?；;]\s*|\s+/g)];
    const boundary=boundaries.filter(x=>x[0].includes('\n')).at(-1)||boundaries.at(-1);
    const cut=boundary?Math.floor(mid/2)+boundary.index+boundary[0].length:mid;
    total++;return [...await run([part.slice(0,cut)]),...await run([part.slice(cut)])];
   }
   throw Error('单条内容仍超出模型输出上限，请缩短这条内容再解析。');
  }
 }
 const words=[];
 for(let index=0;index<queue.length;index+=2){
  const pair=await Promise.allSettled(queue.slice(index,index+2).map(run));
  for(const result of pair){if(result.status==='rejected')throw result.reason;words.push(...result.value);}
 }
 return words;
}
