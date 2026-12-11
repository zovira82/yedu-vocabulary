import {knowledgePrompt,examTranslationRules,examPracticeRules} from './knowledge.js?v=20261211-memory';
export const TOPICS = {
  listening: '听力',
  reading: '阅读',
  translation: '翻译',
  writing: '写作',
  other: '其他词汇',
};

export const PARTS = {
  listening: ['整套听力', '长对话', '听力篇章', '讲话 / 讲座'],
  reading: ['整套阅读', '选词填空', '长篇匹配', '仔细阅读'],
  translation: ['段落翻译'],
  writing: ['作文'],
  other: ['自由词本'],
};

export const WORD_DETAILS = {
  otherMeanings: '其他释义',
  roots: '词根词缀',
  mnemonic: '谐音与联想',
  forms: '词性与词形',
  collocations: '常用搭配',
  simpleSynonyms: '常用近义表达',
  synonyms: '近义词',
  antonyms: '反义词',
  distinctions: '易混词辨析',
  notes: '其他笔记',
};

export function examTitle({year, month, paper, topic, part, title}) {
  if(topic==='other')return title || '其他词汇';
  const section = !part?.startsWith('整套') && part !== '段落翻译' && part !== '作文' ? part : '';
  return [`${year}年${Number(month)}月`, `第${paper}套`, TOPICS[topic], section].filter(Boolean).join(' · ');
}

export function topicOf(deck) {
  if(Object.hasOwn(TOPICS, deck.exam?.topic))return deck.exam.topic;
  return Object.entries(TOPICS).find(([key,label])=>key!=='other'&&String(deck.title||'').includes(label))?.[0]||'other';
}

