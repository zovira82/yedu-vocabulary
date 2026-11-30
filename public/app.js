import {TOPICS,PARTS,WORD_DETAILS,examTitle,topicOf,splitImport,spellTokens,spellingMatches,spellingHint,startQueue,advanceQueue,hasCheckpoint} from './study-data.js?v=20261201-notes';
import {syncSettings,storeSyncSettings,mergeLearning,syncLearning} from './sync.js';
import {loadApiSettings,saveApiSettings} from './settings.js';
import {organizeDirect} from './ai.js';
import {parseText,normalizeWords,schedule,recognize} from './core.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const speakerIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m11 5-5 4H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
let englishVoice=null;
function updateVoice(){englishVoice=window.speechSynthesis?.getVoices().find(v=>/^en(?:[-_]|$)/i.test(v.lang))||null;document.querySelectorAll('.speak,#speakExample').forEach(b=>b.hidden=!englishVoice);}
if('speechSynthesis' in window){updateVoice();speechSynthesis.addEventListener('voiceschanged',updateVoice);}
const KEY='yedu-v1';let data={decks:[],history:[]},apiKey='',model='deepseek-flash',view='home',activeTopic='reading',dictation=null,draft=[],session=null,animating=false;
try{const saved=loadApiSettings(localStorage);apiKey=saved.key;model=saved.model;}catch{toast('API 设置读取失败，请重新保存设置。');}
try{const saved=localStorage.getItem(KEY);if(saved){const d=JSON.parse(saved);if(!Array.isArray(d.decks)||!Array.isArray(d.history))throw Error();data=d;}}catch{toast('学习数据读取失败。原数据未覆盖，请先导出备份。');}
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),4000);}
function persist(next,sync=true){try{localStorage.setItem(KEY,JSON.stringify(next));data=next;if(sync)scheduleSync();return true;}catch{toast('浏览器保存失败，请先导出备份或释放存储空间。');return false;}}
function allWords(){return data.decks.flatMap(d=>d.words.map(w=>({...w,deckId:d.id,deckTitle:d.title})));}
function today(){return new Date().toLocaleDateString('sv-SE');}
function dueWords(){return allWords().filter(w=>!w.suspended&&(!w.due||w.due<=Date.now()));}
function nav(){document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#deckcount').textContent=data.decks.length;document.body.classList.toggle('studying',view==='review');}
function card(deck) {
 const topic = topicOf(deck);
 const count = deck.words.length;
 const learned = deck.words.filter(word => word.reviews || word.suspended).length;
 return `<article class="deck">
   <div class="material-tags"><span class="tag">${esc(TOPICS[topic])}</span>
   ${count?'<span class="tag material-words">单词书</span>':''}
   ${deck.note?'<span class="tag material-notes">技巧笔记</span>':''}</div>
   <h3>${esc(deck.title)}</h3>
   ${count ? `<p>${count} 个词 · 已学 ${learned}</p>` : ''}
   <div class="deckfoot">
     ${count?`<button class="text" data-deck="${esc(deck.id)}">打开单词书</button>`:''}
     ${deck.note?`<button class="text note-link" data-note="${esc(deck.id)}">看笔记</button>`:''}
     ${count ? `<button class="text" data-study="${esc(deck.id)}">学习词汇</button>` : ''}
     ${topic === 'translation' && count ? `<button class="text" data-dictate="${esc(deck.id)}">翻译默写</button>` : ''}
   </div>
 </article>`;
}

function home() {
 view = 'home'; nav();
 const due = dueWords(), saved = allWords().filter(word => word.starred).length;
 const learned = new Set(data.history.filter(event => event.date === today() && event.completed).map(event => event.wordId)).size;
 $('#main').innerHTML = `<div class="topline"><span>${new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</span></div>
 <div class="sectionhead"><h1>六级学习</h1><div class="material-actions"><button class="secondary" id="addNote">导入笔记</button><button class="primary" id="addDeck">导入词表</button></div></div>
 <section class="studyhero"><div><h2>今日任务</h2><div class="stats">
 <div class="stat"><strong>${due.filter(w=>!w.reviews).length}</strong><span>待学新词</span></div>
 <div class="stat"><strong>${due.filter(w=>w.reviews).length}</strong><span>到期复习</span></div>
 <div class="stat"><strong>${learned}</strong><span>今日完成</span></div></div>
 <div class="quick-actions"><button class="primary" id="startToday" ${due.length?'':'disabled'}>开始今日学习</button>
 <button class="secondary" id="quickReview">随时复习</button></div></div></section>
 <h2>按题型学习</h2>
 <div class="topic-grid">${Object.entries(TOPICS).map(([key,label])=>`<button class="topic-card" data-topic="${key}"><strong>${label}</strong><span>${data.decks.filter(deck=>topicOf(deck)===key).length} 份资料</span></button>`).join('')}</div>
 <div class="sectionhead"><h2>最近资料</h2><button class="text" id="savedWords">收藏词 (${saved})</button></div>
 ${data.decks.length ? `<div class="deckgrid">${data.decks.slice(-4).reverse().map(card).join('')}</div>` : '<p class="muted">暂无资料。导入一套真题的词汇或笔记即可开始。</p><button class="secondary" id="demo">体验背词</button>'}`;
 $('#startToday').onclick=()=>startStudy();
 $('#addDeck').onclick=()=>openImport();
 $('#addNote').onclick=()=>openImport({},null,'notes');
 $('#quickReview').onclick=()=>library(activeTopic,true);
 $('#savedWords').onclick=favorites;
 if ($('#demo')) $('#demo').onclick=demo;
 document.querySelectorAll('[data-topic]').forEach(button=>button.onclick=()=>library(button.dataset.topic));
 bindDecks();
}

function bindDecks() {
 document.querySelectorAll('[data-deck]').forEach(button=>button.onclick=()=>deckView(button.dataset.deck));
 document.querySelectorAll('[data-note]').forEach(button=>button.onclick=()=>deckView(button.dataset.note,'notes'));
 document.querySelectorAll('[data-study]').forEach(button=>button.onclick=()=>startStudy(button.dataset.study,'book'));
 document.querySelectorAll('[data-dictate]').forEach(button=>button.onclick=()=>startDictation(button.dataset.dictate));
}

function library(topic = activeTopic, reviewing = false, material = 'all') {
 activeTopic = topic;
 view = 'library'; nav();
 $('#main').innerHTML = `<div class="sectionhead"><h1>${reviewing?'随时复习':'题型资料'}</h1><div class="material-actions"><button class="secondary" id="libraryNote">导入笔记</button><button class="primary" id="libraryImport">导入词表</button></div></div>
 ${reviewing?'<div class="quick-actions"><button class="secondary" id="allReview">复习全部词汇</button><button class="secondary" id="favoriteReview">收藏词</button></div>':''}
 <div class="topic-tabs" aria-label="题型">${Object.entries(TOPICS).map(([key,label])=>`<button data-topic="${key}" aria-pressed="${key===topic}">${label}</button>`).join('')}</div>
 ${reviewing?'':`<div class="topic-tabs material-filters" aria-label="按资料筛选">${Object.entries({all:'全部资料',words:'单词书',notes:'技巧笔记'}).map(([key,label])=>`<button data-material="${key}" aria-pressed="${key===material}">${label}</button>`).join('')}</div>`}
 <input class="search" id="search" aria-label="搜索试卷" placeholder="搜索年份、套卷或题型">
 <div class="deckgrid" id="decklist"></div>`;
 const render=()=>{
  const query=$('#search').value.trim().toLowerCase();
  const decks=data.decks.filter(deck=>topicOf(deck)===topic && deck.title.toLowerCase().includes(query) &&
   (reviewing?deck.words.some(word=>!word.suspended):material==='all'||(material==='words'?deck.words.length:deck.note)));
  $('#decklist').innerHTML=decks.reverse().map(deck=>reviewing
   ? `<article class="deck"><h3>${esc(deck.title)}</h3><p>${deck.words.filter(word=>!word.suspended).length} 个可复习词</p><button class="text" data-manual="${esc(deck.id)}">复习整本</button></article>`
   : card(deck)).join('') || '<p class="muted">暂无资料。</p>';
  bindDecks();
  document.querySelectorAll('[data-manual]').forEach(button=>button.onclick=()=>startStudy(button.dataset.manual,'manual'));
 };
 $('#search').oninput=render;
 $('#libraryImport').onclick=()=>openImport({topic});
 $('#libraryNote').onclick=()=>openImport({topic},null,'notes');
 document.querySelectorAll('[data-material]').forEach(button=>button.onclick=()=>library(topic,false,button.dataset.material));
 if(reviewing){$('#allReview').onclick=()=>startStudy(null,'manual');$('#favoriteReview').onclick=favorites;}
 document.querySelectorAll('[data-topic]').forEach(button=>button.onclick=()=>library(button.dataset.topic,reviewing,material));
 render();
}

function noteHtml(source) {
 const inline=text=>esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`\n]+)`/g,'<code>$1</code>');
 return String(source).split(/\n(?=#{1,6}\s)/).filter(block=>block.trim()).map(block=>{
  const lines=block.trim().split(/\r?\n/);
  const heading=lines[0].match(/^#{1,6}\s+(.+)/);
  if(heading) lines.shift();
  const body=lines.map(line=>{
   const bullet=line.match(/^\s*(?:[-*•]|\d+[.)、])\s+(.+)/);
   const labeled=line.match(/^\s*(?:\*\*)?(例题 \/ 例句|例题|例句|示例|题目|解析|参考译文|参考答案)(?:\*\*)?(?:\s*[:：]\s*|\s+)(.+)$/);
   if(labeled) return `<div class="note-callout"><strong>${labeled[1]}</strong><p>${inline(labeled[2])}</p></div>`;
   return bullet?`<div class="note-bullet">${inline(bullet[1])}</div>`:line.trim()?`<p>${inline(line)}</p>`:'';
  }).join('');
  return `<section class="note-section">${heading?`<h3>${inline(heading[1])}</h3>`:''}${body}</section>`;
 }).join('');
}

