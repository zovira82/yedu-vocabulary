import {WORD_DETAILS,importJsonText,readImportJson} from './study-data.js?v=20261210-pos-flip';

export function meaningLines(value){
 if(Array.isArray(value))return value.flatMap(meaningLines);
 if(typeof value!=='string')return [];
 return value.replace(/\\r\\n|\\n|\\r/g,'\n').split(/(?:[；;]\s*|\n+|\s+(?=(?:n|v|vi|vt|adj|adv|prep|conj|pron)\.))/i).map(s=>s.trim()).filter(Boolean);
}
const chineseParts={名词:'n.',动词:'v.',及物动词:'vt.',不及物动词:'vi.',形容词:'adj.',副词:'adv.',介词:'prep.',连词:'conj.',代词:'pron.',数词:'num.',冠词:'art.',限定词:'det.',感叹词:'interj.'};
const partPrefix=/^\s*[（(【\[]?\s*(?:(n|vt|vi|v|adj|adv|prep|conj|pron|det|num|art|aux|interj)(?:[.．:：、]|(?=[\s）)】\]]|$))|(不及物动词|及物动词|形容词|限定词|感叹词|名词|动词|副词|介词|连词|代词|数词|冠词)(?=[\s:：）)】\]]|$))\s*[）)】\]]?\s*[:：]?\s*/i;
export function primaryPart(word){
 if(word.kind==='sentence')return '';
 const prefix=String(word.meaning||'').match(partPrefix);
 if(prefix)return prefix[1]?prefix[1].toLowerCase()+'.':chineseParts[prefix[2]];
 const raw=String(word.partOfSpeech||'').toLowerCase().trim().replace(/[.．]$/,'');
 if(chineseParts[raw])return chineseParts[raw];
 if(/^(n|v|vt|vi|adj|adv|prep|conj|pron|num|det|aux|art|interj)$/.test(raw))return raw+'.';
 if(/^(名词|动词|形容词|副词|介词)短语$/.test(raw))return raw;
 const glosses=new Set(String(word.meaning||'').split(/[，、；;,\n]/).map(s=>s.trim()).filter(Boolean));
 const matches=new Set();
 for(const line of meaningLines(word.otherMeanings)){
  const m=line.match(partPrefix);
  if(m&&line.slice(m[0].length).split(/[，、,]/).some(s=>glosses.has(s.trim())))matches.add(m[1]?m[1].toLowerCase()+'.':chineseParts[m[2]]);
 }
 if(matches.size===1)return [...matches][0];
 if(word.word?.toLowerCase()==='build'&&(glosses.has('建造')||glosses.has('修建')))return 'v.';
 return '';
}

export function definitionGroups(word){
 if(word.kind==='sentence')return [{part:'',senses:[word.meaning]}];
 const groups=new Map();
 let part=primaryPart(word);
 for(const field of [word.meaning,word.otherMeanings]){
  for(const raw of meaningLines(field)){
   const line=raw.replace(/^a[.．](?=\s|[\u3400-\u9fff])/i,'adj.').replace(/\*\*|^\s*(?:[-•]|\d+[、.)]|[①②③④⑤⑥⑦⑧⑨])\s*/g,'').trim();
   const match=line.match(partPrefix);
   if(match)part=match[1]?match[1].toLowerCase()+'.':chineseParts[match[2]];
   const sense=line.slice(match?.[0].length||0).trim();
   if(!sense)continue;
   if(!groups.has(part))groups.set(part,new Set());
   groups.get(part).add(sense);
  }
 }
 return Array.from(groups,([part,senses])=>({part,senses:[...senses]}));
}

export function additionalMeanings(primary,...values){
 const seen=new Set(meaningLines(primary));const extra=[];
 for(const sense of values.flatMap(meaningLines)){
  if(!seen.has(sense)){seen.add(sense);extra.push(sense);}
 }
 return extra.join('；');
}

