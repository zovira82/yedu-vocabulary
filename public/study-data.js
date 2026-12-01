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
  roots: '词根词缀',
  mnemonic: '谐音与联想',
  forms: '词性与词形',
  collocations: '常用搭配',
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
  return Object.hasOwn(TOPICS, deck.exam?.topic) ? deck.exam.topic : 'reading';
}

export function doubaoPrompt(exam, mode = 'words') {
  const translation = exam.topic === 'translation';
  const context = mode==='notes' ? `请整理我提供的${TOPICS[exam.topic]}课堂笔记，按知识点归档，不按真题年份、月份或套卷分类。以我给的课程材料为依据。` : exam.topic==='other'
    ? '请整理我从文章、课程或其他地方收集的词汇，供我导入自己的词本。严格依据我给的材料，不关联或编造考试年份和真题来源。保留我标注的所有词和短语，不只挑少量重点。'
    : `请整理我提供的六级${TOPICS[exam.topic]}材料，归档到「${examTitle(exam)}」。以我提供的题目、译文和课堂内容为依据，不根据年份编造真题。`;
  if (mode === 'notes') {
    const topicRules = translation
      ? `这是翻译课的方法笔记，不是逐句默写词表，也不是全文翻译报告。按老师实际讲到的知识点整理，不强行套用固定的几大章。
每个独立方法用 ## 技巧名称，例如“中文无主句如何确定英文主语”。每条按以下顺序写：
### 什么时候用
一句话说清适用的中文特征和判断依据。
### 怎么做
用 2–4 个可操作步骤讲清楚，说明为什么这样处理，不写空泛的“注意语法”“灵活翻译”。
### 对照例子
给中文原句、英文参考译文，指出该技巧具体用在哪个词或结构上。只保留材料或老师给出的原句与原例，不得自拟例句；没有原例就注明“材料未提供原例”，不要补造。
### 常见错误
错误写法 → 正确写法 → 原因。只列真正相关的错误。
涉及句型时给英文结构、中文用途及短的中英对照例句。词汇区别用具体搭配解释，不堆近义词清单。
老师的例子、限制条件、易错提醒要完整保留。合并重复讲解，不要把课程缩成几个笼统标签。不要重新逐句翻译整篇原文，不输出默写题。`
      : `每个技巧使用 ## 标题，按「适用情况、操作步骤、例题、参考答案、解析」组织。${exam.topic === 'listening' ? '听力例题要有短的听力原文、题干、选项，解析明确证据句、同义替换及干扰项。' : exam.topic === 'reading' ? '阅读例题给出必要的短文片段、题干和选项，说明定位依据及干扰项。' : exam.topic === 'other' ? '按材料本身的主题整理，解释适用场景，保留例子并给出分析，不套用试卷题型。' : '写作技巧给出具体写作情境、可复用句型、中英对照例句和改写练习。'}`;
    return `${context}
只输出可直接保存的 Markdown 笔记，不输出 JSON、表格或单词清单。
${topicRules}
有原例时完整保留并结合原句分析，不得自拟例句、编造题干或选项。没有原例就留空或注明材料未提供，不为补全结构而编造。新增解释标明「补充」。保留原文时不得擅自截断或改写。用 ### 作为小标题，用「例题：」「参考译文：」「解析：」标识内容，每段只讲一件事。不写鼓励语和开场白。

下面是我的材料（中文原文、已有译文或课堂笔记）：
`;
  }
  const wordRules = translation
    ? `用途是看中文默写，最终能写出整篇翻译的每个部分，不是只挑十个左右的重点词。逐句覆盖全部原文，不限制总条数，不按“重要程度”删掉需要写出的表达。
按原文顺序逐句编号，每句依次生成关键单词（kind="word"）、全部有意义的短语或表达块（kind="phrase"），最后生成该句完整译文（kind="sentence"）。所有条目放进同一个 words 数组。
每条填 source 为所属句的完整中文原文，sourceIndex 为从 1 开始的原句编号。不同句里重复的表达也保留，便于逐句检查覆盖。
短语须覆盖主干动作、对象、修饰、时间地点、数量、因果转折等每个实义片段，不遗漏分句。仅 a、the、is、of 等基础功能词无需单独出题，完整短语和句子必须保留它们。
word 放一个英文答案。单词或短语通常 1–8 个词；kind="sentence" 允许完整句子及标点，最长 600 字符。不用省略号代替原文，不用 sb./sth. 占位符，不把多个答案用斜杠连接。
meaning 只写与当前语境对应的一条中文含义，必要时加中文语境，不能含英文答案，不能把多个无关义项堆成默写题。
alternatives 只收录在该中文题面下可以直接替代的完整英文答案。仅意思相近、词性不同或介词搭配不同的表达放在 synonyms 或 distinctions，不能当成正确答案。
kind="sentence" 的 meaning 是整句中文原文；其他 meaning 是该表达块的中文。整句允许多种译法，列出适用于本题的 alternatives。
材料只有中文时先拟定忠实自然的建议译文，再拆词与短语，不声称是官方译文。输出前逐句检查，每个实义片段都有对应词组，每句都有整句条目。不要只给十项左右；篇幅不足时让我按段分批，不可悄悄遗漏后文。`
    : `提取材料中的重点单词和固定搭配。word 只放一个英文单词或短语，meaning 优先写本篇含义。${exam.topic === 'listening' ? '优先保留听力中的同义替换、口语表达和信号词。' : ''}不生成技巧笔记，不把完整长句当作单词。`;
  const template = {words:[{word:'take into account',meaning:'把……考虑在内',phonetic:'',example:'',translation:'',roots:'',mnemonic:'联想助记：把一个因素放进心里的账本，做决定时算上它。',forms:'',collocations:'take the cost into account：把成本考虑在内',synonyms:'consider：考虑，后面直接接宾语',antonyms:'ignore：忽视',distinctions:'account for：解释原因或占比，不能替换本短语。',alternatives:['take account of']}]};
  if (translation) {
    Object.assign(template.words[0], {kind:'phrase',source:'我们必须把成本考虑在内。',sourceIndex:1});
    template.words.push({word:'cost',meaning:'成本',kind:'word',source:'我们必须把成本考虑在内。',sourceIndex:1});
    template.words.push({word:'We must take the cost into account.',meaning:'我们必须把成本考虑在内。',kind:'sentence',source:'我们必须把成本考虑在内。',sourceIndex:1,alternatives:['We must take account of the cost.']});
  }
  return `${context}
${wordRules}
输出要求：只输出一个合法 JSON 对象，顶层只有 words 数组，不要 Markdown 代码围栏和额外说明。下面是字段格式示例，不要把示例自动混入我的资料：
${JSON.stringify(template, null, 2)}
example 必须逐字保留这个词在所给材料中出现的完整英文原句，translation 为该原句的中文翻译。不得自拟例句，不为了缩短句子而改写或截断；没有英文原句时这两个字段留空。翻译材料只有中文时，建议译文可以用于整句默写，但不能冒充已有英文原句。整句条目的 example、translation 留空，notes 可写一句结构提示。
助记按内容选择可靠的词根词缀（roots）或谐音、场景联想（mnemonic），联想必须注明「助记」，不能编造词源。短语可从搭配结构讲记忆方法。
forms 给常用的其他词性、词形和中文义；collocations 给 1–3 个实用搭配；synonyms、antonyms、distinctions 给值得区分的词及简短差别。有价值才写，不为凑全字段编造。说明字段用简短字符串，分点用 JSON 的 \\n。无可靠内容用空字符串，alternatives 用数组，sourceIndex 用整数。同一句内去重，不遗漏我明确标出的词句。优先保证覆盖完整，再补充助记，不能因为助记太长而只输出前几项。

下面是我的材料（中文原文、已有译文或词句总结）：
`;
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

export function splitImport(raw) {
  const clean = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  if (!clean.startsWith('{')) return {wordText: raw, noteText: ''};
  let parsed;
  try { parsed = JSON.parse(clean); } catch { return {wordText: raw, noteText: ''}; }
  if (!Array.isArray(parsed?.words) && !Array.isArray(parsed?.notes)) return {wordText: raw, noteText: ''};
  const notes = Array.isArray(parsed.notes) ? parsed.notes : [];
  const noteText = notes.filter(note => note && typeof note === 'object').map(note => {
    return [`## ${String(note.title || '笔记')}`, note.technique, note.example && `**例题 / 例句** ${note.example}`, note.analysis && `**解析** ${note.analysis}`]
      .filter(Boolean).join('\n\n');
  }).join('\n\n');
  return {wordText: JSON.stringify(parsed.words ?? []), noteText};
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

export function studyWords(words, mode = 'new', deckId, startId, now = Date.now()) {
  let pool=words.filter(word=>word.kind!=='sentence'&&!word.suspended&&(!deckId||word.deckId===deckId));
  if(mode==='from'){
    const index=pool.findIndex(word=>word.id===startId);
    return index<0?[]:pool.slice(index);
  }
  if(mode==='new'||mode==='book')return pool.filter(word=>!word.reviews);
  if(mode==='due')return pool.filter(word=>word.reviews&&(!word.due||word.due<=now)).sort((a,b)=>(a.due||0)-(b.due||0));
  if(mode==='manual')return pool.filter(word=>word.reviews);
  if(mode==='favorites')return pool.filter(word=>word.starred);
  return [];
}

export function startQueue(words, manual = false) {
  return words.map(word => manual ? {...word, sessionSuccess: 0} : word);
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

export function hasOriginalExample(word){return !!word.example?.trim()&&!/自拟|自编|虚构例句/.test(word.example+(word.translation||''));}