function deckView(id, tab = 'words') {
 const deck = data.decks.find(item=>item.id===id);
 if (!deck) return library();
 if (!deck.words.length) tab='notes';
 activeTopic=topicOf(deck); view='library'; nav();
 const available = deck.words.filter(word=>!word.suspended).length;
 $('#main').innerHTML = `<button class="text back" id="backLibrary">返回${TOPICS[activeTopic]}资料</button>
 <h1>${esc(deck.title)}</h1>
 <div class="quick-actions">
 ${available ? '<button class="primary" id="deckStudy">学习整本</button><button class="secondary" id="deckReview">随时复习</button>' : ''}
 ${activeTopic==='translation' && available ? '<button class="secondary" id="deckDictation">看词义默写</button>' : ''}
 <button class="text" id="extendDeck">${deck.exam?'导入词表':'归入六级试卷'}</button>
 ${deck.exam?'<button class="text note-link" id="extendNote">导入笔记</button>':''}</div>
 <div class="topic-tabs" aria-label="资料类型">${deck.words.length?`<button id="wordTab" aria-pressed="${tab==='words'}">单词书 (${deck.words.length})</button>`: ''}<button id="noteTab" aria-pressed="${tab==='notes'}">技巧笔记</button></div>
 ${tab==='notes' ? `<div class="sectionhead"><h2>技巧笔记</h2><button class="text" id="editNote">${deck.note?'编辑笔记':'添加笔记'}</button></div>
 ${deck.note ? `<div class="note-stack">${noteHtml(deck.note)}</div>`:'<p class="muted">粘贴技巧、例题和解析，保存后可在这里查看。</p>'}`
 : '<input id="wordSearch" class="search" placeholder="搜索单词或释义" aria-label="搜索单词或释义"><div class="plainlist tablewrap"><table><thead><tr><th>单词</th><th>释义</th><th>状态</th></tr></thead><tbody id="wordRows"></tbody></table></div>'}`;
 $('#backLibrary').onclick=()=>library(activeTopic);
 $('#extendDeck').onclick=()=>openImport(deck.exam || {topic:activeTopic}, deck.exam ? null : deck.id);
 if($('#extendNote')) $('#extendNote').onclick=()=>openImport(deck.exam,null,'notes');
 if($('#wordTab')) $('#wordTab').onclick=()=>deckView(id,'words');
 $('#noteTab').onclick=()=>deckView(id,'notes');
 if($('#deckStudy')) $('#deckStudy').onclick=()=>startStudy(id,'book');
 if($('#deckReview')) $('#deckReview').onclick=()=>startStudy(id,'manual');
 if($('#deckDictation')) $('#deckDictation').onclick=()=>startDictation(id);
 if($('#editNote')) $('#editNote').onclick=()=>editNote(id);
 if(!$('#wordRows'))return;
 const render=()=>{
  const query=$('#wordSearch').value.toLowerCase();
  $('#wordRows').innerHTML=deck.words.filter(word=>(word.word+word.meaning).toLowerCase().includes(query)).map(word=>`<tr class="wordrow"><td><button class="text" data-edit="${esc(word.id)}">${esc(word.word)}</button></td><td>${esc(word.meaning)}</td><td>${word.starred?'★ ':''}${word.suspended?'太简单':!word.reviews?'未学习':word.due<=Date.now()?'待复习':'已安排复习'}</td></tr>`).join('');
  document.querySelectorAll('[data-edit]').forEach(button=>button.onclick=()=>editWord(id,button.dataset.edit));
 };
 $('#wordSearch').oninput=render; render();
}