export function doubaoPrompt(exam, mode = 'words') {
  if(mode==='notes'&&exam.topic==='translation'&&exam.year&&exam.month&&exam.paper)return '本次真题按用户选择归档到「'+examTitle(exam)+'」。\n'+knowledgePrompt('translation','note',exam.origin||'provided');
  if(mode==='notes'||mode==='analysis')return knowledgePrompt(exam.topic,mode==='analysis'?'analysis':'note',exam.origin||'provided');
  if(exam.practiceList)return '整理我提供的中英对照翻译词汇与短语，用于看中文默写英文。partOfSpeech 标注当前中文义项对应的词性或短语类型。不关联或编造考试年份，按原清单逐项保留英文表达的完整边界和顺序。一个短语就是一张卡，不拆成单词，不缩短、不拼接，不另加近义词条。相邻中文与英文准确配对。遇到生僻、正式或较难记的表达，在 simpleSynonyms 给 1–2 个学习者更熟悉、与本义对应且词性合适的英文词或短语，并用一句短中文说明语气、搭配或适用场景。没有自然的简单同义词时，可用基础词组成的短语来解释，如 patriotism → love of one’s country；若短语只能解释意思，注明句中需要调整的结构。普通词或无合适表达时留空。仅作记忆提示，不另建卡，不自动加入 alternatives。同一行列出多个中英文表达时逐项配对。若中文是“公里/平方公里/米”等并列标题，给每个英文填自己的准确中文；真正同义的表达才可共用同一个释义。只有明确给出的整句才单列为 sentence。单词或短语的 meaning 写对应中文，其他词性义项放 otherMeanings，原例放 example。直接返回 JSON {"words":[{"word":"take into account","meaning":"把……考虑在内","kind":"phrase"}]}，示例不属于材料。';
  const translation = exam.topic === 'translation';
  const context = exam.topic==='other'
    ? '请整理我从文章、课程或其他地方收集的词汇，供我导入自己的词本。严格依据我给的材料，不关联或编造考试年份和真题来源。保留我标注的所有词和短语及完整边界，一条自选表达对应一张可默写的卡，不拆词或缩短。'
    : `请整理我提供的六级${TOPICS[exam.topic]}材料，归档到「${examTitle(exam)}」。以我提供的题目、译文和课堂内容为依据，不根据年份编造真题。`;
  const wordRules = translation
    ? `用途是看中文默写，最终能写出整篇翻译的每个部分，不是只挑十个左右的重点词。逐句覆盖全部原文，不限制总条数，不按“重要程度”删掉需要写出的表达。
若输入已是词汇或短语清单，每条保留原边界，直接做成一道默写题，不拆分、不缩写、不另造整句。以下逐句要求仅适用于连续段落。按原文顺序逐句编号，每句按独立考点生成互不重叠的小词块（kind="phrase"），最后生成该句完整译文（kind="sentence"）。单词已包含在表达块里就不单独出题；短语已包含在更完整的表达里就不再重复拆分。只有不属于任何表达块、确实值得单独记忆的词才用 kind="word"。所有条目放进同一个 words 数组。
每条填 source 为所属句的完整中文原文，sourceIndex 为从 1 开始的原句编号。相同表达跨句出现时只出一道题，在 notes 记录其他原句来源。
表达块合起来须覆盖主干动作、对象、修饰、时间地点、数量、因果转折等每个实义片段，不遗漏分句；不要同时给 care、elderly care、elderly care model 三层重叠答案。优先完整、常用、可复用的搭配。仅 a、the、is、of 等基础功能词无需单独出题，完整短语和句子必须保留它们。
word 放一个英文答案。每张短语卡只考一个搭配或术语；kind="sentence" 允许完整句子及标点，最长 600 字符。不用省略号代替原文，不用 sb./sth. 占位符，不把多个答案用斜杠连接。
meaning 只写与当前语境对应的一条中文含义，必要时加中文语境，不能含英文答案，不能把多个无关义项堆成默写题。
alternatives 只收录在该中文题面下可以直接替代的完整英文答案。仅意思相近、词性不同或介词搭配不同的表达放在 synonyms 或 distinctions，不能当成正确答案。
kind="sentence" 的 meaning 是整句中文原文；其他 meaning 是该表达块的中文。整句允许多种译法，列出适用于本题的 alternatives。
材料只有中文时先拟定忠实自然的建议译文，再拆词与短语，不声称是官方译文。输出前逐句检查，每个实义片段都有对应词组，每句都有整句条目。不要只给十项左右；篇幅不足时让我按段分批，不可悄悄遗漏后文。`
    : `提取材料中的重点单词和固定搭配。检查原文、题干、全部选项和答案解析，题干或选项中的关键词、同义替换和干扰项表达不能漏掉；source 标明原文段落或题号及选项字母，未知留空。word 只放一个英文单词或短语，meaning 优先写本篇含义。${exam.topic === 'listening' ? '优先保留听力中的同义替换、口语表达和信号词。' : ''}保留词表中全部义项和词性，首义或本篇义填 meaning，其余义项填 otherMeanings，用中文分号分隔。单词字段只保存词汇内容，不把笔记或完整长句当作单词。`;
  const template = {words:[{word:'take into account',meaning:'把……考虑在内',phonetic:'',example:'',translation:'',roots:'',mnemonic:'联想助记：把一个因素放进心里的账本，做决定时算上它。',forms:'',collocations:'take the cost into account：把成本考虑在内',synonyms:'consider：考虑，后面直接接宾语',antonyms:'ignore：忽视',distinctions:'account for：解释原因或占比，不能替换本短语。',alternatives:['take account of']}]};
  if (translation) {
    Object.assign(template.words[0], {kind:'phrase',source:'我们必须把成本考虑在内。',sourceIndex:1});
    template.notes=[{title:'考虑成本',topic:'translation',chapter:'真题',origin:'provided',markdown:'题目原句：“我们必须把==黄|成本==考虑在内。”\n按英文语序：“我们必须把==黄|成本==考虑进去。”\n英文：“We must take ==黄|the cost== into account.”'}];
    template.words.push({word:'We must take the cost into account.',meaning:'我们必须把成本考虑在内。',kind:'sentence',source:'我们必须把成本考虑在内。',sourceIndex:1,alternatives:['We must take account of the cost.']});
  }
  return `${context}
${wordRules}
${translation?examTranslationRules+examPracticeRules:''}
${exam.topic==='reading'?`阅读还须输出 analyses 数组和 notes 数组，与 words 并列，分别用于长难句入口和笔记入口。${knowledgePrompt('reading','analysis','derived').split('只输出合法 JSON')[0]}
analyses 每条包含 title（句法考点）、topic（reading）、origin（derived）、source、tags、markdown。notes 同样结构，同题型同章节的相关考点合写一节，必须区分原笔记 provided 与你归纳的 derived；没有学生作答时不得编造错因。不要把这些内容混进单词字段。`:''}
输出要求：只输出一个合法 JSON 对象，顶层包含 ${translation?'words 和 notes 两个数组':exam.topic==='reading'?'words、notes 和 analyses 数组':'words 数组'}，不要 Markdown 代码围栏和额外说明。下面是字段格式示例，不要把示例自动混入我的资料：
${JSON.stringify(template, null, 2)}
example 必须逐字保留这个词在所给材料中出现的完整英文原句，translation 为该原句的中文翻译。原句不要改写或截断。无原句时可给一个简短例句及译文，exampleSource 填 generated，材料原句填 material。翻译材料只有中文时，建议译文可以用于整句默写，但不能冒充已有英文原句。整句条目的 example、translation 留空，notes 可写一句结构提示。
助记按内容选择可靠的词根词缀（roots）或谐音、场景联想（mnemonic），联想必须注明「助记」，不能编造词源。短语可从搭配结构讲记忆方法。
遇到生僻、正式或较难记的表达，在 simpleSynonyms 给 1–2 个学习者更熟悉、与本义对应且词性合适的英文词或短语，并用一句短中文说明语气、搭配或适用场景。没有自然的简单同义词时，可用基础词组成的短语来解释，如 patriotism → love of one’s country；若短语只能解释意思，注明句中需要调整的结构。普通词或无合适表达时留空。仅作记忆提示，不另建卡，不自动加入 alternatives。forms 给与当前词义有关的常用同根词，每项写成“英文 · 词性 中文义”；collocations 给 1–3 个实用搭配；synonyms、antonyms、distinctions 给值得区分的词及简短差别。有价值才写，不为凑全字段编造。说明字段用简短字符串，分点用 JSON 的 \\n。只省略缺失的可选字段。每个单词或词块在 partOfSpeech 标明该中文义项的词性（n.、v.、adj. 等）或短语类型（如动词短语），整句省略。同一行列出多个中英文表达时逐项配对。若中文是“公里/平方公里/米”等并列标题，给每个英文填自己的准确中文；真正同义的表达才可共用同一个释义。每一项必须有非空 word 和中文 meaning；整句中文译文也写入 meaning。输出前逐项核对，完成所有数组和对象的闭合。alternatives 用数组，sourceIndex 用整数。不遗漏我明确标出的词句；翻译词块去掉嵌套重复，整句另行练习。优先保证覆盖完整，再补充助记，不能因为助记太长而只输出前几项。

下面是我的材料（中文原文、已有译文或词句总结）：
`;
}

