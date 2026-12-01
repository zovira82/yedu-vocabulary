import {TOPICS,PARTS,WORD_DETAILS,BASIC_WORDS,lookupForms,examTitle,topicOf,splitImport,doubaoPrompt,noteSections,spellTokens,spellingMatches,spellingSlots,startQueue,advanceQueue,hasCheckpoint} from './study-data.js?v=20261201-dictation-nav';
import {syncSettings,storeSyncSettings,mergeLearning,syncLearning} from './sync.js?v=20261201-dictation-nav';
import {loadApiSettings,saveApiSettings} from './settings.js';
import {organizeDirect} from './ai.js?v=20261201-dictation-nav';
import {parseText,normalizeWords,schedule,recognize} from './core.js?v=20261201-dictation-nav';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const speakerIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m11 5-5 4H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
let englishVoice=null;
function updateVoice(){englishVoice=window.speechSynthesis?.getVoices().find(v=>/^en(?:[-_]|$)/i.test(v.lang))||null;document.querySelectorAll('.speak,#speakExample').forEach(b=>b.hidden=!englishVoice);}
if('speechSynthesis' in window){updateVoice();speechSynthesis.addEventListener('voiceschanged',updateVoice);}
const KEY='yedu-v1';let data={decks:[],history:[]},apiKey='',model='deepseek-flash',view='home',activeTopic='reading',dictation=null,draft=[],session=null,animating=false;
let restoringRoute=false,renderedRoute=null;
const initialRoute=history.state?.yedu?history.state.route:{page:'home'};
if(!history.state?.yedu)history.replaceState({yedu:true,route:{page:'home'},depth:0},'','#home');
history.scrollRestoration='manual';
function rememberRoute(route) {
 renderedRoute=route;
 if(restoringRoute)return;
 const previous=history.state;
 if(JSON.stringify(previous?.route)===JSON.stringify(route))return;
 history.replaceState({...previous,scroll:window.scrollY},'');
 const replacing=!!previous?.overlay || (previous?.route?.page===route.page && (route.page==='library'||route.page==='deck'&&previous.route.id===route.id));
 const hash='#'+new URLSearchParams(route).toString();
 history[replacing?'replaceState':'pushState']({yedu:true,route,depth:replacing?previous.depth:(previous?.depth||0)+1},'',hash);
 window.scrollTo(0,0);
}
function goBack(fallback=home){if(history.state?.yedu&&history.state.depth>0)history.back();else fallback();}
function showAppDialog(dialog) {
 const token=crypto.randomUUID();dialog.dataset.historyToken=token;
 history.replaceState({...history.state,scroll:window.scrollY},'');
 history.pushState({...history.state,depth:(history.state?.depth||0)+1,overlay:token},'');
 dialog.addEventListener('close',()=>{if(!restoringRoute&&history.state?.overlay===token)history.back();},{once:true});
 dialog.showModal();
}
function restoreRoute(route) {
 switch(route?.page){
  case 'library':return library(route.topic,route.reviewing,route.material);
  case 'deck':return deckView(route.id,route.tab);
  case 'favorites':return favorites();
  case 'review':
   if(session){view='review';nav();return renderReview();}
   return startStudy(route.id,route.mode);
  case 'dictation':
   if(dictation?.deckId===route.id)return renderDictation();
   return startDictation(route.id);
  default:return home();
 }
}
window.addEventListener('popstate',event=>{
 if(!event.state?.yedu)return;
 const state=event.state;
 restoringRoute=true;
 const dialogs=[...document.querySelectorAll('dialog[open]')];
 const keep=state.overlay?dialogs.findIndex(dialog=>dialog.dataset.historyToken===state.overlay):-1;
 for(const dialog of dialogs.slice(keep+1).reverse())dialog.close();
 if(keep<0){
  if(state.overlay)history.replaceState({...state,overlay:undefined},'');
  if(state.route?.page!=='review')session=null;
  const preservePractice=JSON.stringify(state.route)===JSON.stringify(renderedRoute)&&['review','dictation'].includes(state.route?.page);
  if(!preservePractice)restoreRoute(state.route);
  requestAnimationFrame(()=>window.scrollTo(0,state.scroll||0));
 }
 restoringRoute=false;
});
try{const saved=loadApiSettings(localStorage);apiKey=saved.key;model=saved.model;}catch{toast('API 设置读取失败，请重新保存设置。');}
try{const saved=localStorage.getItem(KEY);if(saved){const d=JSON.parse(saved);if(!Array.isArray(d.decks)||!Array.isArray(d.history))throw Error();data=d;}}catch{toast('学习数据读取失败。原数据未覆盖，请先导出备份。');}
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),4000);}
function persist(next,sync=true){try{localStorage.setItem(KEY,JSON.stringify(next));data=next;if(sync)scheduleSync();return true;}catch{toast('浏览器保存失败，请先导出备份或释放存储空间。');return false;}}
function allWords(includeSentences=false){return data.decks.flatMap(d=>d.words.filter(w=>includeSentences||w.kind!=='sentence').map(w=>({...w,deckId:d.id,deckTitle:d.title})));}
function today(){return new Date().toLocaleDateString('sv-SE');}
function dueWords(){return allWords().filter(w=>!w.suspended&&(!w.due||w.due<=Date.now()));}
function nav(){document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#deckcount').textContent=data.decks.length;document.body.classList.toggle('studying',view==='review');$('#main').classList.toggle('home-page',view==='home');}
function importMenu(){return `<details class="import-menu"><summary>＋ 导入</summary><div>
 <button data-import-kind="words" aria-label="导入真题词表"><strong>真题词表</strong><small>按试卷与题型整理</small></button>
 <button data-import-kind="other" aria-label="导入其他词汇"><strong>其他词汇</strong><small>文章、课程与重点词积累</small></button>
 <button data-import-kind="notes" aria-label="导入课堂笔记"><strong>课堂笔记</strong><small>方法、例子与解析</small></button></div></details>`;}
function card(deck) {
 const topic=topicOf(deck),count=deck.words.filter(w=>w.kind!=='sentence').length,sentences=deck.words.filter(w=>w.kind==='sentence').length;
 const title=deck.exam&&topic!=='other'?`${deck.exam.year}年${Number(deck.exam.month)}月 · 第${deck.exam.paper}套`:deck.title;
 const noteOnly=!deck.words.length;
 return `<button class="material-row ${noteOnly?'is-note':''}" ${noteOnly?'data-note':'data-deck'}="${esc(deck.id)}">
 <span class="material-symbol" aria-hidden="true"><svg viewBox="0 0 24 28">${noteOnly?'<path d="M5 2h10l5 5v19H5Z"/><path d="M14 2v6h6M9 13h7m-7 4h7m-7 4h4"/>':'<path d="M5 3h14v23H5c-3 0-3-4 0-4h14M5 3c-3 0-3 4 0 4h14M5 7v15"/><path d="M9 11h6m-6 4h4"/>'}</svg></span>
 <span class="material-copy"><strong>${esc(title)}</strong><span class="material-meta">${esc(TOPICS[topic])}${deck.exam?.part&&topic!=='other'?` / ${esc(deck.exam.part)}`:''}${count?` · ${count} 词语`:''}${sentences?` · ${sentences} 整句`:''}</span>
 <span class="material-tags">${count||sentences?`<span class="tag material-words">${topic==='translation'?'词句练习':'单词书'}</span>`:''}${deck.note?'<span class="tag material-notes">技巧笔记</span>':''}</span></span><span class="row-chevron" aria-hidden="true">›</span></button>`;
}

function home() {
 rememberRoute({page:'home'});
 view = 'home'; nav();
 const due = dueWords();
 const learned = new Set(data.history.filter(event => event.date === today() && event.completed).map(event => event.wordId)).size;
 $('#main').innerHTML = `<div class="sectionhead home-heading"><div><h1>六级学习</h1><span class="home-date">${new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric'})}</span></div>${importMenu()}</div>
 <section class="studyhero" aria-label="今日任务"><div class="stats">
 <div class="stat"><strong>${due.filter(w=>!w.reviews).length}</strong><span>待学新词</span></div>
 <div class="stat"><strong>${due.filter(w=>w.reviews).length}</strong><span>到期复习</span></div>
 <div class="stat"><strong>${learned}</strong><span>今日完成</span></div></div>
 <div class="quick-actions"><button class="primary" id="startToday" ${due.length?'':'disabled'}>开始学习</button>
 <button class="text" id="quickReview">随时复习 ›</button></div></section>
 <h2>按题型学习</h2>
 <div class="topic-grid">${Object.entries(TOPICS).filter(([key])=>key!=='other').map(([key,label])=>`<button class="topic-card" data-topic="${key}"><strong>${label}</strong><span>${data.decks.filter(deck=>topicOf(deck)===key).length} 份资料</span></button>`).join('')}</div>
 <button class="other-entry" data-topic="other"><span><strong>其他词汇</strong><small>文章、课程和日常积累</small></span><span class="row-chevron" aria-hidden="true">›</span></button>
 <div class="sectionhead"><h2>最近资料</h2><button class="text" id="allMaterials">全部资料 ›</button></div>
 ${data.decks.length ? `<div class="deckgrid">${data.decks.slice(-4).reverse().map(card).join('')}</div>` : '<p class="muted">暂无资料。导入一套真题的词汇或笔记即可开始。</p><button class="secondary" id="demo">体验背词</button>'}`;
 $('#startToday').onclick=()=>startStudy();
 $('#quickReview').onclick=()=>library(activeTopic,true);
 $('#allMaterials').onclick=()=>library(activeTopic);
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
 rememberRoute({page:'library',topic,reviewing,material});
 activeTopic = topic;
 view = 'library'; nav();
 $('#main').innerHTML = `<button class="text back" id="pageBack">‹ 返回</button><div class="sectionhead"><h1>${reviewing?'随时复习':'题型资料'}</h1>${importMenu()}</div>
 ${reviewing?'<div class="quick-actions"><button class="secondary" id="allReview">复习全部词汇</button><button class="secondary" id="favoriteReview">收藏词</button></div>':''}
 <div class="topic-tabs" aria-label="题型">${Object.entries(TOPICS).map(([key,label])=>`<button data-topic="${key}" aria-pressed="${key===topic}">${label}</button>`).join('')}</div>
 ${reviewing?'':`<div class="topic-tabs material-filters" aria-label="按资料筛选">${Object.entries({all:'全部资料',words:'单词书',notes:'技巧笔记'}).map(([key,label])=>`<button data-material="${key}" aria-pressed="${key===material}">${label}</button>`).join('')}</div>`}
 <input class="search" id="search" aria-label="搜索试卷" placeholder="搜索年份、套卷或题型">
 <div class="deckgrid" id="decklist"></div>`;
 const render=()=>{
  const query=$('#search').value.trim().toLowerCase();
  const decks=data.decks.filter(deck=>topicOf(deck)===topic && deck.title.toLowerCase().includes(query) &&
   (reviewing?deck.words.some(word=>!word.suspended&&word.kind!=='sentence'):material==='all'||(material==='words'?deck.words.length:deck.note)));
  $('#decklist').innerHTML=decks.reverse().map(deck=>reviewing
   ? `<article class="deck"><h3>${esc(deck.title)}</h3><p>${deck.words.filter(word=>!word.suspended&&word.kind!=='sentence').length} 个可复习词</p><button class="text" data-manual="${esc(deck.id)}">复习整本</button></article>`
   : card(deck)).join('') || '<p class="muted">暂无资料。</p>';
  bindDecks();
  document.querySelectorAll('[data-manual]').forEach(button=>button.onclick=()=>startStudy(button.dataset.manual,'manual'));
 };
 $('#search').oninput=render;
 $('#pageBack').onclick=()=>goBack();
 document.querySelectorAll('[data-material]').forEach(button=>button.onclick=()=>library(topic,false,button.dataset.material));
 if(reviewing){$('#allReview').onclick=()=>startStudy(null,'manual');$('#favoriteReview').onclick=favorites;}
 document.querySelectorAll('[data-topic]').forEach(button=>button.onclick=()=>library(button.dataset.topic,reviewing,material));
 render();
}

function noteHtml(source, indexed = false) {
 const inline=text=>lookupHtml(text).replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`\n]+)`/g,'<code>$1</code>');
 return noteSections(source).map(({title,lines},index)=>{
  let callout=false;
  const close=()=>{if(!callout)return '';callout=false;return '</div>';};
  const body=lines.map(line=>{
   const heading=line.match(/^#{1,6}\s+(.+)/);
   if(heading)return `${close()}<h4>${inline(heading[1])}</h4>`;
   const bullet=line.match(/^\s*(?:[-*•]|\d+[.)、])\s+(.+)/);
   const labeled=line.match(/^\s*(?:\*\*)?(例题 \/ 例句|中文原句|英文结构|中文用途|练习|例题|例句|示例|题目|解析|建议译文|参考译文|参考答案)(?:\*\*)?(?:\s*[:：]\s*|\s+)(.*)$/);
   if(labeled){const end=close();callout=true;return `${end}<div class="note-callout ${/解析|译文|答案/.test(labeled[1])?'note-explanation':''}"><strong>${labeled[1]}</strong>${labeled[2]?`<p>${inline(labeled[2])}</p>`:''}`;}
   if(!line.trim())return close();
   return bullet?`<div class="note-bullet">${inline(bullet[1])}</div>`:line.trim()?`<p>${inline(line)}</p>`:'';
  }).join('')+close();
  return `<section class="note-section" ${indexed?`id="note-section-${index}" tabindex="-1"`:''}>${title?`<h3>${inline(title)}</h3>`:''}${body}</section>`;
 }).join('');
}