function editNote(id) {
 const deck=data.decks.find(item=>item.id===id);
 const dialog=document.createElement('dialog');
 dialog.innerHTML=`<div class="dialoghead"><h2>技巧笔记</h2><button class="icon" aria-label="关闭">×</button></div>
 <label>笔记内容<textarea rows="10" maxlength="50000" placeholder="粘贴技巧、例题和解析">${esc(deck.note)}</textarea></label>
 <button class="primary full">保存笔记</button>`;
 document.body.append(dialog);
 dialog.querySelector('.icon').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.querySelector('.primary').onclick=()=>{
  const next=structuredClone(data);
  const item=next.decks.find(item=>item.id===id);
  item.note=dialog.querySelector('textarea').value.trim();
  item.noteAt=Date.now();
  if(persist(next)){dialog.close();deckView(id,'notes');}
 };
 dialog.showModal();
}

function favorites() {
 view='favorites'; nav();
 const words=allWords().filter(word=>word.starred);
 $('#main').innerHTML=`<div class="sectionhead"><h1>收藏词</h1><button class="primary" id="studyFavorites" ${words.some(word=>!word.suspended)?'':'disabled'}>复习收藏词</button></div>
 ${words.length?`<div class="favorite-list">${words.map(word=>`<article class="note-section"><div><strong>${esc(word.word)}</strong><p>${esc(word.deckTitle)}${word.suspended?' · 已暂停':''}</p><details><summary>查看释义</summary><p>${esc(word.meaning)}</p></details></div><button class="text" data-unstar="${esc(word.id)}" data-origin="${esc(word.deckId)}">取消收藏</button></article>`).join('')}</div>`:'<p class="muted">背词时点 ☆，收藏的单词会集中显示在这里。</p>'}`;
 $('#studyFavorites').onclick=()=>startStudy(null,'favorites');
 document.querySelectorAll('[data-unstar]').forEach(button=>button.onclick=()=>{
  const next=structuredClone(data);
  const word=next.decks.find(deck=>deck.id===button.dataset.origin).words.find(item=>item.id===button.dataset.unstar);
  word.starred=false; word.favoriteAt=Date.now();
  if(persist(next)) favorites();
 });
}



function editWord(deckId,id,onSaved=()=>deckView(deckId)){const w=data.decks.find(d=>d.id===deckId).words.find(w=>w.id===id);const dialog=document.createElement('dialog');dialog.innerHTML=`<div class="dialoghead"><h2>编辑 ${esc(w.word)}</h2><button class="icon" aria-label="关闭">×</button></div>${[['meaning','本篇释义'],['phonetic','音标'],['example','阅读原句'],['translation','原句翻译'],...Object.entries(WORD_DETAILS)].map(([k,label])=>`<label>${label}<textarea data-field="${k}" rows="2">${esc(w[k])}</textarea></label>`).join('')}<label><input id="suspended" type="checkbox" ${w.suspended?'checked':''} style="width:auto"> 标为太简单（暂停复习）</label><button class="primary full" id="saveWord">保存修改</button>`;document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('#saveWord').onclick=()=>{const values={};dialog.querySelectorAll('[data-field]').forEach(i=>values[i.dataset.field]=i.value.slice(0,3000));const next=structuredClone(data);const item=next.decks.find(d=>d.id===deckId).words.find(w=>w.id===id);Object.assign(item,values,{contentAt:Date.now()});const suspended=dialog.querySelector('#suspended').checked;if(suspended!==!!item.suspended){item.suspended=suspended;item.suspensionAt=Date.now();}if(persist(next)){dialog.close();onSaved();}};dialog.showModal();}
const year = new Date().getFullYear();
$('#examYear').innerHTML=Array.from({length:year-2005},(_,index)=>`<option>${year-index}</option>`).join('');
$('#examMonth').value=new Date().getMonth() + 1 >= 12 ? '12' : '6';
$('#examTopic').innerHTML=Object.entries(TOPICS).map(([key,label])=>`<option value="${key}">${label}</option>`).join('');
let draftNote='', parsedSource='', importTarget=null, importMode='words';
const examFields=['year','month','paper','topic','part'];

function selectedExam() {
 return Object.fromEntries(examFields.map(field=>[field,$('#exam'+field[0].toUpperCase()+field.slice(1)).value]));
}

function refreshExam(part) {
 if(part !== undefined) {
  const parts=PARTS[$('#examTopic').value];
  $('#examPart').innerHTML=parts.map(label=>`<option>${label}</option>`).join('');
  if(parts.includes(part)) $('#examPart').value=part;
 }
 $('#examTitle').textContent=examTitle(selectedExam());
 if(!$('#noteSample').hidden) renderNoteSample();
}

$('#examTopic').onchange=()=>refreshExam('');
for(const field of ['Year','Month','Paper','Part']) $('#exam'+field).onchange=()=>refreshExam();

function openImport(exam = {}, target = null, mode = 'words') {
 if($('#aiParse').disabled) return;
 importTarget=target;
 importMode=mode;
 const notesOnly=mode==='notes';
 $('#importDialog').classList.toggle('note-only',notesOnly);
 $('#importHeading').textContent=notesOnly?'导入笔记':'导入六级资料';
 $('#importWordFields').hidden=notesOnly;
 $('.parse-actions').hidden=notesOnly;
 $('#noteTools').hidden=!notesOnly;
 $('#preview').hidden=notesOnly;
 $('#importStatus').hidden=true;
 $('#noteSample').hidden=true;
 $('#noteExample').setAttribute('aria-expanded','false');
 $('#noteExample').textContent='看示例';
 if(notesOnly) $('#noteInput').open=true;
 $('#confirmImport').textContent=notesOnly?'保存笔记':'保存资料';
 $('#confirmImport').hidden=notesOnly?false:!(draft.length||draftNote||(!$('#raw').value.trim()&&$('#rawNote').value.trim()));
 for(const field of ['year','month','paper']) {
  if(exam[field]) $('#exam'+field[0].toUpperCase()+field.slice(1)).value=exam[field];
 }
 $('#examTopic').value=exam.topic || activeTopic;
 refreshExam(exam.part || '');
 $('#parse').textContent=target?'确认归档':'直接解析词表';
 $('#importDialog').showModal();
}