// The reference line in the notebook is also the answer used by dictation.
export function alignPaperPractice(words,documents){
 const paper=documents.filter(doc=>doc.chapter==='真题'&&doc.exam.topic==='translation');
 if(!words.length||paper.length!==1)return words;
 const clean=line=>line.replace(/^.*?[：:]\s*/,'').trim().replace(/^“([\s\S]*)”$/,'$1').replace(/==[黄绿蓝粉]\|([^=\n]+)==/g,'$1').replace(/\*\*/g,'');
 const lines=paper[0].note.split('\n').map(line=>line.trim());
 const originals=lines.filter(line=>/^题目原句[：:]/.test(line)).map(clean);
 if(!originals.length)return words;
 const english=lines.filter(line=>/^英文[：:]/.test(line)).map(clean);
 if(english.length!==originals.length||english.some(x=>!x||x.length>600))throw Error('真题笔记的原句和英文译文未逐句对应，请核对后导入。');
 const seen=new Set(),out=[];
 for(const w of words){
  const index=w.sourceIndex||originals.indexOf(w.source||w.meaning)+1;
  if(index<1||index>originals.length)throw Error('真题词条缺少有效的原句编号，请按原文顺序填写 sourceIndex。');
  const meaning=originals[index-1],word=english[index-1];
  if(w.kind==='sentence'){
   if(seen.has(index))continue;
   seen.add(index);out.push({...w,word,meaning,source:meaning,sourceIndex:index,example:'',translation:''});
  }else out.push({...w,source:meaning,sourceIndex:index,example:word,translation:meaning,exampleSource:'material-translation'});
 }
 originals.forEach((meaning,i)=>{if(!seen.has(i+1))out.push({kind:'sentence',word:english[i],meaning,source:meaning,sourceIndex:i+1,alternatives:[]});});
 return out;
}