function lookupHtml(text) {
 return String(text??'').split(/([a-zA-Z]+(?:['’\-][a-zA-Z]+)*)/g).map((part,index)=>
  index%2&&!BASIC_WORDS.has(part.toLowerCase())?`<button class="lookup-word" data-lookup="${esc(part)}">${esc(part)}</button>`:esc(part)).join('');
}
const lookupCache=new Map();
async function requestWords(text) {
 if(location.hostname.endsWith('.github.io'))return organizeDirect({text,key:apiKey,model});
 const response=await fetch('/api/organize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,key:apiKey,model}),signal:AbortSignal.timeout(120000)});
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'查询失败，请重试。');
 return result;
}
async function openLookup(term,wordId,deckId) {
 if(spellTokens(term).every(word=>BASIC_WORDS.has(word)))return;
 if(view==='review'&&session&&!session.revealed)session.hint=true;
 const candidates=lookupForms(term);
 const pool=allWords(true);
 let found=pool.find(word=>word.id===wordId&&word.deckId===deckId) || pool.find(word=>word.word.toLowerCase()===term.toLowerCase()&&word.deckId===history.state?.route?.id);
 for(const candidate of candidates)if(!found)found=pool.find(word=>word.word.toLowerCase()===candidate);
 found ||= lookupCache.get(term.toLowerCase());
 const dialog=document.createElement('dialog');dialog.className='lookup-dialog';
 dialog.innerHTML=`<div class="dialoghead"><h2>${esc(term)}</h2><button class="icon" aria-label="关闭释义">×</button></div><div class="lookup-body" aria-live="polite"></div>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();showAppDialog(dialog);
 const body=dialog.querySelector('.lookup-body');
 const render=()=>{
  if(!dialog.open)return;
  body.innerHTML=`${found.word.toLowerCase()!==term.toLowerCase()?`<p class="muted">词形：${esc(found.word)}</p>`:''}<p class="lookup-origin">${found.deckTitle?esc(found.deckTitle):'DeepSeek 释义'}</p><p class="meaning">${lookupHtml(found.meaning)}</p>
  ${found.example?`<div class="examplebox"><p>${lookupHtml(found.example)}</p><small>${lookupHtml(found.translation)}</small></div>`:''}
  ${detailsHtml(found)}<div class="quick-actions"><button class="primary" data-lookup-star>${found.starred?'已收藏':'加入收藏'}</button>${found.id?'<button class="secondary" data-lookup-edit>编辑词条</button>':''}</div>`;
  body.querySelector('[data-lookup-star]').onclick=()=>{
   const next=structuredClone(data);let deck=next.decks.find(item=>item.id===found.deckId);
   if(!deck){deck=next.decks.find(item=>item.id==='lookup-collection');if(!deck){deck={id:'lookup-collection',title:'查词收藏',exam:{topic:'other',title:'查词收藏'},createdAt:Date.now(),words:[]};next.decks.push(deck);}}
   let item=deck.words.find(word=>word.id===found.id||word.word.toLowerCase()===found.word.toLowerCase());
   if(!item){item={...found,id:'lookup:'+crypto.randomUUID(),reviews:0,due:0,contentAt:Date.now()};delete item.deckId;delete item.deckTitle;deck.words.push(item);}
   item.starred=!item.starred;item.favoriteAt=Date.now();
   if(persist(next)){found={...item,deckId:deck.id,deckTitle:deck.title};render();}
  };
  const edit=body.querySelector('[data-lookup-edit]');
  if(edit)edit.onclick=()=>editWord(found.deckId,found.id,()=>{found=allWords(true).find(word=>word.id===found.id&&word.deckId===found.deckId);render();});
 };
 if(found){render();return;}
 const query=async()=>{
  body.innerHTML='<p class="muted">正在查询释义…</p>';
  try{
   const result=await requestWords(term);
   found=normalizeWords(result.words)[0];lookupCache.set(term.toLowerCase(),found);render();
  }catch(error){if(!dialog.open)return;body.innerHTML=`<p class="error">${esc(error.message)}</p><button class="secondary" data-lookup-retry>重试</button>`;body.querySelector('button').onclick=query;}
 };
 if(apiKey)await query();
 else{body.innerHTML='<p class="muted">词库中没有这个词。连接 DeepSeek 后可查询释义。</p><button class="secondary" data-lookup-settings>设置 DeepSeek</button>';body.querySelector('button').onclick=openSettings;}
}
document.addEventListener('click',event=>{
 const importing=event.target.closest('[data-import-kind]');
 if(importing){
  importing.closest('details').open=false;
  const kind=importing.dataset.importKind;
  openImport({topic:kind==='other'?'other':activeTopic==='other'&&kind==='words'?'reading':activeTopic},null,kind==='notes'?'notes':'words');
 }
 document.querySelectorAll('.import-menu[open],.deck-more[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});
 const button=event.target.closest('[data-lookup]');
 if(button){event.stopPropagation();openLookup(button.dataset.lookup,button.dataset.wordId,button.dataset.deckId);}
});

function deckView(id, tab = 'words') {
 const deck = data.decks.find(item=>item.id===id);
 if (!deck) return library();
 if (!deck.words.length) tab='notes';
 rememberRoute({page:'deck',id,tab});
 activeTopic=topicOf(deck); view='library'; nav();
 const available = deck.words.filter(word=>!word.suspended&&word.kind!=='sentence').length;
 const practiceAvailable=deck.words.some(word=>!word.suspended);
 $('#main').innerHTML = `<button class="text back" id="backLibrary">‹ 返回</button>
 <h1>${esc(deck.title)}</h1>
 <div class="deck-actions">
 ${available && tab==='words' ? `<button class="${activeTopic==='translation'?'secondary':'primary'}" id="deckStudy">背单词</button>` : ''}
 ${activeTopic==='translation'&&practiceAvailable&&tab==='words'?'<button class="primary" id="deckDictation">开始默写</button>':''}
 <details class="deck-more"><summary>更多 ···</summary><div>
 ${available?'<button id="deckReview">随时复习</button>':''}
 <button id="extendDeck">${deck.exam?'补充词表':'调整资料分类'}</button>
 ${deck.exam?'<button id="extendNote">补充笔记</button>':''}</div></details></div>
 <div class="topic-tabs" aria-label="资料类型">${deck.words.length?`<button id="wordTab" aria-pressed="${tab==='words'}">${activeTopic==='translation'?'词句练习':'单词书'} (${deck.words.length})</button>`: ''}<button id="noteTab" aria-pressed="${tab==='notes'}">技巧笔记</button></div>
 ${tab==='notes' ? `<div class="note-toolbar">${deck.note?`<details class="note-outline"><summary>笔记目录</summary><div>${noteSections(deck.note).map((section,index)=>`<button class="text" data-note-jump="${index}">${esc(section.title||'正文')}</button>`).join('')}</div></details>`:'<span class="muted">暂无笔记</span>'}<button class="text" id="editNote">${deck.note?'编辑笔记':'添加笔记'}</button></div>
 ${deck.note ? `<div class="note-stack note-document">${noteHtml(deck.note,true)}</div>`:'<p class="muted">粘贴课堂方法、例子和解析，保存后可在这里查看。</p>'}`
 : '<input id="wordSearch" class="search" placeholder="搜索单词或释义" aria-label="搜索单词或释义"><div class="plainlist tablewrap"><table><thead><tr><th>单词</th><th>释义</th><th>状态</th></tr></thead><tbody id="wordRows"></tbody></table></div>'}`;
 $('#backLibrary').onclick=()=>goBack(()=>library(activeTopic));
 $('#extendDeck').onclick=()=>{ $('.deck-more').open=false;openImport(deck.exam || {topic:activeTopic}, deck.exam ? null : deck.id);};
 if($('#extendNote')) $('#extendNote').onclick=()=>{$('.deck-more').open=false;openImport(deck.exam,null,'notes');};
 if($('#wordTab')) $('#wordTab').onclick=()=>deckView(id,'words');
 $('#noteTab').onclick=()=>deckView(id,'notes');
 if($('#deckStudy')) $('#deckStudy').onclick=()=>startStudy(id,'book');
 if($('#deckReview')) $('#deckReview').onclick=()=>startStudy(id,'manual');
 if($('#deckDictation')) $('#deckDictation').onclick=()=>startDictation(id);
 if($('#editNote')) $('#editNote').onclick=()=>editNote(id);
 document.querySelectorAll('[data-note-jump]').forEach(button=>button.onclick=()=>{
  $('.note-outline').open=false;
  const section=$('#note-section-'+button.dataset.noteJump);
  section.focus({preventScroll:true});section.scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});
 });
 if(!$('#wordRows'))return;
 const render=()=>{
  const query=$('#wordSearch').value.toLowerCase();
  let source='';
  $('#wordRows').innerHTML=deck.words.filter(word=>(word.word+word.meaning+(word.source||'')).toLowerCase().includes(query)).map(word=>{
   const group=word.source&&word.source!==source?`<tr class="source-row"><td colspan="3">${word.sourceIndex?`第 ${word.sourceIndex} 句　`:''}${esc(word.source)}</td></tr>`:'';
   source=word.source;
   return `${group}<tr class="wordrow"><td><button class="text" data-lookup="${esc(word.word)}" data-word-id="${esc(word.id)}" data-deck-id="${esc(id)}">${esc(word.word)}</button>${word.kind==='sentence'?'<small class="kind-label">整句</small>':''}</td><td>${lookupHtml(word.meaning)}</td><td>${word.starred?'★ ':''}${word.kind==='sentence'?'默写练习':word.suspended?'太简单':!word.reviews?'未学习':word.due<=Date.now()?'待复习':'已安排复习'}</td></tr>`;
  }).join('');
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
 showAppDialog(dialog);
}

function favorites() {
 rememberRoute({page:'favorites'});
 view='favorites'; nav();
 const words=allWords().filter(word=>word.starred);
 $('#main').innerHTML=`<button class="text back" id="pageBack">‹ 返回</button><div class="sectionhead"><h1>收藏词</h1><button class="primary" id="studyFavorites" ${words.some(word=>!word.suspended)?'':'disabled'}>复习收藏词</button></div>
 ${words.length?`<div class="favorite-list">${words.map(word=>`<article class="note-section"><div><strong><button class="lookup-word" data-lookup="${esc(word.word)}" data-word-id="${esc(word.id)}" data-deck-id="${esc(word.deckId)}">${esc(word.word)}</button></strong><p>${esc(word.deckTitle)}${word.suspended?' · 已暂停':''}</p><details><summary>查看释义</summary><p>${esc(word.meaning)}</p></details></div><button class="text" data-unstar="${esc(word.id)}" data-origin="${esc(word.deckId)}">取消收藏</button></article>`).join('')}</div>`:'<p class="muted">背词时点 ☆，收藏的单词会集中显示在这里。</p>'}`;
 $('#studyFavorites').onclick=()=>startStudy(null,'favorites');
 $('#pageBack').onclick=()=>goBack();
 document.querySelectorAll('[data-unstar]').forEach(button=>button.onclick=()=>{
  const next=structuredClone(data);
  const word=next.decks.find(deck=>deck.id===button.dataset.origin).words.find(item=>item.id===button.dataset.unstar);
  word.starred=false; word.favoriteAt=Date.now();
  if(persist(next)) favorites();
 });
}



function editWord(deckId,id,onSaved=()=>deckView(deckId)){const w=data.decks.find(d=>d.id===deckId).words.find(w=>w.id===id);const dialog=document.createElement('dialog');dialog.innerHTML=`<div class="dialoghead"><h2>编辑 ${esc(w.word)}</h2><button class="icon" aria-label="关闭">×</button></div>${[['meaning','本篇释义'],['phonetic','音标'],['example','阅读原句'],['translation','原句翻译'],...Object.entries(WORD_DETAILS)].map(([k,label])=>`<label>${label}<textarea data-field="${k}" rows="2">${esc(w[k])}</textarea></label>`).join('')}<label><input id="suspended" type="checkbox" ${w.suspended?'checked':''} style="width:auto"> 标为太简单（暂停复习）</label><button class="primary full" id="saveWord">保存修改</button>`;document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('#saveWord').onclick=()=>{const values={};dialog.querySelectorAll('[data-field]').forEach(i=>values[i.dataset.field]=i.value.slice(0,3000));const next=structuredClone(data);const item=next.decks.find(d=>d.id===deckId).words.find(w=>w.id===id);Object.assign(item,values,{contentAt:Date.now()});const suspended=dialog.querySelector('#suspended').checked;if(suspended!==!!item.suspended){item.suspended=suspended;item.suspensionAt=Date.now();}if(persist(next)){dialog.close();onSaved();}};showAppDialog(dialog);}
const year = new Date().getFullYear();
$('#examYear').innerHTML=Array.from({length:year-2005},(_,index)=>`<option>${year-index}</option>`).join('');
$('#examMonth').value=new Date().getMonth() + 1 >= 12 ? '12' : '6';
$('#examTopic').innerHTML=Object.entries(TOPICS).map(([key,label])=>`<option value="${key}">${label}</option>`).join('');
let draftNote='', parsedSource='', importTarget=null, importMode='words';
const examFields=['year','month','paper','topic','part'];

function selectedExam() {
 const exam=Object.fromEntries(examFields.map(field=>[field,$('#exam'+field[0].toUpperCase()+field.slice(1)).value]));
 if(exam.topic==='other')exam.title=$('#customTitle').value.trim()||'其他词汇 · '+today();
 return exam;
}

function refreshExam(part) {
 if(part !== undefined) {
  const parts=PARTS[$('#examTopic').value];
  $('#examPart').innerHTML=parts.map(label=>`<option>${label}</option>`).join('');
  if(parts.includes(part)) $('#examPart').value=part;
 }
 $('#examTitle').textContent=examTitle(selectedExam());
 const custom=$('#examTopic').value==='other';
 for(const field of ['Year','Month','Paper','Part'])$('#exam'+field).closest('label').hidden=custom;
 $('#customTitleField').hidden=!custom;
 $('.exam-fields').classList.toggle('custom-fields',custom);
 $('#promptPurpose').textContent=$('#examTopic').value==='translation'?'逐句整理词、短语与整句，覆盖整篇翻译。课堂方法请单独导入笔记。':'提取重点词汇、短例句和助记。课程技巧请单独导入笔记。';
 if(!$('#noteSample').hidden) renderNoteSample();
}

$('#examTopic').onchange=()=>refreshExam('');
 $('#customTitle').oninput=()=>refreshExam();
for(const field of ['Year','Month','Paper','Part']) $('#exam'+field).onchange=()=>refreshExam();

function openImport(exam = {}, target = null, mode = 'words') {
 if($('#aiParse').disabled) return;
 importTarget=target;
 importMode=mode;
 const notesOnly=mode==='notes';
 $('#importDialog').classList.toggle('note-only',notesOnly);
 $('#importHeading').textContent=notesOnly?'导入笔记':'导入词表';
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
 $('#customTitle').value=exam.title||'';
 refreshExam(exam.part || '');
 $('#parse').textContent=target?'确认归档':'直接解析词表';
 showAppDialog($('#importDialog'));
}

function preview(rows) {
 draft=rows;
 const notes=[draftNote,$('#rawNote').value.trim()].filter(Boolean).join('\n\n');
 $('#confirmImport').hidden=!(draft.length || notes || importTarget);
 $('#preview').innerHTML=`<div class="previewcount"><h3>检查导入资料</h3><small>${rows.length} 项${rows.some(w=>w.kind==='sentence')?` · ${rows.filter(w=>w.kind==='sentence').length} 个整句`:''}${notes?' · 含笔记':''}</small></div>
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
   const existing=deck.words.find(item=>item.word.toLowerCase()===word.word.toLowerCase()&&(item.source||'')===(word.source||''))
    || deck.words.find(item=>item.word.toLowerCase()===word.word.toLowerCase()&&(!word.source||!item.source));
   if(existing){
    for(const [key,value] of Object.entries(word)) if(Array.isArray(value)?value.length:typeof value==='string'?value.trim():value) existing[key]=value;
    existing.contentAt=now;
   }else{
    deck.words.push({...word,id:deck.id+':'+encodeURIComponent(word.word.toLowerCase()+(word.source?'|'+word.source:'')),reviews:0,due:0,contentAt:now});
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
  const result=await requestWords(imported.wordText);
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
   [{word:'take into account',meaning:'把……考虑在内',example:'We must take the cost into account.',translation:'我们必须把成本考虑在内。（自拟例句）',alternatives:['take account of'],mnemonic:'联想助记：在心里的账本里给这个因素留一栏。',collocations:'take the cost into account：把成本考虑在内',synonyms:'consider：考虑，后面直接接宾语',distinctions:'take into account 强调纳入考虑；account for 表示解释原因或占比。'},
    {word:'preserve traditional culture',meaning:'保护传统文化',example:'Local museums help preserve traditional culture.',translation:'地方博物馆有助于保护传统文化。（自拟例句）',forms:'preservation n. 保护；保存',collocations:'preserve cultural heritage：保护文化遗产',distinctions:'preserve 强调保护、留存；reserve 强调预留或预订。'}];
  if(!listening){
   words[0].kind='phrase';words[0].source='我们必须把成本考虑在内。';words[0].sourceIndex=1;
   words.splice(1,0,{word:'cost',meaning:'成本',kind:'word',source:'我们必须把成本考虑在内。',sourceIndex:1},
    {word:'We must take the cost into account.',meaning:'我们必须把成本考虑在内。',kind:'sentence',source:'我们必须把成本考虑在内。',sourceIndex:1,alternatives:['We must take account of the cost.']});
   Object.assign(words[3],{kind:'phrase',source:'地方博物馆有助于保护传统文化。',sourceIndex:2});
   words.push({word:'local museums',meaning:'地方博物馆',kind:'phrase',source:'地方博物馆有助于保护传统文化。',sourceIndex:2},
    {word:'help',meaning:'有助于',kind:'word',source:'地方博物馆有助于保护传统文化。',sourceIndex:2},
    {word:'Local museums help preserve traditional culture.',meaning:'地方博物馆有助于保护传统文化。',kind:'sentence',source:'地方博物馆有助于保护传统文化。',sourceIndex:2});
  }
  $('#raw').value=JSON.stringify({words},null,2);
 }else $('#raw').value=sample;
};

function openPrompt(mode){
 const prompt=doubaoPrompt(selectedExam(),mode);
 const dialog=document.createElement('dialog');dialog.className='prompt-dialog';
 dialog.innerHTML=`<div class="dialoghead"><h2>${mode==='notes'?'课堂笔记提示词':'词表整理提示词'}</h2><button class="icon" aria-label="关闭提示词">×</button></div>
 <p class="muted">复制给豆包，再在末尾粘贴你的材料。</p><textarea readonly aria-label="豆包提示词" rows="10">${esc(prompt)}</textarea>
 <p class="prompt-status" role="status">正在复制…</p><button class="primary full">复制提示词</button>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();showAppDialog(dialog);
 const copy=async()=>{
  const status=dialog.querySelector('.prompt-status');status.textContent='正在复制…';
  let timer;
  try{
   await Promise.race([navigator.clipboard.writeText(prompt),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),2000);})]);
   if(dialog.open)status.textContent='已复制，可以粘贴到豆包。';
  }catch{if(dialog.open)status.textContent='自动复制未完成，请长按上方文本全选复制。';}
  finally{clearTimeout(timer);}
 };
 dialog.querySelector('.primary').onclick=()=>{dialog.querySelector('textarea').select();copy();};
 copy();
}
$('#prompt').onclick=()=>openPrompt('words');

const NOTE_SAMPLES={
 listening:`## 转折后听什么
听到 but 或 however 后，继续听实际结果。题目问计划还是结果，决定你该选前半句还是后半句。

**例题** （自拟）听力原文：I was going to take the train, but the last one had already left. My colleague gave me a lift. 问题：How did the speaker get there? A. By train. B. By car. C. On foot.
**解析** 选 B。“take the train” 是原计划，but 后说明没赶上。真正的结果是同事捎了她一程。A 是原词重现的干扰项。`,
 translation:`## 用 make it easier 表达“让……更方便”
### 什么时候用
中文强调某项服务、措施让人做另一件事更容易，而不是命令别人做某事。
### 怎么做
- 先写带来便利的事物作主语。
- 用 make it easier for someone to do 组织后半句。
- it 是形式宾语，具体做的事放在 to do 中。
### 对照例子
中文原句：在线地图让游客更容易找到博物馆。（自拟）
参考译文：Online maps make it easier for visitors to find museums.
解析：Online maps 是主语；for visitors 说明谁使用；to find museums 说明变容易的事。
### 常见错误
错误：Online maps make visitors to find museums easily.
改正：Online maps make it easier for visitors to find museums.
make someone do 表示让某人做某事，不能写 make someone to do。本例表达“更容易”，使用 make it easier 更贴切。`,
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

$('#notePrompt').onclick=()=>openPrompt('notes');



function demo(){const id=crypto.randomUUID(),next=structuredClone(data);next.decks.push({id,title:'体验词本 · 阅读示例',demo:true,createdAt:Date.now(),words:parseText(sample).map(w=>({...w,id:crypto.randomUUID(),reviews:0,due:0}))});if(persist(next))startStudy(id);}
function startStudy(deckId, mode = 'due') {
 const manual=mode==='manual'||mode==='favorites';
 const pool=mode==='due'?dueWords():allWords().filter(word=>!word.suspended);
 const words=pool.filter(word=>(!deckId||word.deckId===deckId) && (mode!=='favorites'||word.starred));
 if(!words.length){toast('暂无可学习的词');return;}
 rememberRoute({page:'review',id:deckId,mode});
 if(mode==='due') words.sort((a,b)=>Number(!!b.reviews)-Number(!!a.reviews)||a.due-b.due);
 const queue=startQueue(words,manual).map(word=>({...word,reviewsAtStart:!!word.reviews}));
 const reviewTotal=queue.filter(word=>word.reviewsAtStart).length;
 session={queue,checkpoint:[],initial:queue.length,done:0,newDone:0,reviewDone:0,reviewTotal,
   start:Date.now(),revealed:false,grade:null,hint:false,manual,deckId,origin:view};
 view='review'; nav(); renderReview();
}

function exitReview() {
 const deckId=session?.deckId;
 session=null;
 goBack(()=>deckId?deckView(deckId):home());
}

function showHint() {
 if(animating||session.revealed||session.hint)return;
 session.hint=true;
 renderReview();
 if(!reduced()) $('.hintbox')?.animate([{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'translateY(0)'}],{duration:230,easing:'ease-out'});
}

function highlighted(text,word) {
 const pattern=word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return String(text).split(new RegExp('('+pattern+')','ig')).map((part,index)=>index%2?`<mark><button class="lookup-word" data-lookup="${esc(part)}">${esc(part)}</button></mark>`:lookupHtml(part)).join('');
}

function detailsHtml(word) {
 return [['记忆方法',['roots','mnemonic'],true],['词形与搭配',['forms','collocations'],false],['近反义与辨析',['synonyms','antonyms','distinctions'],false],['补充笔记',['notes'],false]].map(([title,fields,open])=>{
  const content=fields.filter(key=>word[key]).map(key=>`<div class="detail-item"><h3>${WORD_DETAILS[key]}</h3><p class="notes">${lookupHtml(word[key])}</p></div>`).join('');
  return content?`<details class="notebox" ${open?'open':''}><summary>${title}</summary>${content}</details>`:'';
 }).join('');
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
 <h1 class="word"><button class="lookup-word" data-lookup="${esc(word.word)}" data-word-id="${esc(word.id)}" data-deck-id="${esc(word.deckId)}">${esc(word.word)}</button></h1><div class="phonetic ${word.phonetic?'':'phonetic-empty'}">${esc(word.phonetic)}
 <button class="speak" id="speakWord" aria-label="朗读单词" ${englishVoice?'':'hidden'}>${speakerIcon}</button></div>
 ${shown?'':'<button class="easy" id="easy">标记为太简单</button>'}</div>
 ${shown?`<div class="answer" tabindex="0" aria-label="释义与助记">
 <div class="definitiontabs"><strong>本题释义</strong></div><p class="meaning">${lookupHtml(word.meaning)}</p>
 ${word.example?`<div class="examplebox"><span class="examplelabel">例句</span><p>${highlighted(word.example,word.word)}</p>
 ${word.translation?`<small>${lookupHtml(word.translation)}</small>`:''}<button class="text" id="speakExample" ${englishVoice?'':'hidden'}>朗读例句</button></div>`:''}
 ${detailsHtml(word)}<div class="sourcecaption">${esc(word.deckTitle)}${word.ai?' · 含 AI 补充':''}</div></div>`
 :current.hint?`<div class="hintbox">${word.example?highlighted(word.example,word.word):'暂无例句提示'}<button class="text" id="showAll">查看释义</button></div>`
 :'<button class="recallprompt" id="hint">回想释义<span>查看例句提示</span></button>'}</div>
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

function startDictation(deckId, scope = 'all') {
 const deck=data.decks.find(item=>item.id===deckId);
 if(!deck)return library();
 const queue=deck.words.filter(word=>!word.suspended&&word.meaning&&(scope==='all'||(scope==='sentence'?word.kind==='sentence':word.kind!=='sentence')))
  .map((word,index)=>({...word,order:index})).sort((a,b)=>(a.sourceIndex||0)-(b.sourceIndex||0)||Number(a.kind==='sentence')-Number(b.kind==='sentence')||a.order-b.order);
 if(!queue.length){toast('这一类暂无练习，请先导入对应资料');return;}
 rememberRoute({page:'dictation',id:deckId});
 dictation={deckId,scope,queue,index:0,attempts:[]};
 renderDictation();
}

function renderDictation() {
 view='dictation';nav();
 const state=dictation,word=state.queue[state.index],main=$('#main');
 if(!word){
  const checked=state.attempts.filter(item=>item?.result);
  const correct=checked.filter(item=>item.result.matched&&!item.usedHint).length;
  const skipped=state.queue.filter((_,index)=>!state.attempts[index]?.result);
  const missed=state.queue.filter((_,index)=>{const item=state.attempts[index];return item?.result&&(!item.result.matched||item.usedHint);});
  main.innerHTML=`<section class="dictation-card"><h1>本轮结束</h1><p>已检查 ${checked.length} / ${state.queue.length} 项 · 独立答对 ${correct} 项 · 跳过 ${skipped.length} 项</p>
  <div class="quick-actions">${skipped.length?'<button class="primary" id="continueSkipped">继续未答项</button>':''}${missed.length?'<button class="secondary" id="retryDictation">重练需复习的词句</button>':''}</div>
  <div class="dictation-nav"><button class="text" id="previousDictation">‹ 上一项</button><button class="text" id="leaveDictation">返回资料</button></div></section>`;
  const retry=queue=>{dictation={...state,queue,index:0,attempts:[]};renderDictation();};
  if($('#continueSkipped'))$('#continueSkipped').onclick=()=>retry(skipped);
  if($('#retryDictation'))$('#retryDictation').onclick=()=>retry(missed);
  $('#previousDictation').onclick=()=>{state.index=state.queue.length-1;renderDictation();};
  $('#leaveDictation').onclick=()=>goBack(()=>deckView(state.deckId));return;
 }
 const attempt=state.attempts[state.index]??={input:'',hints:0,usedHint:false,result:null};
 const sentence=word.kind==='sentence',deck=data.decks.find(item=>item.id===state.deckId);
 main.innerHTML=`<section class="dictation-card"><button class="text" id="leaveDictation">‹ 返回</button>
 <div class="topline"><h1>词句默写</h1><span>${state.index+1} / ${state.queue.length}</span></div>
 <div class="topic-tabs practice-modes" aria-label="默写范围">${Object.entries({all:'逐句练习',words:'只练词语',sentence:'只练整句'}).map(([key,label])=>`<button data-scope="${key}" aria-pressed="${state.scope===key}" ${key==='sentence'&&!deck.words.some(w=>w.kind==='sentence')?'disabled':''}>${label}</button>`).join('')}</div>
 ${word.source?`<details class="practice-source"><summary>第 ${word.sourceIndex||1} 句 · ${sentence?'整句':'词语'}练习</summary><p>${esc(word.source)}</p></details>`:'<p class="muted">词语练习 · 当前资料未附所属原句</p>'}
 <p class="dictation-clue">${esc(word.meaning)}</p>
 <div class="spell-meta">参考表达共 ${spellTokens(word.word).length} 个词</div><div id="spellSlots" class="spell-slots" aria-label="英文词数与拼写提示"></div>
 <form id="dictationForm"><label for="dictationInput">英文答案</label><textarea id="dictationInput" rows="${sentence?3:2}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${sentence?'写出整句译文':'填写英文单词或短语'}"></textarea>
 <div class="quick-actions"><button class="primary" id="checkDictation">检查答案</button><button type="button" class="secondary" id="dictationHint">提示首字母</button><button type="button" class="text" id="dictationShow">看答案</button></div></form>
 <div id="dictationResult" aria-live="polite"></div>
 <div class="dictation-nav" aria-label="切换默写项"><button class="secondary" id="previousDictation" ${state.index===0?'disabled':''}>‹ 上一项</button><button class="secondary" id="nextDictation">${state.index===state.queue.length-1?'结束本轮':'下一项 ›'}</button></div></section>`;
 $('#leaveDictation').onclick=()=>goBack(()=>deckView(state.deckId));
 document.querySelectorAll('[data-scope]').forEach(button=>button.onclick=()=>{if(button.dataset.scope!==state.scope)startDictation(state.deckId,button.dataset.scope);});
 $('#dictationInput').value=attempt.input;
 $('#dictationInput').oninput=()=>{attempt.input=$('#dictationInput').value;};
 const move=offset=>{attempt.input=$('#dictationInput').value;state.index+=offset;renderDictation();};
 $('#previousDictation').onclick=()=>move(-1);
 $('#nextDictation').onclick=()=>move(1);
 const drawSlots=()=>{$('#spellSlots').innerHTML=spellingSlots(word.word,attempt.hints).map(slot=>`<span>${esc(slot)}</span>`).join('');};drawSlots();
 const alternatives=Array.isArray(word.alternatives)?word.alternatives.filter(answer=>typeof answer==='string'):[];
 function check(show){
  if($('#dictationForm').hidden)return;
  const input=$('#dictationInput').value;
  if(!show&&!spellTokens(input).length){$('#dictationResult').textContent='先输入英文答案。';return;}
  const matched=!show&&spellingMatches(input,[word.word,...alternatives]);
  attempt.input=input;attempt.result={matched};
  renderResult();
 }
 function renderResult(){
  const {matched}=attempt.result,input=attempt.input;
  $('#dictationForm').hidden=true;$('#spellSlots').hidden=true;
  $('#dictationResult').innerHTML=`<div class="note-section"><h3>${matched?(attempt.usedHint?'借助提示答对':'答对了'):sentence?'对照参考译文':'参考答案'}</h3>
  ${input&&!matched?`<p class="muted">你的答案</p><p>${lookupHtml(input)}</p>`:''}<p class="reference-answer">${lookupHtml(word.word)}</p>
  ${alternatives.length?`<p>也可写 ${alternatives.map(lookupHtml).join(' / ')}</p>`:''}
  ${sentence&&!matched?'<p class="muted">翻译可能有多种正确表达。这里按已导入的参考译文核对，未匹配不代表语义一定错误。</p>':''}
  ${word.example?`<div class="examplebox"><p>${highlighted(word.example,word.word)}</p><small>${lookupHtml(word.translation)}</small></div>`:''}
  ${word.notes?`<p>${lookupHtml(word.notes)}</p>`:''}${word.distinctions?`<p>${lookupHtml(word.distinctions)}</p>`:''}</div>`;
 }
 $('#dictationForm').onsubmit=event=>{event.preventDefault();check(false);};
 $('#dictationInput').onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();check(false);}};
 $('#dictationShow').onclick=()=>check(true);
 const maxHints=Math.max(1,spellTokens(word.word).length);
 const updateHint=()=>{
  $('#dictationHint').textContent=attempt.hints>=maxHints?'提示已用完':attempt.hints?'提示下一个词':'提示首字母';
  $('#dictationHint').disabled=attempt.hints>=maxHints;
 };
 $('#dictationHint').onclick=()=>{
  attempt.hints=Math.min(attempt.hints+1,maxHints);attempt.usedHint=true;drawSlots();updateHint();
 };
 updateHint();
 if(attempt.result)renderResult();
}


function speak(text){
 if(!englishVoice){toast('此设备没有可用的英语语音');return;}
 speechSynthesis.cancel();
 const u=new SpeechSynthesisUtterance(text);u.voice=englishVoice;u.lang=englishVoice.lang;u.rate=.88;
 const b=$('#speakWord');u.onstart=()=>b?.classList.add('is-speaking');u.onend=()=>b?.classList.remove('is-speaking');u.onerror=()=>{b?.classList.remove('is-speaking');toast('朗读失败，请检查系统英语语音');};speechSynthesis.speak(u);
}
document.addEventListener('keydown',e=>{if(view!=='review'||!session||!session.queue.length||$('dialog[open]')||/INPUT|TEXTAREA|BUTTON/.test(e.target.tagName))return;if(e.code==='Space'&&!session.revealed){e.preventDefault();session.hint?reveal('again'):showHint();}if(e.key==='1'&&!session.revealed)reveal('again');if(e.key==='2'&&!session.revealed)reveal(session.hint?'hard':'good');if(e.key==='Enter'&&session.revealed)nextWord();});
setInterval(()=>{if($('#studyTime')&&session)$('#studyTime').innerHTML=`${Math.floor((Date.now()-session.start)/60000)}<small> min</small>`;},15000);
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{session=null;({home,library,favorites})[b.dataset.view]();});$('.brand').onclick=e=>{e.preventDefault();session=null;home();};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());function openSettings(){syncFields();$('#apiKey').value=apiKey;$('#model').value=model;$('#settingsStatus').textContent='';showAppDialog($('#settingsDialog'));}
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
history.replaceState({...history.state,overlay:undefined},'');
restoringRoute=true;restoreRoute(initialRoute);restoringRoute=false;
if(syncConfig)runSync();

$('#settingsBackup').onclick=()=>$('#backup').click();
$('#settingsRestore').onclick=()=>$('#restore').click();