function preview(rows) {
 draft=rows;
 const notes=[draftNote,$('#rawNote').value.trim()].filter(Boolean).join('\n\n');
 $('#confirmImport').hidden=!(draft.length || notes || importTarget);
 $('#preview').innerHTML=`<div class="previewcount"><h3>检查导入资料</h3><small>${rows.length} 个词${notes?' · 含笔记':''}</small></div>
 ${rows.length?`<div class="tablewrap"><table><thead><tr><th>单词</th><th>释义</th><th>原句</th><th></th></tr></thead><tbody>
 ${rows.map((word,index)=>`<tr>${['word','meaning','example'].map(field=>`<td><input data-index="${index}" data-field="${field}" aria-label="第 ${index+1} 项 ${field}" value="${esc(word[field])}"></td>`).join('')}<td><button class="text" data-remove="${index}">移除</button></td></tr>`).join('')}
 </tbody></table></div>`:''}${notes?`<details class="preview-note"><summary>预览笔记</summary>${noteHtml(notes.slice(0,50000))}</details>`:''}`;
 $('#preview').querySelectorAll('input').forEach(input=>input.oninput=()=>draft[+input.dataset.index][input.dataset.field]=input.value);
 document.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>preview(draft.filter((_,index)=>index!==+button.dataset.remove)));
}

function status(text,error=true) {
 const element=$('#importStatus');
 element.textContent=text; element.hidden=false; element.className=error?'import-error':'import-success';
 requestAnimationFrame(()=>{
  const target=!error&&$('.previewcount')?$('.previewcount'):element;
  target.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'nearest'});
 });
}

function resetImportResult() {
 draft=[]; draftNote=''; parsedSource='';
 $('#preview').innerHTML=''; $('#confirmImport').hidden=true; $('#importStatus').hidden=true;
}

$('#raw').addEventListener('input',resetImportResult);
$('#rawNote').addEventListener('input',()=>{
 if(importMode!=='notes' && !$('#preview').innerHTML && !$('#raw').value.trim()) $('#confirmImport').hidden=!$('#rawNote').value.trim();
});

$('#confirmImport').onclick=()=>{
 try {
  const notesOnly=importMode==='notes';
  if(!notesOnly && $('#raw').value.trim() && parsedSource!==$('#raw').value) throw Error('请先解析词表。');
  const words=!notesOnly && draft.length?normalizeWords(draft):[];
  if(words.some(word=>!word.meaning)) throw Error('请为每个词填写释义。');
  const pasted=$('#rawNote').value.trim();
  const note=[notesOnly?'':draftNote,splitImport(pasted).noteText || pasted].filter(Boolean).join('\n\n');
  if(note.length>50000) throw Error('笔记超过 5 万字，请拆开保存。');
  if(!words.length&&!note&&!importTarget) throw Error('请粘贴词汇或笔记。');
  const exam=selectedExam(), title=examTitle(exam);
  const next=structuredClone(data);
  let deck=next.decks.find(item=>item.id===importTarget) || next.decks.find(item=>item.exam && item.title===title);
  const now=Date.now();
  if(!deck){
   deck={id:'cet6:'+encodeURIComponent(title),title,exam,createdAt:now,updatedAt:now,words:[]};
   next.decks.push(deck);
  }
  if(importTarget){deck.exam=exam;deck.title=title;deck.updatedAt=now;}
  for(const word of words){
   const existing=deck.words.find(item=>item.word.toLowerCase()===word.word.toLowerCase());
   if(existing){
    for(const [key,value] of Object.entries(word)) if(Array.isArray(value)?value.length:typeof value==='string'?value.trim():value) existing[key]=value;
    existing.contentAt=now;
   }else{
    deck.words.push({...word,id:deck.id+':'+encodeURIComponent(word.word.toLowerCase()),reviews:0,due:0,contentAt:now});
   }
  }
  if(note){
   const combined=deck.note && deck.note!==note ? deck.note+'\n\n'+note : note;
   if(combined.length>50000) throw Error('合并后的笔记超过 5 万字，请先编辑原笔记。');
   deck.note=combined; deck.noteAt=now;
  }
  if(!persist(next))return;
  $('#importDialog').close();
  if(!notesOnly) $('#raw').value='';
  $('#rawNote').value=''; $('#noteInput').open=false;
  resetImportResult(); importTarget=null; toast(notesOnly?'笔记已保存':'资料已保存');
  deckView(deck.id, words.length?'words':'notes');
 }catch(error){status(error.message);}
};

$('#parse').onclick=()=>{
 resetImportResult();
 try{
  const input=$('#raw').value;
  const imported=splitImport(input);
  let words=[];
  if(imported.wordText.trim() && imported.wordText!=='[]') words=parseText(imported.wordText);
  draftNote=imported.noteText;
  if(!words.length&&!draftNote&&!$('#rawNote').value.trim()&&!importTarget) throw Error('请粘贴词汇或笔记。');
  parsedSource=input; preview(words);
  status('已整理，请检查后保存。',false);
 }catch(error){status(error.message);}
};

$('#aiParse').onclick=async()=>{
 resetImportResult();
 const input=$('#raw').value;
 if(!input.trim()){status('请先粘贴词表内容。');return;}
 if(!apiKey){status('请先在设置中保存 DeepSeek API Key。');return;}
 const button=$('#aiParse');
 button.disabled=true; button.textContent='解析中…';
 $('#parse').disabled=true; $('#raw').disabled=true; $('#example').disabled=true;
 status('正在整理词表…',false);
 try{
  const imported=splitImport(input);
  let result;
  if(location.hostname.endsWith('.github.io')) result=await organizeDirect({text:imported.wordText,key:apiKey,model});
  else {
   const response=await fetch('/api/organize',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({text:imported.wordText,key:apiKey,model}),signal:AbortSignal.timeout(120000)});
   result=await response.json();
   if(!response.ok) throw Error(result.error||'整理失败，请重试。');
  }
  draftNote=imported.noteText; parsedSource=input; preview(normalizeWords(result.words));
  status('整理完成，请核对 AI 补充内容。',false);
 }catch(error){status(error.name==='TimeoutError'?'整理超时，请稍后重试。':error.message);}
 finally{
  button.disabled=false; button.textContent='DeepSeek 解析';
  $('#parse').disabled=false; $('#raw').disabled=false; $('#example').disabled=false;
 }
};

