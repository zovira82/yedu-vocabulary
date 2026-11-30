export const TOPICS = {
  listening: '听力',
  reading: '阅读',
  translation: '翻译',
  writing: '写作',
};

export const PARTS = {
  listening: ['整套听力', '长对话', '听力篇章', '讲话 / 讲座'],
  reading: ['整套阅读', '选词填空', '长篇匹配', '仔细阅读'],
  translation: ['段落翻译'],
  writing: ['作文'],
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

export function examTitle({year, month, paper, topic, part}) {
  const section = !part?.startsWith('整套') && part !== '段落翻译' && part !== '作文' ? part : '';
  return [`${year}年${Number(month)}月`, `第${paper}套`, TOPICS[topic], section].filter(Boolean).join(' · ');
}

export function topicOf(deck) {
  return Object.hasOwn(TOPICS, deck.exam?.topic) ? deck.exam.topic : 'reading';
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
  return text.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").match(/[a-z]+(?:'[a-z]+)*/g) || [];
}

export function spellingMatches(input, accepted) {
  const attempted = spellTokens(input).join(' ');
  return !!attempted && accepted.some(answer => spellTokens(answer).join(' ') === attempted);
}

export function spellingHint(answer, count) {
  const tokens = spellTokens(answer);
  return tokens.map((word, index) => index < count && index < tokens.length - 1 ? word : `${word[0]}…`).join(' ');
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