export function normalizeWords(rows){
 if(!Array.isArray(rows)||rows.length>5000)throw Error('每次最多导入 5000 个单词。');
 const seen=new Map();const words=[];
 for(const r of rows){
  if(!r||typeof r!=='object')continue;
  const word=String(r.word??r.单词??'').trim();
  const kind=r.kind==='sentence'||/[.!?]$/.test(word)&&word.split(/\s+/).length>=6?'sentence':r.kind==='phrase'||word.includes(' ')?'phrase':'word';
  const valid=kind==='sentence'?/^[a-zA-Z0-9][a-zA-Z0-9 ’'“”"\-–—().,;:!?%\n]{0,599}$/.test(word):/^(?=.*[a-zA-Z])[a-zA-Z0-9][a-zA-Z0-9 ’'\-–—().,%]{0,149}$/.test(word);
  if(!valid){if(r.kind==='sentence')throw Error('整句答案应为 600 字符以内的英文句子，请检查格式。');continue;}
  const source=String(r.source??'').trim().slice(0,3000);
  const sourceIndex=Number.isInteger(r.sourceIndex)&&r.sourceIndex>0?r.sourceIndex:0;
  const key=[word.toLowerCase(),sourceIndex,source].join('|');
  const supplied=[r.meaning,r.释义,r.meanings,r.definition,r.中文释义,r.otherMeanings,kind==='sentence'?r.translation:null].find(value=>meaningLines(value).length)||'';
  const meaning=Array.isArray(supplied)?meaningLines(supplied)[0]||'':String(supplied).trim();
  const extra=additionalMeanings(meaning,r.otherMeanings,r.其他释义,r.meanings,Array.isArray(supplied)?supplied:[]);
  const prior=seen.get(key);
  if(prior){
   if(!prior.meaning)prior.meaning=meaning;
   prior.otherMeanings=additionalMeanings(prior.meaning,prior.otherMeanings,meaning,extra);
   continue;
  }
  const field=(k,alias='')=>String(r[k]??r[alias]??'').trim().slice(0,3000);
  const details=Object.fromEntries(Object.entries(WORD_DETAILS).map(([key,label])=>[key,field(key,key==='notes'?'助记':label)]));
  const alternatives=Array.isArray(r.alternatives)?r.alternatives.filter(v=>typeof v==='string'&&/^[a-zA-Z][a-zA-Z0-9 ’'“”"\-–—().,;:!?%\n]{0,599}$/.test(v.trim())).slice(0,10):[];
  words.push({word,kind,source,sourceIndex,partOfSpeech:String(r.partOfSpeech||r.pos||r.词性||'').trim().slice(0,24),meaning:meaning.slice(0,3000),phonetic:field('phonetic','音标'),example:field('example','例句'),translation:field('translation','例句翻译'),...details,otherMeanings:extra,alternatives,ai:!!r.ai,exampleStatus:r.exampleStatus==='unverified'?'unverified':'',exampleSource:['material-translation','material','generated'].includes(r.exampleSource)?r.exampleSource:''});
  seen.set(key,words.at(-1));
 }
 if(!words.length)throw Error('没有识别到单词。请使用「单词 | 释义 | 例句」格式，或使用 DeepSeek 整理。');
 return words;
}
export function parseNumberedList(text,strict=false){
 // Printed vocabulary lists often put the pronunciation and definition on different lines.
 const fields={词组:'collocations',搭配:'collocations',常用搭配:'collocations',例句翻译:'translation',例句:'example',原句:'example',译文:'translation',释义:'meaning',助记:'mnemonic',近义词:'synonyms',反义词:'antonyms',词形:'forms',辨析:'distinctions',词根词缀:'roots'};
 const clean=text.replace(/\r/g,'').split('\n').map(line=>line.trim()).filter(line=>
  !/^(?:【\s*第\s*\d+\s*页\s*】|[-—–]\s*\d+\s*[-—–]|第[零一二三四五六七八九十百\d]+天\s*(?:[（(][^()（）]*[）)])?)$/.test(line)&&
  !/^(?:大学英语|英语)?[四六]级.{0,18}\d+\s*(?:个)?词(?:汇)?$/.test(line)
 ).join('\n').trim();
 const blocks=clean.split(/\n(?=\s*\d+[.、)．]\s*[A-Za-z])/);
 if(/^\s*\d+[.、)．]\s*[A-Za-z]/.test(clean)&&blocks.every(block=>!block.includes('|'))){
  const printed=blocks.map(block=>{
   const lines=block.trim().replace(/^\d+[.、)．]\s*/,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
   const head=lines.shift().match(/^([A-Za-z][A-Za-z '-]*?)(?:\s*\[([^\]]+)\]|\s+\/([^/]+)\/|(?=\s+(?:adj|adv|n|v|vt|vi)\.)|$)\s*(.*)$/i);
   if(!head)return null;
   const row={word:head[1].trim(),phonetic:head[2]||head[3]||'',meaning:''};
   let field='meaning';
   for(const line of [head[4],...lines].filter(Boolean)){
    const label=line.match(/^([\p{L} ]{1,16})\s*[:：]\s*(.*)/u);
    // Let the model read unfamiliar labels from the raw entry instead of guessing their column.
    if(label&&!Object.hasOwn(fields,label[1].trim()))return null;
    if(label)field=fields[label[1].trim()];
    const newSense=/^(?:adj|adv|n|v|vt|vi|prep|conj|pron)\./i.test(line);
    if(newSense)field='meaning';
    row[field]=[row[field],label?label[2]:line].filter(Boolean).join(field==='meaning'&&(label||newSense)?'；':' ');
   }
   return row;
  });
  if(printed.every(r=>r&&r.meaning&&/^[a-z][a-z '-]{0,99}$/i.test(r.word)))return normalizeWords(printed);
  if(strict)throw Error('有编号词条的格式无法识别，可用 DeepSeek 解析这份材料。');
 }
 return null;
}
export function parseText(text){
 const clean=importJsonText(text);
 if(/^\{|^\[\s*(?:\{|\])/.test(clean)){
  let data;
  try{data=readImportJson(clean);}catch{throw Error('词表 JSON 不完整或标点有误。请复制到最后的闭合括号，或点 DeepSeek 解析现有内容。');}
  const rows=Array.isArray(data)?data:data.words;
  if(!Array.isArray(rows))throw Error('词表 JSON 需要包含 words 数组。');
  return normalizeWords(rows);
 }
 const printed=parseNumberedList(clean,true);
 if(printed)return printed;
 const rows=[];
 let columns=null;
 for(let line of clean.split('\n')){
  line=line.trim().replace(/^\s*(?:[-*•]|\d+[.)、])\s*/,'').replace(/\*\*/g,'');
  if(!line||/^\|?\s*[-:]+\s*\|/.test(line))continue;
  let cells=(line.includes('|')?line.replace(/^\||\|$/g,'').split('|'):line.split('\t')).map(c=>c.trim());
  const head=cells.findIndex(cell=>/^(单词|短语|表达|词条|英文|英文短语|英文表达|word|phrase)$/i.test(cell.trim()));
  if(head>=0&&cells.some(cell=>/中文|释义|词义|含义|meaning/i.test(cell))){
   columns=cells.map((cell,index)=>index===head?'word':/例句翻译|译文/.test(cell)?'translation':/例句|原句|example/i.test(cell)?'example':/中文|释义|词义|含义|meaning/i.test(cell)?'meaning':/音标|phonetic/i.test(cell)?'phonetic':/备注|笔记|notes/i.test(cell)?'notes':Object.keys(WORD_DETAILS).find(key=>WORD_DETAILS[key]===cell||key===cell));
   continue;
  }
  if(columns&&cells.length>1){
   if(cells.length>columns.length)throw Error('表格列数与表头不同，请检查这一行或使用 DeepSeek 整理。');
   const row={};const meanings=[];
   columns.forEach((field,i)=>{if(field==='meaning')meanings.push(cells[i]);else if(field)row[field]=cells[i];});
   rows.push({...row,meaning:meanings.filter(Boolean)});continue;
  }
  if(cells.length<2){
   const match=line.match(/^([a-zA-Z][a-zA-Z '\-]*?)\s*(?:[:：]|\s[-—–]\s|\s{2,})\s*(.+)$/);
   if(match)cells=match.slice(1);
   else{
    const pair=line.match(/^([\u3400-\u9fff].*?)\s*[:：]\s*([A-Za-z].+)$/);
    if(!pair)continue;
    cells=[pair[2],pair[1]];
   }
  }
  if(/[\u3400-\u9fff]/.test(cells[0])&&/^[A-Za-z]/.test(cells[1]||''))[cells[0],cells[1]]=[cells[1],cells[0]];
  rows.push({word:cells[0],meaning:cells[1],example:cells[2]??'',translation:cells[3]??'',notes:cells[4]??''});
 }
 return normalizeWords(rows);
}
export function schedule(card,grade,now=Date.now()){
 const interval=grade==='again'?10/1440:grade==='hard'||!card.reviews||card.hadFailure?1:Math.max(2,Math.round((Number(card.interval)||1)*2.5));
 return {...card,reviews:(card.reviews||0)+1,interval,due:now+interval*86400000,lastGrade:grade};
}
export function recognize(card,grade,hinted=false,review=false){
 const recalled=grade==='good'&&!hinted;
 const familiar=review&&recalled&&!card.hadFailure;
 const success=grade==='easy'||familiar?2:recalled?(card.sessionSuccess||0)+1:0;
 return {...card,sessionSuccess:Math.min(success,2),encounters:(card.encounters||0)+1,hadFailure:!!card.hadFailure||grade!=='good'||hinted,pending:success<2};
}