const sample='scenario | n. 情景；可能发生的情况 | Consider a different scenario. | 考虑另一种情况。\npersist | v. 坚持；持续 | Some problems persist for years. | 有些问题持续多年。\nimplication | n. 可能的影响；含义 | The implications are not yet clear. | 可能的影响尚不明确。';
$('#example').onclick=()=>{
 resetImportResult();
 const topic=$('#examTopic').value;
 if(topic==='listening'||topic==='translation'){
  const listening=topic==='listening';
  const words=listening?[{word:'rule out',meaning:'排除（某种可能）',example:'We cannot rule out a delay.',translation:'我们不能排除延误的可能。',collocations:'rule out the possibility',distinctions:'rule out 排除；find out 查明'}]:
   [{word:'take into account',meaning:'把……考虑在内',alternatives:['take account of'],collocations:'take the cost into account',synonyms:'consider；factor in',distinctions:'take into account 强调纳入考虑；account for 表示解释原因或占比。'}];
  const notes=listening?[{title:'转折后的关键信息',technique:'听到 but 先别抢答，继续确认后一句说的具体变化。',example:'I wanted to take the train, but the last one had left.',analysis:'说话人原本想坐火车，实际没赶上。'}]:
   [{title:'提取句子主干',technique:'先找主语和谓语，再补时间、条件和修饰语。',example:'我们必须把成本考虑在内。',analysis:'We must take the cost into account.'}];
  $('#raw').value=JSON.stringify({words,notes},null,2);
 }else $('#raw').value=sample;
};

$('#prompt').onclick=async()=>{
 const exam=selectedExam();
 const notes=exam.topic==='listening'?'笔记写明题型、听前定位、信号词、干扰项和操作步骤。':exam.topic==='translation'?'笔记写明拆句、句型、用词与常见误译。单词短语的 meaning 作为中文默写题面；alternatives 为完全等价并适用于本题的英文答案数组。':'笔记写明解题方法与易错点。';
 const template={words:[{word:'英文单词或短语',meaning:'本题词性与中文释义',phonetic:'音标',example:'原句',translation:'原句翻译',roots:'可靠词根词缀',mnemonic:'谐音或联想（注明是助记）',forms:'常见词形及词性、含义',collocations:'常用搭配',synonyms:'近义词及适用语境',antonyms:'反义词',distinctions:'易混词具体区别',alternatives:[]}],notes:[{title:'技巧名称',technique:'步骤与适用场景',example:'例题或例句，可标注自拟',analysis:'答案及推理过程'}]};
 const prompt=`请整理我提供的六级资料（${examTitle(exam)}）。只输出一个可以直接粘贴的 JSON 对象，结构如下：\n${JSON.stringify(template,null,2)}\n${notes} 每条技巧都要配具体例题或例句、参考答案和逐步解析。材料没有例子时自拟并标注「自拟」，保留材料中的原句。词源不确定就留空。无内容的字段留空，只提供词汇或笔记时，另一项输出空数组。材料如下：`;
 try{await navigator.clipboard.writeText(prompt);toast('豆包提示词已复制');}
 catch{window.prompt('复制下面的豆包提示词',prompt);}
};

const NOTE_SAMPLES={
 listening:`## 转折后听什么
听到 but 或 however 后，继续听实际结果。题目问计划还是结果，决定你该选前半句还是后半句。

**例题** （自拟）听力原文：I was going to take the train, but the last one had already left. My colleague gave me a lift. 问题：How did the speaker get there? A. By train. B. By car. C. On foot.
**解析** 选 B。“take the train” 是原计划，but 后说明没赶上。真正的结果是同事捎了她一程。A 是原词重现的干扰项。`,
 translation:`## 先写主干，再补时间和结果
先找主语和谓语，把中文的动作关系写清，再添时间或程度。

**例题** （自拟）近年来，越来越多的城市开设了社区图书馆，方便居民借书。
**参考译文** In recent years, more and more cities have opened community libraries, making it easier for residents to borrow books.
**解析** 主干是 cities have opened community libraries。In recent years 表示持续到现在，使用现在完成时。making it easier 表示开设图书馆带来的结果。`,
 reading:`## 先看选项有没有夸大范围
回原文核对程度词和适用范围。原文说“部分”或“可能”，选项写成“所有”或“必然”时要格外留意。

**例题** （自拟）原文：Flexible schedules may improve productivity for some workers. 哪项符合原文？A. Flexible schedules help everyone. B. Some workers may benefit from flexible schedules.
**解析** 选 B。B 保留了 may 和 some 的限制。A 把部分人扩大成所有人。`,
 writing:`## 用具体行为支撑观点
提出观点后，给一个具体场景，再写清它如何支持观点。

**例题** （自拟）写一段说明定期运动对大学生的好处。
**示例** A 20-minute walk after dinner can help students unwind after a long day of classes. With less stress, they may find it easier to concentrate when they return to their desks.
**解析** 用“晚饭后散步 20 分钟”举例，再解释减压如何帮助恢复注意力。`,
};

function renderNoteSample() {
 $('#noteSample').innerHTML=noteHtml(NOTE_SAMPLES[selectedExam().topic]);
}

$('#noteExample').onclick=()=>{
 const sample=$('#noteSample'), open=sample.hidden;
 sample.hidden=!open;
 if(open) renderNoteSample();
 $('#noteExample').setAttribute('aria-expanded',String(open));
 $('#noteExample').textContent=open?'收起示例':'看示例';
};

$('#notePrompt').onclick=async()=>{
 const prompt=`请整理我提供的六级课程内容（${examTitle(selectedExam())}）。只输出 Markdown 笔记，不生成单词表。每个技巧用 ## 标题，说明何时用和具体操作。每条技巧必须包含一道能实际做的例题或可对照的例句，给出明确答案或参考译文，逐步解释正确答案以及容易踩的坑。听力例题给原文、题干和选项，翻译例题给中文原句和参考译文。没有原例时自拟并标注「自拟」，不要冒充真题。课程内容如下：`;
 try{await navigator.clipboard.writeText(prompt);toast('笔记专用提示词已复制');}
 catch{window.prompt('复制下面的豆包提示词',prompt);}
};