// A note is one document: only its top heading level starts a new section.
export function noteSections(source) {
  const lines = String(source).replace(/\r\n/g, '\n').split('\n');
  const levels = lines.map(line => line.match(/^(#{1,6})\s+(.+)/)?.[1].length).filter(Boolean);
  const level = levels.length ? Math.min(...levels) : 0;
  const sections = [];
  let current = {title:'', lines:[]};
  for (const line of lines) {
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    if (heading && heading[1].length === level) {
      if (current.title || current.lines.some(line => line.trim())) sections.push(current);
      current = {title:heading[2], lines:[]};
    } else current.lines.push(line);
  }
  if (current.title || current.lines.some(line => line.trim())) sections.push(current);
  return sections;
}

// Accept a single copied JSON block, including common formatting slips inside it.
export function importJsonText(raw) {
  const clean=raw.trim();
  const fences=[...clean.matchAll(/^`{3}(?:json)?[ \t]*\r?\n([\s\S]*?)^`{3}[ \t]*$/gim)];
  return fences.length===1?fences[0][1].trim():clean;
}
export function readImportJson(clean) {
  try{return JSON.parse(clean);}catch{}
  const repaired=clean.replace(/"(?:\\[\s\S]|[^"\\])*"|,\s*(?=[}\]])/g,token=>
    token.startsWith(',')?'':token.replace(/\r\n?|\n/g,'\\n').replace(/\t/g,'\\t'));
  return JSON.parse(repaired);
}
export function splitImport(raw) {
  const clean=importJsonText(raw);
  if (!clean.startsWith('{')) return {wordText: raw, noteText: ''};
  let parsed;
  try { parsed = readImportJson(clean); } catch { return {wordText: raw, noteText: ''}; }
  if (!Array.isArray(parsed?.words) && !Array.isArray(parsed?.notes) && !Array.isArray(parsed?.analyses)) return {wordText: raw, noteText: ''};
  const notes = Array.isArray(parsed.notes) ? parsed.notes : [];
  const noteText = notes.filter(note => note && typeof note === 'object').map(note => {
    return [`## ${String(note.title || '笔记')}`, note.markdown||note.technique, note.example && `**例题 / 例句** ${note.example}`, note.analysis && `**解析** ${note.analysis}`]
      .filter(Boolean).join('\n\n');
  }).join('\n\n');
  return {wordText: JSON.stringify(parsed.words ?? []), noteText,documents:parsed.notes||[],analyses:parsed.analyses||[]};
}

export function spellTokens(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").match(/[a-z]+(?:'[a-z]+)*|[0-9]+(?:[.,][0-9]+)*/g) || [];
}

export function spellingMatches(input, accepted) {
  const attempted = spellTokens(input).join(' ');
  return !!attempted && accepted.some(answer => spellTokens(answer).join(' ') === attempted);
}

export function spellingHint(answer, count) {
  const tokens = spellTokens(answer);
  return tokens.map((word, index) => index < count && index < tokens.length - 1 ? word : `${word[0]}…`).join(' ');
}

export function spellingSlots(answer, level = 0) {
  return spellTokens(answer).map((word,index) => {
    if (level > 1 && index < level - 1) return word;
    return (level ? word[0] : '_') + '_'.repeat(Math.max(0,word.length - 1));
  });
}

export const BASIC_WORDS = new Set('n v vt vi adj adv prep conj pron num det aux int ai a an the is am are was were be been being of to in on at for by with and or but if as than that this these those it its i me my we us our you your he him his she her they them their do does did have has had can could will would shall should may might must not no yes so very from into out up down over under about some any all each every there here who what which when where how'.split(' '));
export function lookupForms(value) {
  const word=value.toLowerCase().replace(/’/g,"'");
  const forms=[word];
  if(word.endsWith('ies'))forms.push(word.slice(0,-3)+'y');
  if(word.endsWith('s')&&!word.endsWith('ss'))forms.push(word.slice(0,-1));
  for(const ending of ['es','ed','ing'])if(word.endsWith(ending)&&word.length>ending.length+2){
    const base=word.slice(0,-ending.length);forms.push(base,base+'e');
    if(/([a-z])\1$/.test(base))forms.push(base.slice(0,-1));
  }
  return [...new Set(forms)];
}

export function vocabularyKey(word) {
  return String(word.word||'').normalize('NFKC').toLowerCase().trim().replace(/[’‘]/g,"'").replace(/[‐‑–]/g,'-').replace(/\s+/g,' ');
}

// Keep the original source rows available to sentence practice and sync.
export function uniqueVocabulary(words, byMeaning=false) {
  const entries=new Map();
  for(const word of words){
    const key=vocabularyKey(word)+(byMeaning?'|'+String(word.meaning||'').trim():'');
    const first=entries.get(key);
    if(!first){entries.set(key,word);continue;}
    const senses=value=>String(value||'').split(/[；;\n]/).map(v=>v.trim()).filter(Boolean);
    const primary=new Set(senses(first.meaning));
    const others=[...new Set([...senses(first.otherMeanings),...senses(word.meaning),...senses(word.otherMeanings)])].filter(s=>!primary.has(s));
    entries.set(key,{...first,otherMeanings:others.join('；')});
  }
  return [...entries.values()];
}

export function groupVocabulary(words, byMeaning=false){
  const groups=new Map(), families=new Map(), result=[];
  for(const row of uniqueVocabulary(words,byMeaning)){
    const text=String(row.meaning||'').normalize('NFKC').trim();
    const prefix=text.match(/^(adj|adv|vt|vi|v|n|prep|conj|pron|num|det|art|aux|interj)[.．]\s*|^(形容词|副词|动词|名词|介词|连词)(?:[:\s]+|$)/i);
    const suffix=text.match(/\s*\((形容词|副词|动词|名词|介词|连词)\)$/);
    const gloss=text.slice(prefix?.[0].length||0,suffix?.index??text.length).trim().replace(/[。.]$/,'').trim();
    const parts={形容词:'adj',副词:'adv',动词:'v',名词:'n',介词:'prep',连词:'conj'};
    const part=prefix?.[1]?.toLowerCase()||parts[prefix?.[2]||suffix?.[1]]||String(row.partOfSpeech||'').replace(/\.$/,'');
    // Compare the entire set of glosses, never just a shared word within two definitions.
    // Slash-delimited classroom headings can label a series of *different* translations.
    const senses=gloss.split(/[,;、]/).map(v=>v.trim());
    if(row.kind==='sentence'||row.deleted||gloss.includes('/')||!senses.every(v=>/\p{Script=Han}/u.test(v))||['短语','词组','名词','动词'].includes(gloss)){
      result.push(row);continue;
    }
    const key=/[()【】]/.test(gloss)?gloss:[...new Set(senses)].sort().join('；');
    const root=vocabularyKey(row).replace(/fully$/,'ful').replace(/(?:ful|ness|ly)$/,'');
    const familyKey=root+'|'+key.replace(/[的地]$/,'');
    const family=part&&root.length>=4&&families.get(familyKey);
    const group=groups.get(key)||(family&&family.part!==part?family:null);
    if(!group){
      const first={index:result.length,part};groups.set(key,first);
      if(part&&root.length>=4)families.set(familyKey,first);
      result.push(row);continue;
    }
    groups.set(key,group);
    let main=result[group.index],extra=row,extraPart=part;
    if(main.suspended&&!row.suspended){
      extra=main;extraPart=group.part;group.part=part;
      main={...row,relatedForms:main.relatedForms,relatedExpressions:main.relatedExpressions};
    }
    const different=extraPart&&group.part&&extraPart!==group.part;
    const field=different?'relatedForms':'relatedExpressions';
    const label=extra.word+(extraPart?' · '+extraPart.replace(/^(\w+)$/,'$1.')+' '+gloss:'')+(extra.otherMeanings?'（'+extra.otherMeanings+'）':'');
    result[group.index]={...main,[field]:[...new Set([...(main[field]||[]),label])]};
  }
  return result;
}

export function studyWords(words, mode = 'new', deckId, startId, now = Date.now()) {
  let pool=words.filter(word=>word.kind!=='sentence'&&!word.suspended&&!word.deleted&&(!deckId||word.deckId===deckId));
  if(mode==='quick')return groupVocabulary(pool);
  if(mode==='from'){
    const index=pool.findIndex(word=>word.id===startId);
    return index<0?[]:groupVocabulary(pool.slice(index));
  }
  if(mode!=='favorites'){
    const translations=pool.filter(word=>word.topic==='translation'),kept=new Set(translationUnits(translations));
    pool=pool.filter(word=>word.topic!=='translation'||kept.has(word));
  }
  if(mode==='favorites')return uniqueVocabulary(pool.filter(word=>word.starred),true);
  pool=groupVocabulary(pool);
  if(mode==='new'||mode==='book')return pool.filter(word=>!word.reviews);
  if(mode==='due')return pool.filter(word=>word.reviews&&(!word.due||word.due<=now)).sort((a,b)=>(a.due||0)-(b.due||0));
  if(mode==='manual')return pool.filter(word=>word.reviews);
  return [];
}

export function startQueue(words, manual = false) {
  return words.map(word => manual ? {...word, sessionSuccess: 0, hadFailure:false} : word);
}

export function advanceQueue(session, word, finished, skipped) {
  session.queue.shift();
  if (!finished) {
    session.queue.splice(Math.min(3, session.queue.length), 0, word);
    return;
  }
  session.done++;
  if (word.reviewsAtStart) session.reviewDone++;
  else session.newDone++;
  if (!skipped) session.checkpoint.push(word);
}

export function hasCheckpoint({queue, checkpoint}) {
  return checkpoint.length === 7 || (!queue.length && checkpoint.length > 0);
}

export function translationUnits(words){
 const rows=words.filter(word=>!word.deleted&&!word.suspended&&word.kind!=='sentence');
 const groups=new Map();
 for(const row of rows){
  const key=JSON.stringify([row.deckId||'',row.source||'']);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(row);
 }
 const hidden=new Set();
 for(const group of groups.values()){
  const parts=group.map(row=>spellTokens(row.word));
  const covers=(outer,inner)=>outer.length>inner.length&&outer.some((_,start)=>inner.length&&start+inner.length<=outer.length&&inner.every((token,i)=>lookupForms(token).some(form=>lookupForms(outer[start+i]).includes(form))));
  for(let i=0;i<group.length;i++){
   const outer=parts[i];
   if(outer.length<2)continue;
   const clause=outer.length>5||/^(which|who|because|although|whereas|when|while)\b/i.test(group[i].word);
   if(clause){
    // Hide a legacy clause only if its content is already covered by smaller cards.
    const within=parts.filter(inner=>inner.length>=2&&inner.length<=5&&covers(outer,inner));
    const covered=new Set(within.flat());
    if(within.length>=2&&outer.every(t=>covered.has(t)||['which','who','that','and','a','an','the'].includes(t)))hidden.add(group[i]);
   }else{
    parts.forEach((inner,j)=>{if(covers(outer,inner))hidden.add(group[j]);});
   }
  }
 }
 return rows.filter(word=>!hidden.has(word));
}
export function exampleIssue(word){
 if(!word.example?.trim())return '';
 if(word.exampleStatus==='unverified')return '原句来源待核对';
 if(/自拟|自编|虚构例句/.test(word.example+(word.translation||'')))return '不是材料原句';
 const aliases={left:'leave',leaving:'leave',went:'go',gone:'go',going:'go',held:'hold',holding:'hold',took:'take',taken:'take',taking:'take',brought:'bring',bought:'buy',thought:'think'};
 const forms=token=>new Set([...lookupForms(token),aliases[token]].filter(Boolean));
 const sentence=spellTokens(word.example).map(forms);
 const target=spellTokens(word.word.replace(/\([^)]*\)/g,'')).filter(token=>!BASIC_WORDS.has(token)&&!['sb','sth','one','own'].includes(token));
 const matches=target.every(token=>{const variants=forms(token);return sentence.some(set=>[...variants].some(v=>set.has(v)));});
 return target.length&&!matches?'词条与例句可能不对应':'';
}
export function hasOriginalExample(word){return !!word.example?.trim()&&!exampleIssue(word);}