function demo(){const id=crypto.randomUUID(),next=structuredClone(data);next.decks.push({id,title:'体验词本 · 阅读示例',demo:true,createdAt:Date.now(),words:parseText(sample).map(w=>({...w,id:crypto.randomUUID(),reviews:0,due:0}))});if(persist(next))startStudy(id);}
function startStudy(deckId, mode = 'due') {
 const manual=mode==='manual'||mode==='favorites';
 const pool=mode==='due'?dueWords():allWords().filter(word=>!word.suspended);
 const words=pool.filter(word=>(!deckId||word.deckId===deckId) && (mode!=='favorites'||word.starred));
 if(!words.length){toast('暂无可学习的词');return;}
 if(mode==='due') words.sort((a,b)=>Number(!!b.reviews)-Number(!!a.reviews)||a.due-b.due);
 const queue=startQueue(words,manual).map(word=>({...word,reviewsAtStart:!!word.reviews}));
 const reviewTotal=queue.filter(word=>word.reviewsAtStart).length;
 session={queue,checkpoint:[],initial:queue.length,done:0,newDone:0,reviewDone:0,reviewTotal,
   start:Date.now(),revealed:false,grade:null,hint:false,manual,deckId,origin:view};
 view='review'; nav(); renderReview();
}

function exitReview() {
 const {deckId,origin}=session;
 session=null;
 if(deckId) deckView(deckId);
 else if(origin==='favorites') favorites();
 else if(origin==='library') library();
 else home();
}

function showHint() {
 if(animating||session.revealed||session.hint)return;
 session.hint=true;
 renderReview();
 if(!reduced()) $('.hintbox')?.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:230,easing:'ease-out'});
}

function highlighted(text,word) {
 const pattern=word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return String(text).split(new RegExp('('+pattern+')','ig')).map((part,index)=>index%2?`<mark>${esc(part)}</mark>`:esc(part)).join('');
}

function detailsHtml(word) {
 return Object.entries(WORD_DETAILS).filter(([key])=>word[key]).map(([key,label])=>
  `<section class="notebox"><h3>${label}</h3><p class="notes">${esc(word[key])}</p></section>`).join('');
}

function renderReview() {
 const current=session;
 const queued=current.queue[0];
 if(!queued||hasCheckpoint(current)){complete();return;}
 const saved=data.decks.find(deck=>deck.id===queued.deckId)?.words.find(word=>word.id===queued.id);
 const word={...queued,...saved};
 const shown=current.revealed;
 $('#main').innerHTML=`<section class="review ${shown?'is-revealed':''}">
 <div class="reviewtop"><button class="text" id="exitStudy">退出</button>
 <span class="reviewtitle">${esc(word.deckTitle)} · ${current.done}/${current.initial}</span>
 <div class="reviewtools"><button class="tool" id="favorite" aria-label="${word.starred?'取消收藏':'收藏单词'}" aria-pressed="${!!word.starred}">${word.starred?'★':'☆'}</button>
 <button class="tool" id="editCurrent" aria-label="编辑单词">⋯</button></div></div>
 <div class="progressline"><span style="width:${current.done/current.initial*100}%"></span></div>
 ${shown?'':`<div class="sessionstats">
 <div>本轮复习<strong>${current.reviewDone} / ${current.reviewTotal}</strong></div>
 <div>本轮新词<strong>${current.newDone} / ${current.initial-current.reviewTotal}</strong></div>
 <div>学习时间<strong id="studyTime">${Math.floor((Date.now()-current.start)/60000)}<small> min</small></strong></div></div>`}
 <div class="wordstage"><div class="wordcenter">
 <h1 class="word">${esc(word.word)}</h1><div class="phonetic">${esc(word.phonetic)}
 <button class="speak" id="speakWord" aria-label="朗读单词" ${englishVoice?'':'hidden'}>${speakerIcon}</button></div>
 ${shown?'':'<button class="easy" id="easy">标记为太简单</button>'}</div>
 ${shown?`<div class="answer" tabindex="0" aria-label="释义与助记">
 <div class="definitiontabs"><strong>本题释义</strong></div><p class="meaning">${esc(word.meaning)}</p>
 ${word.example?`<div class="examplebox"><span class="examplelabel">原句</span><p>${highlighted(word.example,word.word)}</p>
 ${word.translation?`<small>${esc(word.translation)}</small>`:''}<button class="text" id="speakExample" ${englishVoice?'':'hidden'}>朗读原句</button></div>`:''}
 ${detailsHtml(word)}<div class="sourcecaption">${esc(word.deckTitle)}${word.ai?' · 含 AI 补充':''}</div></div>`
 :current.hint?`<button class="hintbox" id="showAll">${word.example?highlighted(word.example,word.word):'无原句提示'}</button>`
 :'<button class="recallprompt" id="hint">尝试回想释义<br><span>点击查看原句提示</span></button>'}</div>
 <div class="studycontrols">${shown?`<div class="feedback study-feedback"><button class="text" id="easy">标记为太简单</button>
 <button class="text" id="correct">${current.grade==='good'?'改为不认识':'改为认识'}</button></div><button class="nextword" id="nextWord">下一个</button>`
 :`<div class="recognition"><button class="unknown" id="unknown">${current.hint?'没想起来':'不认识'}</button><button class="known" id="known">${current.hint?'想起来了':'我认识'}</button></div>`}</div>
 <div class="reviewhint">${shown?'Enter 下一个':'空格 提示　·　1 不认识　·　2 我认识'}</div></section>`;
 $('#exitStudy').onclick=exitReview;
 $('#speakWord').onclick=()=>speak(word.word);
 $('#easy').onclick=()=>{current.grade='easy';nextWord();};
 $('#favorite').onclick=()=>{
  const next=structuredClone(data);
  const item=next.decks.find(deck=>deck.id===word.deckId).words.find(item=>item.id===word.id);
  item.starred=!item.starred;item.favoriteAt=Date.now();
  if(persist(next)) {
   const button=$('#favorite');
   button.textContent=item.starred?'★':'☆';
   button.setAttribute('aria-pressed',item.starred);
   button.setAttribute('aria-label',item.starred?'取消收藏':'收藏单词');
  }
 };
 $('#editCurrent').onclick=()=>editWord(word.deckId,word.id,renderReview);
 if(shown){
  $('#nextWord').onclick=nextWord;
  $('#correct').onclick=()=>{current.grade=current.grade==='good'?'again':'good';current.hint=false;renderReview();};
  if($('#speakExample')) $('#speakExample').onclick=()=>speak(word.example);
 }else{
  $('#unknown').onclick=()=>reveal('again'); $('#known').onclick=()=>reveal(current.hint?'hard':'good');
  if($('#hint')) $('#hint').onclick=showHint;
  if($('#showAll')) $('#showAll').onclick=()=>reveal('again');
 }
}

function reveal(grade) {
 if(animating)return;
 session.grade=grade;
 session.revealed=true;
 renderReview();
 if(!reduced()) $('.answer')?.animate([{opacity:0,transform:'translateY(15px)'},{opacity:1,transform:'translateY(0)'}],{duration:280,easing:'ease-out'});
}

function reduced(){return matchMedia('(prefers-reduced-motion: reduce)').matches;}

async function nextWord() {
 if(animating||!session)return;
 animating=true;
 const current=session,word=current.queue[0];
 try {
  const next=structuredClone(data);
  const item=next.decks.find(deck=>deck.id===word.deckId).words.find(item=>item.id===word.id);
  const skipped=current.grade==='easy';
  const progress=recognize(current.manual?word:item,current.grade,current.hint);
  const finished=!progress.pending;
  if(!current.manual&&!skipped){
   Object.assign(item,progress);
   if(finished){
    Object.assign(item,schedule(item,'good'));
    item.sessionSuccess=0;item.hadFailure=false;
   }else item.due=0;
   item.progressAt=Date.now();
  }
  if(skipped){item.suspended=true;item.suspensionAt=Date.now();}
  next.history.push({id:crypto.randomUUID(),date:today(),wordId:word.id,grade:current.grade,hinted:current.hint,completed:finished&&!skipped});
  if(!persist(next))return;
  const stage=$('.wordstage');
  if(stage&&!reduced()) await stage.animate([{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX(-26px)'}],{duration:130,easing:'ease-in'}).finished.catch(()=>{});
  if(session!==current)return;
  const nextWord={...word,...item,sessionSuccess:current.manual?progress.sessionSuccess:item.sessionSuccess};
  advanceQueue(current,nextWord,finished,skipped);
  current.revealed=false;current.hint=false;
  renderReview();
  if(!reduced()) $('.wordstage')?.animate([{opacity:0,transform:'translateX(26px)'},{opacity:1,transform:'translateX(0)'}],{duration:210,easing:'ease-out'});
 }finally{animating=false;}
}

function complete() {
 const current=session,more=current.queue.length>0;
 const checkpoint=current.checkpoint;
 $('#main').innerHTML=`<section class="review review-summary">
 <div class="reviewtop"><button class="text" id="exitStudy">退出</button><span>${current.done} / ${current.initial}</span></div>
 <h1>${checkpoint.length?'词汇回顾':'本轮学习完成'}</h1>
 ${checkpoint.length?`<p class="muted">点单词查看释义</p><div class="checkpoint-list">${checkpoint.map(word=>`<details><summary>${esc(word.word)}</summary><p>${esc(word.meaning)}</p></details>`).join('')}</div>`:'<p class="muted">本轮没有需要回顾的词。</p>'}
 <div class="studycontrols"><button class="nextword" id="finish">${more?'继续学习':'完成'}</button></div></section>`;
 $('#exitStudy').onclick=exitReview;
 $('#finish').onclick=()=>{if(more){current.checkpoint=[];renderReview();}else exitReview();};
}

function startDictation(deckId) {
 const deck=data.decks.find(item=>item.id===deckId);
 const queue=deck.words.filter(word=>!word.suspended && word.meaning);
 if(!queue.length){toast('暂无可默写的词或短语');return;}
 dictation={deckId,queue,index:0,hints:0,correct:0,missed:[],usedHint:false};
 renderDictation();
}

function renderDictation() {
 view='dictation';nav();
 const state=dictation;
 const word=state.queue[state.index];
 const main=$('#main');
 if(!word){
  main.innerHTML=`<section class="dictation-card"><h1>默写完成</h1><p>独立答对 ${state.correct} / ${state.queue.length} 项</p>
  <div class="quick-actions">${state.missed.length?'<button class="primary" id="retryDictation">重练未独立答对的词</button>':''}
  <button class="secondary" id="leaveDictation">返回资料</button></div></section>`;
  if($('#retryDictation')) $('#retryDictation').onclick=()=>{
   dictation={...state,queue:state.missed,index:0,hints:0,correct:0,missed:[],usedHint:false};
   renderDictation();
  };
  $('#leaveDictation').onclick=()=>deckView(state.deckId);
  return;
 }
 main.innerHTML=`<section class="dictation-card"><button class="text" id="leaveDictation">返回资料</button>
 <div class="topline"><h1>翻译默写</h1><span>${state.index+1} / ${state.queue.length}</span></div>
 <p class="dictation-clue">${esc(word.meaning)}</p>
 <form id="dictationForm"><label>英文答案<input id="dictationInput" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文单词或短语"></label>
 <div class="quick-actions"><button class="primary" id="checkDictation">检查答案</button><button type="button" class="secondary" id="dictationHint">给我提示</button><button type="button" class="text" id="dictationShow">看答案</button></div></form>
 <p id="hintText" class="dictation-hint" aria-live="polite"></p><div id="dictationResult" aria-live="polite"></div></section>`;
 $('#leaveDictation').onclick=()=>deckView(state.deckId);
 const alternatives=Array.isArray(word.alternatives)?word.alternatives.filter(answer=>typeof answer==='string'):[];
 const accepted=[word.word,...alternatives];
 function check(show) {
  if($('#dictationForm').hidden)return;
  const input=$('#dictationInput').value;
  if(!show&&!spellTokens(input).length){$('#dictationResult').textContent='先输入英文答案。';return;}
  const matched=!show && spellingMatches(input,accepted);
  if(matched&&!state.usedHint) state.correct++;
  else state.missed.push(word);
  $('#dictationForm').hidden=true;
  $('#dictationResult').innerHTML=`<div class="note-section"><h3>${matched?(state.usedHint?'借助提示答对':'答对了'):'参考答案'}</h3>
  ${input&&!matched?`<p>你的答案　${esc(input)}</p>`:''}<p class="reference-answer">${esc(word.word)}</p>
  ${alternatives.length?`<p>也可写　${esc(alternatives.join(' / '))}</p>`:''}${word.distinctions?`<p>${esc(word.distinctions)}</p>`:''}</div>
  <button class="primary" id="nextDictation">下一项</button>`;
  $('#nextDictation').onclick=()=>{state.index++;state.hints=0;state.usedHint=false;renderDictation();};
 }
 $('#dictationForm').onsubmit=event=>{event.preventDefault();check(false);};
 $('#dictationShow').onclick=()=>check(true);
 $('#dictationHint').onclick=()=>{
  const max=Math.min(3,Math.max(0,spellTokens(word.word).length-1));
  $('#hintText').textContent=spellingHint(word.word,state.hints);
  state.usedHint=true;
  if(state.hints===max) $('#dictationHint').disabled=true;
  else state.hints++;
 };
}



function speak(text){
 if(!englishVoice){toast('此设备没有可用的英语语音');return;}
 speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(text);u.voice=englishVoice;u.lang=englishVoice.lang;u.rate=.88;
 const b=$('#speakWord');u.onstart=()=>b?.classList.add('is-speaking');u.onend=()=>b?.classList.remove('is-speaking');u.onerror=()=>{b?.classList.remove('is-speaking');toast('朗读失败，请检查系统英语语音');};speechSynthesis.speak(u);
}
document.addEventListener('keydown',e=>{if(view!=='review'||!session||!session.queue.length||$('dialog[open]')||/INPUT|TEXTAREA|BUTTON/.test(e.target.tagName))return;if(e.code==='Space'&&!session.revealed){e.preventDefault();session.hint?reveal('again'):showHint();}if(e.key==='1'&&!session.revealed)reveal('again');if(e.key==='2'&&!session.revealed)reveal(session.hint?'hard':'good');if(e.key==='Enter'&&session.revealed)nextWord();});
setInterval(()=>{if($('#studyTime')&&session)$('#studyTime').innerHTML=`${Math.floor((Date.now()-session.start)/60000)}<small> min</small>`;},15000);
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{session=null;({home,library,favorites})[b.dataset.view]();});$('.brand').onclick=e=>{e.preventDefault();session=null;home();};$('#importSide').onclick=()=>openImport();
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());function openSettings(){syncFields();$('#apiKey').value=apiKey;$('#model').value=model;$('#settingsStatus').textContent='';$('#settingsDialog').showModal();}
$('#settings').onclick=openSettings;
$('#saveSettings').onclick=()=>{const next={key:$('#apiKey').value.trim(),model:$('#model').value.trim()||'deepseek-flash'};try{saveApiSettings(localStorage,next);apiKey=next.key;model=next.model;$('#apiKey').value='';$('#settingsDialog').close();toast(apiKey?'设置已保存':'API Key 已清除');}catch{$('#settingsStatus').textContent='浏览器保存失败，请检查浏览器存储设置后重试。';}};
$('#clearApiKey').onclick=()=>{try{saveApiSettings(localStorage,{key:'',model});apiKey='';$('#apiKey').value='';$('#settingsStatus').textContent='API Key 已清除';}catch{$('#settingsStatus').textContent='清除失败，请重试。';}};
$('#backup').onclick=()=>{const blob=new Blob([JSON.stringify({...data,version:1},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`页词备份-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
$('#restore').onchange=async event=>{
 try{
  const file=event.target.files[0];
  if(!file)return;
  if(file.size>10e6)throw Error('备份文件过大，请选择 10 MB 以内的文件。');
  const backup=JSON.parse(await file.text());
  const merged=mergeLearning(backup,data);
  if(persist(merged)){toast('备份已合并');library();}
 }catch(error){toast(error.message||'恢复失败，请检查文件。');}
 finally{event.target.value='';}
};
let syncConfig=null, syncTimer, syncing=false, syncAgain=false;
try{syncConfig=syncSettings(localStorage);}catch{}
function scheduleSync() {
 if(!syncConfig)return;
 clearTimeout(syncTimer);
 syncTimer=setTimeout(()=>runSync(),2400);
}

function syncMessage(message) {
 $('#syncStatus').textContent=message;
}

async function runSync(candidate=syncConfig, connecting=false) {
 if(!candidate)return;
 if(syncing){if(connecting)syncMessage('同步进行中，请稍后再试。');else syncAgain=true;return;}
 syncing=true;
 syncMessage('正在同步…');
 try{
  const merged=await syncLearning(candidate,()=>data);
  if(!connecting && syncConfig!==candidate)return;
  const next=mergeLearning(merged,data);
  if(JSON.stringify(next)!==JSON.stringify(data)){
   if(!persist(next,false))throw Error('同步成功，但当前设备保存失败。');
   if(view==='home'&&!$('dialog[open]'))home();
  }
  if(connecting){storeSyncSettings(localStorage,candidate);syncConfig=candidate;syncFields();}
  syncMessage('已同步 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}));
  if(connecting)toast('手机与平板同步已开启');
 }catch(error){syncMessage(error.message==='Failed to fetch'?'无法连接 GitHub，稍后会重试。':error.message);}
 finally{syncing=false;if(syncAgain){syncAgain=false;scheduleSync();}}
}

function syncFields() {
 $('#syncRepo').value=syncConfig?.repository||'zovira82/yedu-learning-sync';
 $('#syncToken').value='';
 $('#syncToken').placeholder=syncConfig?'已保存，留空会沿用':'仅授权上面这个仓库';
 $('#runSync').disabled=!syncConfig;
 $('#disconnectSync').hidden=!syncConfig;
}

$('#connectSync').onclick=()=>{
 const repository=$('#syncRepo').value.trim();
 const token=$('#syncToken').value.trim()||(syncConfig?.repository===repository?syncConfig.token:'');
 runSync({repository,token},true);
};
$('#runSync').onclick=()=>runSync();
$('#disconnectSync').onclick=()=>{
 if(syncing){syncMessage('请等待当前同步结束。');return;}
 try{storeSyncSettings(localStorage,null);syncConfig=null;clearTimeout(syncTimer);syncFields();syncMessage('已断开，学习数据仍保存在当前设备。');}
 catch{syncMessage('无法更新本地设置，请重试。');}
};
window.addEventListener('focus',()=>runSync());
window.addEventListener('online',()=>runSync());
document.addEventListener('visibilitychange',()=>{if(!document.hidden)runSync();});
setInterval(()=>{if(!document.hidden)runSync();},60000);



window.addEventListener('storage',e=>{if(e.key===KEY){toast('词本已在其他窗口更新，已重新载入');try{data=JSON.parse(e.newValue)||{decks:[],history:[]};session=null;home();}catch{toast('其他窗口的数据无法读取，请刷新检查。');}}});
if(location.hostname.endsWith('.github.io'))$('#keyUsage').textContent='Key 与模型设置保存在当前浏览器，刷新后自动恢复。Key 仅直接发送到 api.deepseek.com，不写入词本、备份或 GitHub。';
home();
if(syncConfig)runSync();

$('#settingsBackup').onclick=()=>$('#backup').click();
$('#settingsRestore').onclick=()=>$('#restore').click();
