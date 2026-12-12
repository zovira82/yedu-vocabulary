import {collectVocabulary,preserveInputExamples,numberedEntries,mapBatches} from './vocabulary-import.js?v=20261211-memory';
import {readStudyDocument,splitDocument} from './documents.js?v=20261208-workspace';
import {materialKey,mergeMaterials} from './catalog.js?v=20261211-memory';
import {noteReadingParts,NOTE_CHAPTERS,noteChapter,cleanMarkdown,knowledgeMeta,normalizeKnowledge,parseKnowledge,knowledgePrompt,readingSections,noteBlocks,noteTakeaway,readingChunks,annotationParts,emphasizeNoteLine} from './knowledge.js?v=20261211-memory';
import {practiceWords,newPractice,recordPractice,practiceSummary,localGrade,snapshotPractice,restorePractice} from './practice.js?v=20261211-memory';
import {TOPICS,PARTS,WORD_DETAILS,hasOriginalExample,groupVocabulary,uniqueVocabulary,vocabularyKey,translationUnits,BASIC_WORDS,lookupForms,examTitle,topicOf,splitImport,alignPaperPractice,doubaoPrompt,noteSections,spellTokens,spellingSlots,studyWords,startQueue,advanceQueue,hasCheckpoint} from './study-data.js?v=20261211-browse';
import {syncSettings,storeSyncSettings,mergeLearning,shareVocabularyProgress,syncLearning,saveLearningData} from './sync.js?v=20261211-browse';
import {loadApiSettings,saveApiSettings} from './settings.js';
import {organizeDirect,gradeTranslation,reviewKnowledge,reviewCatalog,summarizeNotebook} from './ai.js?v=20261211-memory';
import {primaryPart,definitionGroups,additionalMeanings,parseNumberedList,parseText,normalizeWords,schedule,recognize} from './core.js?v=20261211-memory';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Touch browsers may delay :active until release. Paint the contact without delaying native clicks or scroll.
let touchPress=null;
function clearTouchPress(event){
 if(!touchPress||(event?.pointerId!=null&&event.pointerId!==touchPress.id))return;
 touchPress.control.removeAttribute('data-touch-pressed');
 touchPress=null;
}
document.addEventListener('pointerdown',event=>{
 if(event.pointerType==='mouse'||!event.isPrimary||event.button!==0)return;
 clearTouchPress();
 const control=event.target.closest?.('button:enabled:not(.speak,#speakExample,.lookup-word,.doc-scrim),summary');
 if(!control||control.closest('.recall-page'))return;
 touchPress={control,id:event.pointerId,x:event.clientX,y:event.clientY};
 control.setAttribute('data-touch-pressed','');
},{passive:true});
document.addEventListener('pointermove',event=>{
 if(touchPress?.id===event.pointerId&&Math.hypot(event.clientX-touchPress.x,event.clientY-touchPress.y)>10)clearTouchPress(event);
},{passive:true});
for(const type of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(type,clearTouchPress,true);
window.addEventListener('blur',clearTouchPress);
const speakerIcon='<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m11 5-5 4H3v6h3l5 4V5Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>';
const autoVoiceKey='yedu-auto-pronunciation';
let autoVoice=true;
try{autoVoice=localStorage.getItem(autoVoiceKey)!=='off';}catch{}
function setAutoVoice(enabled){
 autoVoice=enabled;
 try{localStorage.setItem(autoVoiceKey,enabled?'on':'off');}catch{toast('已在本次学习中生效，浏览器未能保存设置。');}
 if(!enabled)stopPronunciation();
}
let englishVoice=null;
function updateVoice(){
 const voices=window.speechSynthesis?.getVoices().filter(v=>/^en(?:[-_]|$)/i.test(v.lang))||[];
 englishVoice=voices.find(v=>/natural|enhanced|premium/i.test(v.name))||voices.find(v=>/^en-US$/i.test(v.lang))||voices[0]||null;
 if($('#speakExample'))$('#speakExample').hidden=!englishVoice;
}
if(window.speechSynthesis){updateVoice();speechSynthesis.addEventListener('voiceschanged',updateVoice);}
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
 const replacing=!!previous?.overlay || (previous?.route?.page===route.page && (route.page==='library'||['deck','dictation'].includes(route.page)&&previous.route.id===route.id));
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
  case 'analysis':return openReader(route.topic||'all',route.focusId,true);
  case 'trash':return trashView();
  case 'notebook':return readNotebook(route.topic,route.focusId);
  case 'note':return noteView(route.id,route.manage);
  case 'review':
   if(session){view='review';nav();return renderReview();}
   return startStudy(route.id,route.mode,route.startId);
  case 'dictation':
   if(dictation?.deckId===route.id&&(!route.scope||dictation.scope===route.scope))return renderDictation();
   return startDictation(route.id,route.scope);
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
try{const saved=localStorage.getItem(KEY);if(saved){data=mergeLearning(JSON.parse(saved),{decks:[],history:[]});}}catch{toast('学习数据读取失败。原数据未覆盖，请先导出备份。');}
function toast(t,undo){$('#toast').textContent=t;if(undo){const button=document.createElement('button');button.className='text';button.textContent='撤销';button.onclick=()=>{undo();$('#toast').classList.remove('show');};$('#toast').append(button);}$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),undo?8000:4000);}
function persist(next,sync=true){try{shareVocabularyProgress(next.decks);saveLearningData(localStorage,KEY,next);data=next;if(sync)scheduleSync();return true;}catch{toast('浏览器保存失败，请先导出备份或释放存储空间。');return false;}}
function activeDecks(){return data.decks.filter(deck=>!deck.deleted);}
function allWords(includeSentences=false){return activeDecks().flatMap(d=>d.words.filter(w=>!w.deleted).filter(w=>includeSentences||w.kind!=='sentence').map(w=>({...w,deckId:d.id,deckTitle:d.title,topic:topicOf(d)})));}
function today(){return new Date().toLocaleDateString('sv-SE');}
function dueWords(){return studyWords(allWords(),'due');}
function nav(){document.body.dataset.page=view;stopPronunciation();document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===view));$('#deckcount').textContent=activeDecks().filter(deck=>!isNotebook(deck)).length;document.body.classList.toggle('studying',view==='review');document.body.classList.toggle('dictating',view==='dictation');syncPracticeViewport();$('#main').classList.toggle('home-page',view==='home');}
function card(deck) {
 const topic=topicOf(deck),count=groupVocabulary(deck.words.filter(w=>!w.deleted&&w.kind!=='sentence')).length,sentences=deck.words.filter(w=>!w.deleted).filter(w=>w.kind==='sentence').length;
 const title=deck.title;
 const noteOnly=isNotebook(deck);
 return `<button data-subject="${esc(topic)}" class="material-row ${noteOnly?'is-note':''}" ${noteOnly?'data-note':'data-deck'}="${esc(deck.id)}">
 <span class="material-symbol" aria-hidden="true"><svg viewBox="0 0 24 28">${noteOnly?'<path d="M5 2h10l5 5v19H5Z"/><path d="M14 2v6h6M9 13h7m-7 4h7m-7 4h4"/>':'<path d="M5 3h14v23H5c-3 0-3-4 0-4h14M5 3c-3 0-3 4 0 4h14M5 7v15"/><path d="M9 11h6m-6 4h4"/>'}</svg></span>
 <span class="material-copy"><strong>${esc(title)}</strong><span class="material-meta">${esc(TOPICS[topic])}${deck.exam?.part&&topic!=='other'?` / ${esc(deck.exam.part)}`:''}${count?` · ${count} 词语`:''}${sentences?` · ${sentences} 整句`:''}</span>
</span><span class="row-chevron" aria-hidden="true">›</span></button>`;
}

function home() {
 rememberRoute({page:'home'});
 view = 'home'; nav();
 const due = dueWords(),newWords=studyWords(allWords());
 const learned = new Set(data.history.filter(event => event.date === today() && event.completed).map(event => event.wordId)).size;
 const recent=recentPractice();
 $('#main').innerHTML = `<div class="sectionhead home-heading"><div><h1>六级学习</h1><span class="home-date">${new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric'})}</span></div></div>
 <section class="studyhero" aria-label="今日任务"><div class="stats">
 <div class="stat"><strong>${newWords.length}</strong><span>待学新词</span></div>
 <div class="stat"><strong>${due.length}</strong><span>到期复习</span></div>
 <div class="stat"><strong>${learned}</strong><span>今日完成</span></div></div>
 <div class="quick-actions"><button class="primary" id="startToday" ${newWords.length?'':'disabled'}>背新词</button>
 <button class="text" id="quickReview">复习 ›</button></div></section>
 ${recent?`<button class="resume-practice" id="resumePractice"><span><strong>继续默写</strong><small>${esc(recent.title)} · ${recent.scope==='sentence'?'整句':'词语'} ${Math.min(recent.index+1,recent.queue.length)} / ${recent.queue.length}</small></span><span aria-hidden="true">›</span></button>`:''}
 <div class="study-destinations"><button data-destination="library"><svg class="destination-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5q5-2 9 1v13q-4-3-9-1z M12 6q5-3 9-1v13q-5-2-9 1"/></svg><strong>背单词</strong><span>记忆与速刷</span></button><button data-destination="dictate"><svg class="destination-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 15 10-10 4 4-10 10-5 1z M13 7l4 4 M4 21h16"/></svg><strong>默写</strong><span>选择词本练习</span></button><button data-destination="notebook"><svg class="destination-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h12l3 3v15H5z M14 3v5h5 M8 12h8 M8 16h6"/></svg><strong>知识笔记</strong><span>查看笔记 · 导入文档</span></button><button data-destination="analysis"><svg class="destination-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16 M8 5v6m0 0H4v6m4-6h8v6 M2 19h5m7 0h5"/></svg><strong>长难句</strong><span>原句拆解与题目依据</span></button></div><h2>按题型选词本</h2>
 <div class="topic-grid">${Object.entries(TOPICS).filter(([key])=>key!=='other').map(([key,label])=>`<button class="topic-card" data-topic="${key}"><strong>${label}</strong><span>${activeDecks().filter(deck=>!isNotebook(deck)&&topicOf(deck)===key).length} 份资料</span></button>`).join('')}</div>
 <button class="other-entry" data-topic="other"><span><strong>其他词汇</strong><small>自选词表、翻译短语与默写</small></span><span class="row-chevron" aria-hidden="true">›</span></button>
 <div class="sectionhead"><h2>最近词本</h2><div class="material-actions"><button class="text" id="homeFavorites">收藏词</button><button class="text" id="allMaterials">全部词本 ›</button></div></div>
 ${activeDecks().some(deck=>!isNotebook(deck)) ? `<div class="deckgrid">${activeDecks().filter(deck=>!isNotebook(deck)).slice(-4).reverse().map(card).join('')}</div>` : '<p class="muted">暂无资料。导入一套真题的词汇或笔记即可开始。</p><button class="secondary" id="demo">体验背词</button>'}`;
 $('#startToday').onclick=()=>startStudy();
 $('#quickReview').onclick=()=>library('all',true);
 $('#homeFavorites').onclick=favorites;$('#allMaterials').onclick=()=>library('all');document.querySelectorAll('[data-destination]').forEach(b=>b.onclick=()=>({library,dictate:()=>library('all',false,'dictation'),notebook,analysis:()=>notebook('all','all','analysis')})[b.dataset.destination]());
 if($('#resumePractice'))$('#resumePractice').onclick=()=>startDictation(recent.deckId,recent.scope);
 if ($('#demo')) $('#demo').onclick=demo;
 document.querySelectorAll('[data-topic]').forEach(button=>button.onclick=()=>library(button.dataset.topic));
 bindDecks();
}

function bindDecks() {
 document.querySelectorAll('[data-deck]').forEach(button=>button.onclick=()=>deckView(button.dataset.deck));
 document.querySelectorAll('[data-note]').forEach(button=>button.onclick=()=>deckView(button.dataset.note,'notes'));
 document.querySelectorAll('[data-study]').forEach(button=>button.onclick=()=>startStudy(button.dataset.study,'new'));
 document.querySelectorAll('[data-dictate]').forEach(button=>button.onclick=()=>startDictation(button.dataset.dictate));
}

function isNotebook(deck){return !!deck.notebook||!deck.words.length;}
function noteTitle(deck){return deck.notebook?deck.title:noteSections(deck.note||'')[0]?.title||TOPICS[topicOf(deck)]+'笔记';}
function organizeNotebook(topic,entries){
 const dialog=document.createElement('dialog');dialog.className='knowledge-dialog';
 dialog.innerHTML=`<div class="dialoghead"><h2>整理${esc(TOPICS[topic])}笔记</h2><button class="icon" aria-label="关闭">×</button></div><div class="knowledge-edit"><p>按考点合并重复笔记，保留原句和出处。</p><div data-results></div></div><div class="knowledge-footer"><p role="status"></p><button class="primary" data-run>DeepSeek 梳理本册</button><button class="primary" data-save hidden>采用整理结果</button></div>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();showAppDialog(dialog);
 const run=dialog.querySelector('[data-run]'),save=dialog.querySelector('[data-save]'),status=dialog.querySelector('[role=status]');let proposals=[];
 run.onclick=async()=>{
  run.disabled=true;const sorted=[...entries].sort((a,b)=>(noteChapter(a)+knowledgeMeta(a).tags[0]).localeCompare(noteChapter(b)+knowledgeMeta(b).tags[0],'zh'));
  const batches=[];let batch=[],chars=0;
  for(const entry of sorted){if(entry.chapter==='真题'){if(batch.length)batches.push(batch);batches.push([entry]);batch=[];chars=0;continue;}if(batch.length&&(chars+entry.note.length>11000||batch.length>=14)){batches.push(batch);batch=[];chars=0;}batch.push(entry);chars+=entry.note.length;}
  if(batch.length)batches.push(batch);
  try{
   const parts=[];for(const [index,notes] of batches.entries()){
    if(!dialog.open)return;status.textContent=`正在梳理 ${index+1} / ${batches.length} 组…`;
    parts.push(await summarizeNotebook({notes,topic,key:apiKey,model}));
   }
   if(!dialog.open)return;proposals=parts.flat();
   dialog.querySelector('[data-results]').innerHTML=proposals.map(({members,doc})=>`<details class="knowledge-preview"><summary>${esc(doc.title)} · ${members.length} 篇来源</summary><small>${members.map(id=>esc(entries.find(n=>n.id===id).title)).join(' / ')}</small>${noteHtml(doc.note)}</details>`).join('');
   status.textContent=`${entries.length} 篇 → ${proposals.length} 节，可展开预览。`;run.hidden=true;save.hidden=false;
  }catch(error){status.textContent=error.message;run.disabled=false;}
 };
 save.onclick=()=>{
  const next=structuredClone(data),now=Date.now();
  if(entries.some(old=>{const live=next.decks.find(n=>n.id===old.id);return !live||live.deleted||live.note!==old.note||live.updatedAt!==old.updatedAt;})){status.textContent='笔记已有更新，请关闭后重新整理。';return;}
  for(const {members,doc} of proposals){
   const group=members.map(id=>next.decks.find(n=>n.id===id)),[lead,...rest]=group;
   const snapshot=Object.fromEntries(['title','note','tags','chapter','source','checks','noteOrigin','exam','noteKind'].map(k=>[k,lead[k]]));
   const sourceNotes=Array.from(new Map(group.flatMap(n=>[...(n.sourceNotes||[]),{id:n.id,title:n.title,note:n.note,source:n.source,checks:n.checks}]).map(n=>[n.id+'|'+n.note,n])).values());
   const source=[...new Set(group.map(n=>n.source).filter(Boolean))].join(' · ');
   const checks=group.flatMap(n=>n.checks||[]).filter((q,i,all)=>all.findIndex(x=>x.prompt===q.prompt&&x.answer===q.answer)===i);
   Object.assign(lead,{title:doc.title,note:doc.note,tags:doc.tags,chapter:noteChapter(doc),source,checks,sourceNotes,noteBeforeAudit:snapshot,updatedAt:now,noteAt:now});
   for(const n of rest)Object.assign(n,{deleted:true,deletionAt:now,updatedAt:now});
  }
  if(persist(next)){dialog.close();readNotebook(topic);toast('已整理，合并的原笔记可在回收站查看');}
 };
}
function readingGroup(n){
 if(n.chapter==='真题')return '真题';
 if(topicOf(n)==='translation'&&n.noteCategory!=='mistake'&&noteChapter(n)!=='错题复盘'&&(/从句翻译|翻译从句/.test(n.source||'')||/从句/.test(n.title||'')))return '从句翻译';
 return noteChapter(n);
}
const readerGroups=['真题','从句翻译',...NOTE_CHAPTERS.filter(ch=>ch!=='真题')];
const notebookOrder=(a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(b.noteAt||b.createdAt||0)-(a.noteAt||a.createdAt||0);
function readNotebook(topic='all',focusId=''){
 if(topic!=='all'&&focusId)return openReader(topic,focusId,false);
 const notes=activeDecks().filter(deck=>isNotebook(deck)&&deck.noteKind!=='analysis');
 const topicName=key=>key==='other'?'综合':TOPICS[key];
 rememberRoute({page:'notebook',topic});
 view='notebook';if(topic!=='all')activeTopic=topic;nav();
 const byTopic=key=>notes.filter(note=>topicOf(note)===key);
 const entries=byTopic(topic);
 const head=`<div class="sectionhead"><h1>${topic==='all'?'笔记本':esc(topicName(topic))+'笔记'}</h1><div class="material-actions">${entries.length?'<button class="text" id="organizeNotebook">梳理本册</button>':''}<button class="secondary" id="importNotebook">导入笔记</button></div></div>`;
 if(topic==='all'){
  $('#main').innerHTML=head+'<div class="book-shelf">'+Object.keys(TOPICS).map(key=>{
   const items=byTopic(key),chapters=readerGroups.filter(ch=>items.some(n=>readingGroup(n)===ch));
   return `<button class="notebook-entry" data-book="${key}"><strong>${topicName(key)}笔记</strong><span>${chapters.join(' · ')||'还没有笔记'}</span><small aria-hidden="true">›</small></button>`;
  }).join('')+'</div>';
  document.querySelectorAll('[data-book]').forEach(button=>button.onclick=()=>readNotebook(button.dataset.book));
 }else{
  $('#main').innerHTML='<button class="text back" id="shelfBack">‹ 笔记本</button>'+head+(entries.length?'<input type="search" class="search" id="chapterSearch" aria-label="搜索本册" placeholder="搜索考点、原文或年份"><div id="chapterIndex"></div>':'<p class="doc-empty">本册暂无笔记。导入课堂笔记或题目解析后，可按章节查看。</p>');
  $('#shelfBack').onclick=()=>readNotebook('all');
  if(entries.length){
   const catalog=entries.map(n=>({n,chapter:readingGroup(n),meta:knowledgeMeta(n)})).sort((a,b)=>notebookOrder(a.n,b.n));
   function draw(){
    const query=$('#chapterSearch').value.trim().toLowerCase();
    $('#chapterIndex').innerHTML=readerGroups.map(ch=>{
     const items=catalog.filter(({n,chapter,meta})=>chapter===ch&&[ch,n.title,n.note,n.source,...meta.tags,...meta.years].join(' ').toLowerCase().includes(query));
     if(!items.length)return '';
     const results=(query||ch==='真题')?items.map(({n})=>`<button class="chapter-hit ${n.pinned?'exam-pin':''}" data-index-note="${esc(n.id)}">${esc(n.title)}</button>`).join(''):'';
     return `<div class="chapter-item"><button class="chapter-open" data-index-note="${esc(items[0].n.id)}"><span>${esc(ch)}</span><span aria-hidden="true">›</span></button>${results}</div>`;
    }).join('')||'<p class="doc-empty">没有找到匹配的笔记。</p>';
   }
   $('#chapterIndex').onclick=e=>{const button=e.target.closest('[data-index-note]');if(button){e.preventDefault();readNotebook(topic,button.dataset.indexNote);}};
   $('#chapterSearch').oninput=draw;draw();
   $('#organizeNotebook').onclick=()=>organizeNotebook(topic,entries);
  }
 }
 $('#importNotebook').onclick=()=>openKnowledgeImport(topic==='all'?'auto':topic);
}
function notebook(topic='all',category='all',kind='note'){
 return kind==='analysis'?openReader(topic,'',true):readNotebook(topic);
}

function noteTable({headers,rows},title){
 const grouped=headers[0]==='序号'&&headers[1]==='分类';
 const bodies=[];
 for(const row of rows){
  const last=bodies.at(-1);
  if(grouped&&last&&last[0][0]===row[0]&&last[0][1]===row[1])last.push(row);
  else bodies.push([row]);
 }
 const html=bodies.map(group=>'<tbody>'+group.map((row,i)=>'<tr>'+row.map((cell,col)=>{
  if(grouped&&col<2)return i?'':'<th scope="rowgroup" rowspan="'+group.length+'">'+knowledgeInline(cell)+'</th>';
  return '<td>'+knowledgeInline(cell)+'</td>';
 }).join('')+'</tr>').join('')+'</tbody>').join('');
 return `<div class="note-table-scroll" role="region" aria-label="${esc(title||'笔记表格')}" tabindex="0"><table class="note-table ${grouped?'banded':''}"><thead><tr>${headers.map(h=>`<th scope="col">${knowledgeInline(h)}</th>`).join('')}</tr></thead>${html}</table></div>`;
}
function readerSection(block,index,analysis){
 const title=block.title,translation=analysis&&/中文含义|中文译文|^译文$/.test(title);
 const kind=/^(?:英文)?原句$/.test(title)?'original':/结构拆解|主干/.test(title)?'syntax':/易错|易误读|陷阱/.test(title)?'warning':/题目依据|一句话技巧|怎么判断/.test(title)?'rule':'text';
 const level=Math.min(5,Math.max(3,block.level+1)),heading=title?`<h${level}>${knowledgeInline(title)}</h${level}>`:'';
 const renderLine=line=>{
  const bullet=/^[-*•] +/.test(line),quote=/^>\s?/.test(line);
  const text=line.replace(/^[-*•] +|^>\s?/,'');
  if(analysis&&kind==='syntax'){
   const clause=text.match(/^\{\{(主干|从句|修饰|信号)\|([^{}]+)\}\}\s*([^{}]*)$/);
   if(clause){
    const role={'主干':'main','从句':'clause','修饰':'modifier','信号':'signal'}[clause[1]];
    return `<div class="clause-row role-${role}"><span>${esc(clause[1])}</span><div><b lang="en">${lookupHtml(clause[2])}</b>${clause[3]?`<p>${knowledgeInline(clause[3].replace(/^【|】$/g,''))}</p>`:''}</div></div>`;
   }
  }
  const promptLine=!analysis&&text.match(/^(题目原句|按英文语序)[：:　]\s*(.+)$/);
  if(promptLine){
   const [,label,value]=promptLine;
   return '<p class="'+(label==='题目原句'?'exam-original':'exam-reordered')+'"><span>'+esc(label)+'：</span>'+knowledgeInline(value)+'</p>';
  }
  const example=text.match(/^(材料原例|材料片段|原例|例句)[：:]\s*(.+)$/);
  if(example)return `<div class="doc-example"><small>${esc(example[1])}</small><p>${knowledgeInline(example[2])}</p></div>`;
  const expression=bullet&&text.match(/^([a-zA-Z][a-zA-Z\s’'/.…-]*?)\s*(?=[\u3400-\u9fff])/);
  const content=expression?`<b class="doc-term" lang="en">${lookupHtml(expression[1].trim())}</b> ${knowledgeInline(text.slice(expression[0].length))}`:knowledgeInline(text);
  return `<p class="${bullet?'doc-bullet':quote?'doc-quote':''}">${content}</p>`;
 };
 const parts=analysis?block.lines.filter(line=>line.trim()).map(line=>({text:line.trim()})):noteReadingParts(block.lines);
 const body=parts.map(part=>{
  if(part.table)return noteTable(part.table,title);
  if(part.example)return `<blockquote class="note-pair">${part.example.map(({lang,text})=>`<p lang="${lang}">${knowledgeInline(text)}</p>`).join('')}</blockquote>`;
  return renderLine(part.text);
 }).join('').replace(/<\/button>(?=[.,;:!?])/g,'</button>&#8288;');
 return `<section id="doc-section-${index}" class="doc-block doc-${kind}" tabindex="-1">${translation?`<details><summary>查看译文</summary>${body}</details>`:heading+body}</section>`;
}
function originalNotes(note){
 const sources=note.sourceNotes||[];
 return sources.length?`<details class="doc-originals"><summary>整理前的原笔记 · ${sources.length}</summary>${sources.map(n=>`<details><summary>${esc(n.title)}</summary><small>${esc(n.source||'')}</small>${noteHtml(n.note)}${noteChecks(n)}</details>`).join('')}</details>`:'';
}
function openReader(topic='all',focusId='',analysis=false){
 const page=analysis?'analysis':'notebook',name=analysis?'长难句分析':(topic==='other'?'综合':TOPICS[topic])+'笔记';
 const entries=activeDecks().filter(n=>isNotebook(n)&&(n.noteKind==='analysis')===analysis&&(topic==='all'||topicOf(n)===topic));
 if(!analysis)entries.sort(notebookOrder);
 rememberRoute({page,topic,...(focusId?{focusId}:{})});view=page;if(topic!=='all')activeTopic=topic;nav();
 const meta=new Map(entries.map(n=>[n.id,knowledgeMeta(n)]));
 const options=values=>[...new Set(values)].sort().map(x=>`<option>${esc(x)}</option>`).join('');
 const mobile=matchMedia('(max-width:720px)');
 const directoryButton='<button class="doc-toggle" id="bookTocToggle" aria-controls="bookToc">目录</button>';
 const actions=`<div class="doc-actions">${!analysis&&entries.length?'<button id="organizeNotebook">梳理本册</button>':''}<button id="importNotebook">导入${analysis?'长难句':'笔记'}</button></div>`;
 $('#main').innerHTML=`<div class="doc-reader ${analysis?'':'note-flow'}" data-subject="${esc(topic)}">
  <div class="doc-bar"><button class="text" id="readerBack">‹ 返回</button><strong>${esc(name)}</strong>${analysis?actions:`<span id="docLocation"></span>${directoryButton}${document.fullscreenEnabled?'<button class="text" id="readerFull">全屏</button>':''}`}</div>
  ${analysis?`<div class="doc-rail">${directoryButton}<span id="docLocation"></span></div>`:''}
  <div class="doc-frame"><button class="doc-scrim" hidden aria-label="收起目录"></button><div id="bookToc" class="doc-sidebar" aria-label="文档目录">
   <div class="doc-side-head"><strong>目录</strong><button class="text" id="closeToc" aria-label="收起目录">收起 ‹</button></div>
   <input type="search" id="bookQuery" placeholder="${analysis?'搜原句、题号或考点':'搜标题、正文或考点'}" aria-label="搜索本册">
   <div class="doc-filters"><select id="bookTag" aria-label="按考点筛选"><option value="">全部考点</option>${options(entries.flatMap(n=>meta.get(n.id).tags))}</select><select id="bookYear" aria-label="按年份筛选"><option value="">全部年份</option>${options(entries.flatMap(n=>meta.get(n.id).years))}</select></div>
   <div id="docTree"></div>${analysis?'':actions}</div><div id="bookPaper" class="doc-paper" tabindex="-1"></div></div></div>`;
 const paper=$('#bookPaper'),side=$('#bookToc'),tree=$('#docTree'),scrim=$('.doc-scrim');let selected=focusId;
 function toggle(open){
  side.hidden=!open;scrim.hidden=!open||!mobile.matches;$('#bookTocToggle').setAttribute('aria-expanded',String(open));if(!open&&side.contains(document.activeElement))$('#bookTocToggle').focus();
 }
 const full=$('#readerFull');
 if(full){
  const reader=full.closest('.doc-reader');
  reader.onfullscreenchange=()=>full.textContent=document.fullscreenElement===reader?'退出全屏':'全屏';
  full.onclick=async()=>{try{if(document.fullscreenElement===reader)await document.exitFullscreen();else await reader.requestFullscreen();}catch{toast('浏览器未允许隐藏地址栏，已使用整个网页阅读。');}};
 }
 toggle(!mobile.matches);
 $('#bookTocToggle').onclick=()=>toggle(side.hidden);$('#closeToc').onclick=scrim.onclick=()=>toggle(false);
 side.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();toggle(false);}};
 $('#readerBack').onclick=()=>analysis?goBack():readNotebook(topic);
 $('#importNotebook').onclick=()=>openKnowledgeImport(topic==='all'?'auto':topic,analysis?'analysis':'note');
 if($('#organizeNotebook'))$('#organizeNotebook').onclick=()=>organizeNotebook(topic,entries);
 const groupName=n=>analysis?(String(n.source||'').match(/Passage\s+(?:One|Two|Three|\d+)/i)?.[0]||TOPICS[topicOf(n)]+'原句'):readingGroup(n);
 function render(){
  const query=$('#bookQuery').value.trim().toLowerCase(),tag=$('#bookTag').value,year=$('#bookYear').value;
  const visible=entries.filter(n=>{const m=meta.get(n.id);return (!year||m.years.includes(year))&&(!tag||m.tags.includes(tag))&&[groupName(n),n.title,n.note,n.source,...m.tags].join(' ').toLowerCase().includes(query);});
  const note=visible.find(n=>n.id===selected)||visible[0];selected=note?.id;
  const groups=new Map();for(const n of visible){const group=groupName(n);if(!groups.has(group))groups.set(group,[]);groups.get(group).push(n);}
  const sections=note?readingSections(note.note,analysis):[];
  const outline=analysis&&sections.map((b,i)=>b.title&&b.title!==note.title?`<button class="doc-anchor depth-${Math.min(b.level,4)}" data-jump="${i}">${esc(b.title)}</button>`:'').join('');
  if(analysis){
   tree.innerHTML=[...groups].map(([label,items])=>`<details open class="doc-group"><summary>${esc(label)}${analysis?` <small>${items.length}</small>`:''}</summary>${items.map(n=>`<button class="doc-link" data-read="${esc(n.id)}" aria-current="${selected===n.id?'page':'false'}">${esc(n.title)}</button>${selected===n.id&&outline?`<div class="doc-outline">${outline}</div>`:''}`).join('')}</details>`).join('');
  }else{
   const filtered=!!(query||tag||year);
   tree.innerHTML=readerGroups.filter(label=>groups.has(label)).map(label=>{
    const items=groups.get(label);
    const links=(filtered||label==='真题')?items.map(n=>`<button class="doc-anchor ${n.pinned?'exam-pin':''}" data-read="${esc(n.id)}" aria-current="${n.id===selected?'page':'false'}">${esc(n.title)}</button>`).join(''):'';
    return `<button class="doc-link" data-chapter="${esc(label)}" data-read="${esc(items[0].id)}" aria-current="${groupName(note)===label?'page':'false'}">${esc(label)}</button>${links}`;
   }).join('');
  }
  $('#docLocation').textContent=note?groupName(note):'';
  if(!note){paper.onscroll=null;paper.innerHTML='<p class="doc-empty">没有符合条件的内容。</p>';return;}
  if(!analysis){
   const chapter=groups.get(groupName(note));
   paper.innerHTML=chapter.map((n,position)=>{
    const unified=readingGroup(n)==='从句翻译';
    const compactTitle=n.title.replace(/翻译(?:方法与规则|语序规则|规则|方法|技巧)$/,'').replace(/区分方法$/,'辨析');
    const blocks=readingSections(n.note);
    let templateVariant='a';
    const content=blocks.map((b,i)=>{
     const title=b.title.trim(),example=/^(?:材料)?(?:原例|例句|示例|原句)$/.test(title);
     const redundant=title===n.title||unified&&/^(核心总规则|核心翻译方法|分情况翻译规则|语序判定标准|原句解析)$/.test(title)||/^(?:核心规则|核心要点|正文|核心内容|笔记内容)$/.test(title);
     const lines=b.lines.map(line=>(line.trim().startsWith('|')||line.includes('=='))?line:emphasizeNoteLine(line,meta.get(n.id).tags,unified));
     const section=readerSection({...b,title:example||redundant?'':title,lines},'note-'+position+'-'+i,false);
     if(n.noteStyle==='essay-template'){
      const variant=title.match(/^([AB])版/);if(variant)templateVariant=variant[1].toLowerCase();
      return section.replace('<section ','<section data-template-variant="'+templateVariant+'" ');
     }
     return section;
    }).join('');
    return `<article class="flow-entry" data-entry="${esc(n.id)}" data-note-style="${esc(n.noteStyle||'')}"><div class="flow-heading ${n.pinned?'exam-pin':''}"><h2>${esc(unified?compactTitle||n.title:n.title)}</h2></div>${content}${noteChecks(n)}
     ${n.source?`<details class="doc-citation"><summary>资料出处</summary><p>${esc(n.source)}</p></details>`:''}
     ${originalNotes(n)}</article>`;
   }).join('');
   const articles=[...paper.querySelectorAll('[data-entry]')];
   function mark(id){
    selected=id;
    tree.querySelectorAll('[data-read]').forEach(b=>b.setAttribute('aria-current',(b.dataset.chapter?b.dataset.chapter===groupName(note):b.dataset.read===id)?'page':'false'));
    const route={page,topic,focusId:id};renderedRoute=route;history.replaceState({...history.state,route},'','#'+new URLSearchParams(route));
   }
   const target=articles.find(a=>a.dataset.entry===note.id);
   paper.scrollTop+=target.getBoundingClientRect().top-paper.getBoundingClientRect().top;
   paper.onscroll=()=>{const top=paper.getBoundingClientRect().top+36;const current=articles.filter(a=>a.getBoundingClientRect().top<=top).at(-1)||articles[0];if(current.dataset.entry!==selected)mark(current.dataset.entry);};
   tree.querySelectorAll('[data-read]').forEach(b=>b.onclick=()=>{if(mobile.matches)toggle(false);mark(b.dataset.read);render();});
   if(note.noteStyle==='essay-template'){
    const directory=document.createElement('div');directory.className='doc-outline';
    sections.forEach((block,index)=>{
     if(block.level!==2||!block.title)return;
     const button=document.createElement('button');button.className='doc-anchor';button.textContent=block.title;
     button.onclick=()=>{if(mobile.matches)toggle(false);$('#doc-section-note-'+chapter.indexOf(note)+'-'+index)?.scrollIntoView({block:'start'});};
     directory.append(button);
    });tree.append(directory);
   }
   const manage=document.createElement('button');manage.type='button';manage.className='text';manage.textContent='管理当前笔记';manage.onclick=()=>noteView(selected,true);tree.append(manage);
   return;
  }
  const index=visible.indexOf(note);
  const tone=analysis?'syntax':({'词汇与表达':'language','解题技巧':'strategy','句法与原句':'syntax','错题复盘':'mistake'}[noteChapter(note)]||'strategy');
  paper.dataset.tone=tone;side.dataset.tone=tone;
  paper.innerHTML=`<article class="doc-article"><div class="doc-byline"><span>${esc(analysis&&note.source?note.source:noteChapter(note))}</span><button class="text" data-manage>管理</button></div><h2>${esc(note.title)}</h2>
   <div class="doc-tags">${meta.get(selected).tags.map(t=>`<button data-tag="${esc(t)}"># ${esc(t)}</button>`).join('')}</div>
   ${sections.map((b,i)=>readerSection(b.title===note.title?{...b,title:''}:b,i,analysis)).join('')}
   ${noteChecks(note)}
   ${note.source?`<details class="doc-citation"><summary>资料出处</summary><p>${esc(note.source)}</p></details>`:''}
   ${originalNotes(note)}
   <div class="doc-paging"><button class="text" data-step="-1" ${index===0?'disabled':''}>‹ 上一${analysis?'句':'篇'}</button><span>${index+1} / ${visible.length}</span><button class="text" data-step="1" ${index===visible.length-1?'disabled':''}>下一${analysis?'句':'篇'} ›</button></div></article>`;
  paper.scrollTop=0;
  function select(id){selected=id;render();if(mobile.matches)toggle(false);const route={page,topic,focusId:id};renderedRoute=route;history.replaceState({...history.state,route},'','#'+new URLSearchParams(route));}
  tree.querySelectorAll('[data-read]').forEach(b=>b.onclick=()=>select(b.dataset.read));
  const anchors=[...tree.querySelectorAll('[data-jump]')];
  function mark(i){anchors.forEach(b=>b.setAttribute('aria-current',String(b.dataset.jump===String(i))));}
  tree.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{
   if(mobile.matches)toggle(false);const section=$('#doc-section-'+b.dataset.jump);const details=section.querySelector('details');if(details)details.open=true;
   section.scrollIntoView({block:'start'});mark(b.dataset.jump);section.focus({preventScroll:true});
  });
  paper.onscroll=()=>{const top=paper.getBoundingClientRect().top+30;const active=anchors.filter(b=>$('#doc-section-'+b.dataset.jump).getBoundingClientRect().top<=top).at(-1);mark(active?.dataset.jump);};
  paper.querySelector('[data-manage]').onclick=()=>noteView(note.id,true);
  paper.querySelectorAll('[data-step]').forEach(b=>b.onclick=()=>select(visible[index+Number(b.dataset.step)].id));
  paper.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{$('#bookTag').value=b.dataset.tag;render();toggle(true);});
 }
 $('#bookQuery').oninput=render;$('#bookYear').onchange=$('#bookTag').onchange=render;render();
}
function noteView(id,manage=false){
 const deck=data.decks.find(item=>item.id===id);if(!deck||deck.deleted)return notebook();
 if(!manage)return openReader(topicOf(deck),id,deck.noteKind==='analysis');
 const analysis=deck.noteKind==='analysis',meta=knowledgeMeta(deck),sections=noteBlocks(deck.note||'');
 rememberRoute({page:'note',id,manage:true});view=analysis?'analysis':'notebook';activeTopic=topicOf(deck);nav();
 $('#main').innerHTML=`<button class="text back" id="noteBack">‹ 返回${analysis?'长难句':'笔记'}</button><div class="sectionhead"><h1>${esc(noteTitle(deck))}</h1>
 <details class="deck-more"><summary>更多 ···</summary><div><button id="renameNote">编辑标题与分类</button><button id="editNote">编辑正文</button>${deck.noteBeforeAudit?'<button id="undoAudit">恢复审查前版本</button>':''}<button id="deleteNote" class="danger">删除${analysis?'分析':'笔记'}</button></div></details></div>
 <div class="note-primary-actions"><button class="secondary" id="auditNote">DeepSeek 重新整理</button></div>
 <p class="knowledge-source">${meta.origin==='derived'?'材料归纳':'原笔记整理'}${deck.source?' · '+esc(deck.source):''}${meta.tags.length?' · '+esc(meta.tags.join(' / ')):''}</p>
 <details class="note-directory" open><summary>目录</summary><div>${sections.map((section,index)=>`<button class="text" data-section="${index}">${esc(section.title||'正文')}</button>`).join('')}</div></details>
 <div class="note-document">${noteTakeaway(deck.note)?`<aside class="note-takeaway" id="note-takeaway"><strong>一句话技巧</strong><p>${knowledgeInline(noteTakeaway(deck.note))}</p></aside>`:''}${noteHtml(deck.note||'',true,noteTitle(deck))}</div>${noteChecks(deck)}`;
 $('#noteBack').onclick=()=>goBack(()=>notebook(activeTopic,'all',analysis?'analysis':'note'));$('#editNote').onclick=()=>editNote(id);$('#renameNote').onclick=()=>editMaterial(id);$('#deleteNote').onclick=()=>deleteItem(id);$('#auditNote').onclick=()=>openKnowledgeImport(activeTopic,analysis?'analysis':'note',deck);
 if($('#undoAudit'))$('#undoAudit').onclick=()=>{const next=structuredClone(data),item=next.decks.find(item=>item.id===id);Object.assign(item,item.noteBeforeAudit,{noteAt:Date.now(),updatedAt:Date.now()});delete item.noteBeforeAudit;if(persist(next))noteView(id);};
 document.querySelectorAll('[data-section]').forEach(button=>button.onclick=()=>($('#note-section-'+button.dataset.section)||$('#note-takeaway'))?.scrollIntoView({behavior:'instant',block:'start'}));
}
function noteChecks(deck){
 const checks=deck.checks||[];if(!checks.length)return '';
 return `<section class="note-selftest"><h2>自测一下</h2>${checks.map(check=>`<article><p>${knowledgeInline(check.prompt)}</p><details><summary>查看答案</summary><div>${knowledgeInline(check.answer)}</div>${check.explanation?`<p class="muted">${knowledgeInline(check.explanation)}</p>`:''}</details></article>`).join('')}</section>`;
}
function deleteItem(deckId,wordId){
 const next=structuredClone(data),deck=next.decks.find(item=>item.id===deckId),target=wordId?deck?.words.find(word=>word.id===wordId):deck;if(!target)return;
 target.deleted=true;target.deletionAt=Date.now();
 if(persist(next)){session=null;wordId?deckView(deckId):isNotebook(deck)?notebook(topicOf(deck),'all',deck.noteKind==='analysis'?'analysis':'note'):library(topicOf(deck));toast('已移至回收站',()=>restoreItem(deckId,wordId));}
}
function restoreItem(deckId,wordId){
 const next=structuredClone(data),deck=next.decks.find(item=>item.id===deckId),target=wordId?deck?.words.find(word=>word.id===wordId):deck;if(!target)return;
 target.deleted=false;target.deletionAt=Date.now();if(persist(next)){view==='trash'?trashView():wordId?deckView(deckId):isNotebook(deck)?noteView(deckId):deckView(deckId);toast('已恢复');}
}
function trashView(){
 rememberRoute({page:'trash'});view='trash';nav();const entries=[];
 for(const deck of data.decks){if(deck.deleted)entries.push({deck,label:deck.title,kind:isNotebook(deck)?deck.noteKind==='analysis'?'长难句':'笔记':'词本'});else for(const word of deck.words)if(word.deleted)entries.push({deck,word,label:word.word,kind:deck.title});}
 $('#main').innerHTML=`<button class="text back" id="trashBack">‹ 返回</button><h1>回收站</h1><p class="muted">删除记录会同步；恢复后保留原来的学习进度。</p>${entries.map((entry,index)=>`<div class="trash-row"><div><strong>${esc(entry.label)}</strong><small>${esc(entry.kind)}</small></div><button class="secondary" data-restore-item="${index}">恢复</button></div>`).join('')||'<p class="muted">回收站为空。</p>'}`;
 $('#trashBack').onclick=()=>goBack();document.querySelectorAll('[data-restore-item]').forEach(button=>button.onclick=()=>{const item=entries[Number(button.dataset.restoreItem)];restoreItem(item.deck.id,item.word?.id);});
}

async function requestKnowledge(args){
 const payload={...args,key:apiKey,model};
 if(location.hostname.endsWith('.github.io'))return reviewKnowledge(payload);
 let response;try{response=await fetch('/api/review-notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(120000)});}catch{throw Error('审查连接失败或超时，原内容已保留。');}
 let result;try{result=await response.json();}catch{throw Error('审查服务返回异常，原内容已保留。');}if(!response.ok)throw Error(result.error||'审查失败，请重试。');return result;
}
function openKnowledgeImport(topic=activeTopic,kind='note',existing=null){
 const dialog=document.createElement('dialog');dialog.className='knowledge-dialog';let documents=[],busy=false;
 dialog.innerHTML=`<div class="dialoghead"><h2>${existing?'DeepSeek 重新整理':kind==='analysis'?'导入长难句分析':'导入笔记'}</h2><button class="icon" aria-label="关闭笔记导入">×</button></div>
 <div class="knowledge-edit">${existing?'':`<div class="document-upload"><button class="secondary" data-select-document>选择文档</button><span>Word / PDF / TXT / MD</span><input type="file" data-document-file accept=".docx,.pdf,.txt,.md" hidden></div><p class="document-name" data-document-name></p>`}<div class="knowledge-fields"><label>题型<select name="topic"><option value="auto" ${topic==='auto'?'selected':''}>按内容自动判断</option>${Object.entries(TOPICS).map(([key,label])=>`<option value="${key}" ${key===topic?'selected':''}>${label}</option>`).join('')}</select></label><label>整理方向<select name="origin"><option value="provided">原笔记整理</option><option value="derived">材料归纳 / 错题</option></select></label></div>
 <label>来源（可选）<input name="source" maxlength="600" placeholder="如 2025年6月 第1套 第46题；未知留空" value="${esc(existing?.source||'')}"></label>
 <div class="pastehead"><label for="knowledgeRaw">${kind==='analysis'?'长难句材料':'笔记内容'}</label><button class="text" data-knowledge-prompt>豆包提示词</button></div>
 <textarea id="knowledgeRaw" aria-label="笔记或长难句内容" maxlength="160000" rows="6" placeholder="粘贴豆包的 JSON、Markdown，或待整理的原材料">${esc(existing?.note||'')}</textarea>
 <p class="muted">选择文档或粘贴内容，整理后预览保存。优先用原例，缺少时可由 AI 补例。</p>
 <div data-knowledge-preview></div></div><div class="knowledge-footer"><p role="status"></p><button class="secondary" data-knowledge-parse>原样预览</button><button class="primary" data-knowledge-ai>DeepSeek 整理</button><button class="secondary" data-knowledge-edit hidden>返回编辑</button><button class="primary" data-knowledge-save hidden>保存</button></div>`;
 document.body.append(dialog);dialog.querySelector('[name="origin"]').value=existing?knowledgeMeta(existing).origin:kind==='analysis'?'derived':'provided';
 const raw=dialog.querySelector('textarea'),status=dialog.querySelector('[role="status"]'),save=dialog.querySelector('[data-knowledge-save]'),parse=dialog.querySelector('[data-knowledge-parse]'),ai=dialog.querySelector('[data-knowledge-ai]');
 const edit=dialog.querySelector('[data-knowledge-edit]');
 const reset=()=>{documents=[];save.hidden=true;edit.hidden=true;parse.hidden=false;ai.hidden=false;dialog.querySelector('[data-knowledge-preview]').innerHTML='';status.textContent='';};
 edit.onclick=()=>{reset();dialog.querySelector('.knowledge-edit').scrollTop=0;};
 raw.oninput=reset;dialog.querySelectorAll('select,input').forEach(input=>input.onchange=reset);
 const fileInput=dialog.querySelector('[data-document-file]');
 if(fileInput){
  dialog.querySelector('[data-select-document]').onclick=()=>fileInput.click();
  fileInput.onchange=async()=>{
   const file=fileInput.files[0];if(!file||busy)return;
   busy=true;reset();dialog.querySelectorAll('button,select,input').forEach(el=>el.disabled=true);raw.readOnly=true;
   status.textContent='正在读取文档…';
   try{const text=await readStudyDocument(file,message=>status.textContent=message);raw.value=text;dialog.querySelector('[name="source"]').value=file.name;dialog.querySelector('[name="topic"]').value='auto';dialog.querySelector('[data-document-name]').textContent=file.name+' · '+text.length.toLocaleString()+' 字符';status.textContent='已读取，点击 DeepSeek 整理。';}
   catch(error){status.textContent=error.message;}
   finally{busy=false;dialog.querySelectorAll('button,select,input').forEach(el=>el.disabled=false);raw.readOnly=false;fileInput.value='';if(!dialog.open)dialog.remove();}
  };
 }
 dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>{if(!busy)dialog.remove();};
 dialog.querySelector('[data-knowledge-prompt]').onclick=()=>showPrompt(knowledgePrompt(dialog.querySelector('[name="topic"]').value,kind,dialog.querySelector('[name="origin"]').value),kind==='analysis'?'长难句提示词':'笔记提示词');
 const prepare=async(audit)=>{
  if(busy)return;const text=raw.value.trim();if(!text){status.textContent='请先粘贴材料。';raw.focus();return;}
  const options={exam:existing?.exam,topic:dialog.querySelector('[name="topic"]').value,kind,origin:dialog.querySelector('[name="origin"]').value,source:dialog.querySelector('[name="source"]').value.trim()};
  reset();busy=true;parse.disabled=true;ai.disabled=true;raw.readOnly=true;dialog.querySelectorAll('select,input').forEach(input=>input.disabled=true);status.textContent=audit?'正在审查格式与内容…':'正在整理格式…';
  try{
   if(audit&&!apiKey)throw Error('请先在设置保存 DeepSeek Key，或点“直接导入”预览。');
   if(audit){
    const chunks=splitDocument(text);let done=0;
    status.textContent=`DeepSeek 已整理 0 / ${chunks.length} 段…`;
    const parts=await mapBatches(chunks,async chunk=>{
     if(!dialog.open)throw Error('整理已关闭。');
     const result=await requestKnowledge({...options,text:(options.source?'材料来源：'+options.source+'\n':'')+chunk});
     status.textContent=`DeepSeek 已整理 ${++done} / ${chunks.length} 段…`;
     return result.documents;
    });
    documents=parts.flat();
    documents=documents.filter((doc,index,all)=>all.findIndex(other=>other.title===doc.title&&other.note===doc.note&&other.exam.topic===doc.exam.topic)===index);
   }else{if(text.length>50000)throw Error('长文档请使用 DeepSeek 整理，系统会自动分段。');documents=parseKnowledge(text,options);}
   documents=documents.map(doc=>({...doc,source:doc.source||options.source}));
   if(!dialog.open)return;
   dialog.querySelector('[data-knowledge-preview]').innerHTML=documents.map((doc,index)=>`<details class="knowledge-preview" open><summary>${doc.noteKind==='analysis'?'长难句':'笔记'} · ${esc(doc.title)}</summary><label>标题<input data-doc-title="${index}" maxlength="120" value="${esc(doc.title)}"></label><label>分类<select data-doc-topic="${index}">${Object.entries(TOPICS).map(([key,label])=>`<option value="${key}" ${key===topicOf(doc)?'selected':''}>${label}</option>`).join('')}</select></label>${doc.noteKind==='analysis'?'':`<label>章节<select data-doc-chapter="${index}">${NOTE_CHAPTERS.map(ch=>`<option ${ch===noteChapter(doc)?'selected':''}>${ch}</option>`).join('')}</select></label>`}<p class="muted">${esc(TOPICS[topicOf(doc)])} · ${doc.noteOrigin==='derived'?'材料归纳':'原笔记整理'}${doc.source?' · '+esc(doc.source):''}</p>${noteHtml(doc.note)}${noteChecks(doc)}</details>`).join('');
   dialog.querySelectorAll('[data-doc-chapter]').forEach(el=>el.onchange=()=>documents[Number(el.dataset.docChapter)].chapter=el.value);
   dialog.querySelectorAll('[data-doc-title]').forEach(input=>input.oninput=()=>documents[Number(input.dataset.docTitle)].title=input.value.trim());dialog.querySelectorAll('[data-doc-topic]').forEach(input=>input.onchange=()=>documents[Number(input.dataset.docTopic)].exam.topic=input.value);
   status.textContent=`已整理 ${documents.length} 条，请核对原句、错因与归类后保存。`;save.hidden=false;save.textContent=`保存 ${documents.length} 条`;parse.hidden=true;ai.hidden=true;edit.hidden=false;dialog.querySelector('[data-knowledge-preview]').scrollIntoView({block:'start'});
  }catch(error){documents=[];status.textContent=error.message;}finally{busy=false;parse.disabled=false;ai.disabled=false;raw.readOnly=false;dialog.querySelectorAll('select,input').forEach(input=>input.disabled=false);if(!dialog.open)dialog.remove();}
 };
 parse.onclick=()=>prepare(false);ai.onclick=()=>prepare(true);
 save.onclick=()=>{
  if(!documents.length||documents.some(doc=>!doc.title)){status.textContent='请填写每条内容的标题。';return;}
  const next=structuredClone(data),now=Date.now(),created=[];let firstId;
  documents.forEach((doc,index)=>{
   const old=index===0&&existing?next.decks.find(item=>item.id===existing.id):null;
   const id=old?.id||(doc.noteKind==='analysis'?'analysis:':'note:')+crypto.randomUUID();
   if(!firstId)firstId=id;
   if(old)Object.assign(old,{...doc,noteBeforeAudit:{note:old.note,title:old.title,tags:old.tags,source:old.source,noteOrigin:old.noteOrigin,chapter:old.chapter,noteKind:old.noteKind,checks:old.checks,exam:old.exam},noteAt:now,updatedAt:now});
   else{next.decks.push({...doc,id,createdAt:now,updatedAt:now,noteAt:now});created.push(id);}
  });
  if(persist(next)){dialog.close();const first=next.decks.find(n=>n.id===firstId);if(first.noteKind==='analysis')noteView(firstId);else readNotebook(topicOf(first),firstId);toast('已归入笔记本');}
 };
 showAppDialog(dialog);
}

async function organizeLibrary(){
 const dialog=document.createElement('dialog');dialog.className='knowledge-dialog';
 dialog.innerHTML='<div class="dialoghead"><h2>整理词本目录</h2><button class="icon" aria-label="关闭整理">×</button></div><div class="knowledge-edit"><p>DeepSeek 根据标题、来源和原句建议分类；相同试卷与题型的词本可合并，学习进度保留。</p><div data-catalog-preview></div></div><div class="knowledge-footer"><p role="status"></p><button class="primary" data-catalog-run>DeepSeek 整理</button><button class="primary" data-catalog-save hidden>保存整理</button></div>';
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();showAppDialog(dialog);
 const run=dialog.querySelector('[data-catalog-run]'),save=dialog.querySelector('[data-catalog-save]'),status=dialog.querySelector('[role="status"]');let proposals=[];
 run.onclick=async()=>{run.disabled=true;save.hidden=true;status.textContent='正在整理目录…';try{
  proposals=await reviewCatalog({decks:data.decks,key:apiKey,model});if(!dialog.open)return;
  dialog.querySelector('[data-catalog-preview]').innerHTML=proposals.map((p,i)=>`<div class="catalog-row"><small>${esc(data.decks.find(d=>d.id===p.id).title)}</small><label>整理后标题<input data-catalog-title="${i}" value="${esc(p.title)}" maxlength="120"></label><label>题型<select data-catalog-topic="${i}">${Object.entries(TOPICS).map(([key,label])=>`<option value="${key}" ${key===p.topic?'selected':''}>${label}</option>`).join('')}</select></label></div>`).join('')+'<label class="inline-check"><input type="checkbox" data-merge-catalog checked>合并同一套卷、同一题型的词本</label>';
  dialog.querySelectorAll('[data-catalog-title]').forEach(el=>el.oninput=()=>proposals[Number(el.dataset.catalogTitle)].title=el.value.trim());dialog.querySelectorAll('[data-catalog-topic]').forEach(el=>el.onchange=()=>proposals[Number(el.dataset.catalogTopic)].topic=el.value);
  status.textContent='核对标题与分类后保存。';save.hidden=false;
 }catch(error){status.textContent=error.message;}finally{run.disabled=false;}};
 save.onclick=()=>{try{
  if(proposals.some(p=>!p.title))throw Error('标题不能为空。');
  const next=structuredClone(data),now=Date.now();
  for(const p of proposals){const deck=next.decks.find(d=>d.id===p.id);if(!deck||deck.deleted)continue;deck.catalogBefore={title:deck.title,exam:deck.exam};deck.title=p.title;deck.exam={...deck.exam,topic:p.topic};deck.updatedAt=now;}
  let merged=0;if(dialog.querySelector('[data-merge-catalog]').checked){const seen=new Map();for(const deck of next.decks.filter(d=>!d.deleted)){const key=materialKey(deck);if(!key)continue;if(seen.has(key)){mergeMaterials(next,seen.get(key),deck.id,now);merged++;}else seen.set(key,deck.id);}}
  if(persist(next)){dialog.close();library();toast(`目录已整理${merged?'，合并 '+merged+' 份重复词本':''}`);}
 }catch(error){status.textContent=error.message;}};
}

function library(topic = 'all', reviewing = false, material = 'all') {
 rememberRoute({page:'library',topic,reviewing,material});
 if(topic!=='all')activeTopic = topic;
 view = 'library'; nav();
 $('#main').innerHTML = `<button class="text back" id="pageBack">‹ 返回</button><div class="sectionhead"><h1>${reviewing?'随时复习':material==='dictation'?'选择默写词本':'词本'}</h1><div class="material-actions"><button class="text" data-deferred>暂缓词</button><button class="text" id="libraryFavorites">收藏词</button><button class="secondary" data-import-kind="${topic==='other'?'other':'words'}">导入词表</button></div></div>
 ${reviewing?`<div class="quick-actions"><button class="primary" id="dueReview" ${dueWords().length?'':'disabled'}>到期复习 · ${dueWords().length}</button><button class="secondary" id="allReview" ${studyWords(allWords(),'manual').length?'':'disabled'}>复习已学词</button></div>`:''}
 <div class="topic-tabs" aria-label="题型"><button data-topic="all" aria-pressed="${topic==='all'}">全部</button>${Object.entries(TOPICS).map(([key,label])=>`<button data-topic="${key}" aria-pressed="${key===topic}">${label}</button>`).join('')}</div>
 ${reviewing||material==='dictation'?'':`<div class="library-tools"><button class="text" id="libraryReview">随时复习</button><span>选择词本后可背词、选词起背或默写</span></div>`}
 <input class="search" id="search" aria-label="搜索试卷" placeholder="搜索年份、套卷或题型">
 <div class="deckgrid" id="decklist"></div>`;
 $('#libraryFavorites').onclick=favorites;
 const render=()=>{
  const query=$('#search').value.trim().toLowerCase();
  const decks=activeDecks().filter(deck=>!isNotebook(deck)&&(topic==='all'||topicOf(deck)===topic) && deck.title.toLowerCase().includes(query) &&
   (reviewing?studyWords(deck.words.map(word=>({...word,topic:topicOf(deck)})),'manual').length:material==='all'||(material==='dictation'?deck.words.some(w=>!w.deleted&&!w.suspended):material==='words'?deck.words.length:deck.note)));
  $('#decklist').innerHTML=decks.reverse().map(deck=>reviewing
   ? `<article class="deck"><h3>${esc(deck.title)}</h3><p>${studyWords(deck.words.map(word=>({...word,topic:topicOf(deck)})),'manual').length} 个已学词</p><button class="text" data-manual="${esc(deck.id)}">复习本书</button></article>`
   : card(deck)).join('') || '<p class="muted">暂无资料。</p>';
  bindDecks();
  if(material==='dictation')document.querySelectorAll('[data-deck]').forEach(b=>b.onclick=()=>{const deck=activeDecks().find(d=>d.id===b.dataset.deck);startDictation(deck.id,practiceWords(deck.words,'words',false).length?'words':'sentence');});
  document.querySelectorAll('[data-manual]').forEach(button=>button.onclick=()=>startStudy(button.dataset.manual,'manual'));
 };
 if($('#libraryReview'))$('#libraryReview').onclick=()=>library(topic,true);
 $('#search').oninput=render;
 $('#pageBack').onclick=()=>goBack();
 document.querySelectorAll('[data-material]').forEach(button=>button.onclick=()=>library(topic,false,button.dataset.material));
 if(reviewing){$('#allReview').onclick=()=>startStudy(null,'manual');$('#dueReview').onclick=()=>startStudy(null,'due');}
 document.querySelectorAll('[data-topic]').forEach(button=>button.onclick=()=>library(button.dataset.topic,reviewing,material));
 render();
}

function knowledgeInline(text){
 const colors={'主干':'main','从句':'clause','修饰':'modifier','信号':'signal'};
 return annotationParts(text).map(part=>{
  const tones={'黄':'gold','绿':'mint','蓝':'sky','粉':'rose'};
  const content=part.text.split(/(==[黄绿蓝粉]\|[^=\n]+==)/g).map(fragment=>{
   const highlight=fragment.match(/^==([黄绿蓝粉])\|([^=\n]+)==$/);
   return highlight?'<mark class="note-ink ink-'+tones[highlight[1]]+'">'+lookupHtml(highlight[2])+'</mark>':lookupHtml(fragment);
  }).join('').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/`([^`\n]+)`/g,'<code>$1</code>');
  return part.role?`<span class="syntax-chunk syntax-${colors[part.role]}"><small>${part.role}</small>${content}</span>`:content;
 }).join('');
}
function noteHtml(source, indexed = false, heading = '') {
 const inline=knowledgeInline;
 return noteBlocks(source).map(({title,lines},index)=>{
  if(indexed&&heading&&/一句话技巧|记住这一条|核心技巧/.test(title)&&noteTakeaway(source))return '';
  const tone=/技巧|规则|方法|判断|操作/.test(title)?'rule':/错|注意|陷阱/.test(title)?'caution':/拆解|结构|主干/.test(title)?'syntax':/原句|原文|原例|题干|选项/.test(title)?'source':'plain';
  const body=lines.filter(line=>line.trim()).map(line=>{
   const bullet=line.match(/^\s*(?:[-*•]|\d+[.)、])\s+(.+)/);
   const text=bullet?bullet[1]:line.replace(/^>\s?/,'');
   const chunks=tone==='syntax'?readingChunks(text):[text];
   return `<div class="${bullet?'note-bullet':'note-paragraph'}">${chunks.map(chunk=>`<span class="reading-chunk">${inline(chunk)}</span>`).join('')}</div>`;
  }).join('');
  return `<section class="note-section note-tone-${tone}" ${indexed?`id="note-section-${index}" tabindex="-1"`:''}>${title&&!(index===0&&title===heading)?`<h3>${inline(title)}</h3>`:''}${body}</section>`;
 }).join('');
}

function meaningPromptHtml(word){
 const part=primaryPart(word);
 if(!part)return esc(word.meaning);
 const first=definitionGroups({...word,otherMeanings:''});
 return '<small class="prompt-part">'+esc(part)+'</small>'+first.map((g,i)=>esc((i&&g.part?g.part+' ':'')+g.senses.join('；'))).join('；');
}
function meaningToggleHtml(word){
 return `<button class="meaning-toggle" id="meaningToggle" aria-label="查看详细释义" aria-expanded="false">${meaningPromptHtml(word)}</button>`;
}

function bindMeaningPreview(word){
 const toggle=$('#meaningToggle'),panel=$('#meaningPreview');
 if(!toggle||!panel)return;
 const prompt=$('#showAll');
 toggle.setAttribute('aria-controls',panel.id);
 toggle.onclick=()=>{
  const open=panel.hidden;
  if(open){
   const stored=activeDecks().find(d=>d.id===word.deckId)?.words.find(w=>w.id===word.id);
   const entry={...word,...stored,otherMeanings:additionalMeanings(stored?.meaning||word.meaning,stored?.otherMeanings,word.otherMeanings)};
   panel.innerHTML=`<strong class="preview-english" lang="en">${esc(entry.word)}</strong>${studyAnswerHtml(entry)}`;
   if($('#speakExample'))$('#speakExample').onclick=()=>speak(entry.example,false);
   void enrichStudyWord(entry);
  }
  panel.hidden=!open;
  if(prompt)prompt.hidden=open;
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',open?'收起详细释义':'查看详细释义');
 };
 if(prompt)prompt.onclick=toggle.onclick;
 const stage=toggle.closest('.wordstage');
 if(stage)stage.onclick=e=>{if(e.target===stage||e.target===toggle.closest('.wordcenter')||e.target===toggle.parentElement)toggle.click();};
}
function meaningsHtml(word){
 const groups=definitionGroups(word);
 return '<dl class="meaning dictionary-senses">'+groups.map(({part,senses})=>
  `<div class="definition-row"><dt>${esc(part)}</dt><dd>${senses.map(lookupHtml).join('；')}</dd></div>`).join('')+'</dl>';
}

function lookupHtml(text) {
 return String(text??'').split(/([a-zA-Z]+(?:['’\-][a-zA-Z]+)*)/g).map((part,index)=>
  index%2&&!BASIC_WORDS.has(part.toLowerCase())?`<button class="lookup-word" data-lookup="${esc(part)}">${esc(part)}</button>`:esc(part)).join('');
}
const lookupCache=new Map();
async function requestWords(text,mode='extract') {
 if(location.hostname.endsWith('.github.io'))return organizeDirect({text,key:apiKey,model,mode});
 const response=await fetch('/api/organize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,key:apiKey,model,mode}),signal:AbortSignal.timeout(120000)});
 let result;try{result=await response.json();}catch{throw Object.assign(Error('整理服务返回了无法读取的回复。'),{code:'BAD_RESPONSE'});}
 if(!response.ok)throw Object.assign(Error(result.error||'查询失败，请重试。'),{code:result.code});
 return result;
}
function wordStudyStatus(word){
 if(word.suspended)return '太简单';
 if(!word.reviews)return word.encounters?'学习中':'未学习';
 return word.due<=Date.now()?'待复习':'已安排复习';
}

async function openLookup(term,wordId,deckId) {
 if(spellTokens(term).every(word=>BASIC_WORDS.has(word)))return;
 if(view==='review'&&session&&!session.revealed)session.hint=true;
 deckId||=view==='review'?session?.queue[0]?.deckId:history.state?.route?.id;
 const candidates=lookupForms(term);
 const pool=allWords(true);
 let found=pool.find(word=>word.id===wordId&&word.deckId===deckId) || pool.find(word=>word.word.toLowerCase()===term.toLowerCase()&&word.deckId===deckId);
 for(const candidate of candidates)if(!found)found=pool.find(word=>word.word.toLowerCase()===candidate);
 found ||= lookupCache.get(term.toLowerCase());
 stopPronunciation();
 const dialog=document.createElement('dialog');dialog.className='lookup-dialog';
 dialog.innerHTML=`<div class="dialoghead"><div class="lookup-title"><h2>${esc(term)}</h2><button class="speak" data-pronounce aria-label="朗读单词" title="词典发音">${speakerIcon}</button></div><button class="icon" aria-label="关闭释义">×</button></div><div class="lookup-body" aria-live="polite"></div>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>{stopPronunciation();dialog.remove();};showAppDialog(dialog);
 dialog.querySelector('[data-pronounce]').onclick=()=>speak(term,found?.kind!=='sentence');
 const body=dialog.querySelector('.lookup-body');
 const render=()=>{
  if(!dialog.open)return;
  body.innerHTML=`${found.word.toLowerCase()!==term.toLowerCase()?`<p class="muted">词形：${esc(found.word)}</p>`:''}<p class="lookup-origin">${found.deckTitle?esc(found.deckTitle):'DeepSeek 释义'}${found.deckTitle&&found.kind!=='sentence'?' · '+wordStudyStatus(found):''}</p>${meaningsHtml(found)}
  ${hasOriginalExample(found)?`<div class="examplebox"><p>${highlighted(found.example,found.word)}</p><small>${lookupHtml(found.translation)}</small></div>`:''}
  ${detailsHtml(found)}<div class="quick-actions"><button class="primary" data-lookup-star>${found.starred?'已收藏':'加入收藏'}</button>${found.id?'<button class="secondary" data-lookup-edit>编辑词条</button><button class="text danger" data-lookup-delete>删除词条</button>':''}</div>`;
  body.querySelector('[data-lookup-star]').onclick=()=>{
   const next=structuredClone(data);let deck=next.decks.find(item=>item.id===found.deckId);
   if(!deck){deck=next.decks.find(item=>item.id==='lookup-collection');if(!deck){deck={id:'lookup-collection',title:'查词收藏',exam:{topic:'other',title:'查词收藏'},createdAt:Date.now(),words:[]};next.decks.push(deck);}}
   let item=deck.words.find(word=>word.id===found.id||word.word.toLowerCase()===found.word.toLowerCase());
   if(!item){item={...found,id:'lookup:'+crypto.randomUUID(),reviews:0,due:0,contentAt:Date.now()};delete item.deckId;delete item.deckTitle;deck.words.push(item);}
   item.starred=!item.starred;item.favoriteAt=Date.now();
   if(persist(next)){found={...item,deckId:deck.id,deckTitle:deck.title};render();}
  };
  const remove=body.querySelector('[data-lookup-delete]');if(remove)remove.onclick=()=>{dialog.close();deleteItem(found.deckId,found.id);};
  const edit=body.querySelector('[data-lookup-edit]');
  if(edit)edit.onclick=()=>editWord(found.deckId,found.id,()=>{found=allWords(true).find(word=>word.id===found.id&&word.deckId===found.deckId);render();});
 };
 if(found){const grouped=groupVocabulary(pool.filter(w=>w.deckId===found.deckId&&w.kind!=='sentence')).find(w=>w.id===found.id);if(grouped)found={...found,...grouped};render();return;}
 const query=async()=>{
  body.innerHTML='<p class="muted">正在查询释义…</p>';
  try{
   const result=await requestWords(term);
   const results=normalizeWords(result.words);
   found=results.find(w=>w.word.toLowerCase()===term.toLowerCase())||results.find(w=>candidates.includes(w.word.toLowerCase()));
   if(!found)throw Error('返回的释义与所查单词不匹配，请重新查询。');
   lookupCache.set(term.toLowerCase(),found);render();
  }catch(error){if(!dialog.open)return;body.innerHTML=`<p class="error">${esc(error.message)}</p><button class="secondary" data-lookup-retry>重试</button>`;body.querySelector('button').onclick=query;}
 };
 if(apiKey)await query();
 else{body.innerHTML='<p class="muted">词库中没有这个词。连接 DeepSeek 后可查询释义。</p><button class="secondary" data-lookup-settings>设置 DeepSeek</button>';body.querySelector('button').onclick=openSettings;}
}
document.addEventListener('click',event=>{
 if(event.target.closest('[data-deferred]')){openDeferredWords();return;}
 const importing=event.target.closest('[data-import-kind]');
 if(importing){
  const menu=importing.closest('details');if(menu)menu.open=false;
  const kind=importing.dataset.importKind;
  if(kind==='analysis'){openImport({topic:activeTopic},null,'analysis');return;}
  openImport({topic:kind==='other'?'other':activeTopic==='other'&&kind==='words'?'reading':activeTopic},null,kind==='notes'?'notes':'words');
 }
 document.querySelectorAll('.import-menu[open],.deck-more[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});
 const button=event.target.closest('[data-lookup]');
 if(button){event.stopPropagation();openLookup(button.dataset.lookup,button.dataset.wordId,button.dataset.deckId);}
});

function deckView(id, tab = 'words') {
 const deck = data.decks.find(item=>item.id===id);
 if (!deck||deck.deleted) return library();
 if(isNotebook(deck))return noteView(id);
 rememberRoute({page:'deck',id,tab});
 activeTopic=topicOf(deck);view='library';nav();
 const newCount=studyWords(deck.words.map(word=>({...word,topic:topicOf(deck)}))).length,learnedCount=studyWords(deck.words.map(word=>({...word,topic:topicOf(deck)})),'manual').length,sentences=deck.words.filter(word=>!word.deleted&&word.kind==='sentence');
 const examNote=activeDecks().find(n=>n.id===deck.linkedNoteId&&n.chapter==='真题');
 $('#main').innerHTML=`<button class="text back" id="backLibrary">‹ 返回</button><h1>${esc(deck.title)}</h1>
 ${examNote?`<button class="chapter-hit exam-pin" id="linkedNote">${esc(examNote.title)} ›</button>`:''}
 <div class="deck-actions deck-workflows" data-subject="${activeTopic}"><div class="deck-action-set"><span>记忆</span><div>${newCount?`<button class="primary" id="deckStudy">${activeTopic==='translation'?'词块记忆':'背新词'} · ${newCount}</button>`:''}
 ${(newCount||learnedCount||deck.meaningRound)?`<button class="secondary" id="meaningStudy">${deck.meaningRound?'继续看释义背词':'看释义背词'}</button>`:''}
 ${learnedCount?'<button class="secondary" id="deckReview">复习已学词</button>':''}
 ${deck.words.some(w=>!w.deleted&&!w.suspended&&w.kind!=='sentence')?'<button class="secondary" id="deckQuick">单词速刷</button>':''}</div></div>
 <div class="deck-action-set"><span>默写</span><div>${deck.words.some(w=>!w.deleted&&!w.suspended&&w.kind!=='sentence')?'<button class="secondary" id="phraseDictation">词语默写</button>':''}${activeTopic==='translation'||sentences.length?'<button class="secondary" id="deckDictation">整句默写</button>':''}</div></div>
 <details class="deck-more"><summary>更多 ···</summary><div><button data-deferred>暂缓词</button><button id="renameDeck">编辑标题与分类</button><button id="extendDeck">补充词句</button>${deck.noteBeforeAudit?'<button id="undoDeckNote">恢复整理前笔记</button>':''}<button id="deleteDeck" class="danger">删除词本</button></div></details></div>
 <section class="vocab-list" aria-labelledby="vocabListTitle">
 <div class="vocab-tools"><div class="vocab-heading"><h2 id="vocabListTitle">词表</h2><span id="wordCount"></span></div><label class="vocab-search"><svg class="navicon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input type="search" id="wordSearch" placeholder="搜索单词或释义" aria-label="搜索单词或释义"></label></div>
 ${activeTopic==='translation'?'<label class="inline-check compact-words"><input type="checkbox" id="fullWordList">显示全部词条（含被词块覆盖的短词）</label>':''}
 <div class="vocab-columns" aria-hidden="true"><span>英文</span><span>释义</span><span>背词</span></div>
 <ul id="wordRows" class="vocab-rows" role="list"></ul></section>
 ${sentences.length?`<details class="sentence-list" open><summary>整句练习 · ${sentences.length}</summary>${sentences.map(word=>`<article><p>${esc(word.meaning)}</p><div>${lookupHtml(word.word)}</div><button class="text" data-edit-sentence="${esc(word.id)}">编辑 / 删除</button></article>`).join('')}</details>`:''}
 <details class="supplement-note" open><summary>本题补充笔记</summary>${!examNote&&deck.linkedNoteId&&activeDecks().some(n=>n.id===deck.linkedNoteId)?'<button class="secondary" id="linkedNote">查看统一笔记</button>':''}<button class="text" id="editNote">${deck.note?'编辑补充笔记':'添加补充笔记'}</button>${deck.note?`<div class="note-document">${noteHtml(deck.note,true)}</div>`:'<p class="muted">这里只记录与本题有关的说明。课程知识点可放在学习笔记中。</p>'}</details>`;
 $('#backLibrary').onclick=()=>goBack(()=>library(activeTopic));
 $('#extendDeck').onclick=()=>openImport(deck.exam||{topic:activeTopic},deck.id);
 $('#renameDeck').onclick=()=>editMaterial(id);$('#deleteDeck').onclick=()=>deleteItem(id);
 if($('#deckStudy'))$('#deckStudy').onclick=()=>startStudy(id,'new');
 if($('#meaningStudy'))$('#meaningStudy').onclick=()=>startStudy(id,'meaning');
 if($('#deckReview'))$('#deckReview').onclick=()=>startStudy(id,'manual');
 if($('#phraseDictation'))$('#phraseDictation').onclick=()=>startDictation(id,'words');
 if($('#deckQuick'))$('#deckQuick').onclick=()=>startStudy(id,'quick');
 if($('#deckDictation'))$('#deckDictation').onclick=()=>startDictation(id,'sentence');
 $('#editNote').onclick=()=>editNote(id);
 if($('#linkedNote'))$('#linkedNote').onclick=()=>noteView(deck.linkedNoteId);
 if($('#undoDeckNote'))$('#undoDeckNote').onclick=()=>{const next=structuredClone(data),item=next.decks.find(item=>item.id===id);Object.assign(item,item.noteBeforeAudit,{noteAt:Date.now(),updatedAt:Date.now()});delete item.noteBeforeAudit;if(persist(next))deckView(id);};
 document.querySelectorAll('[data-edit-sentence]').forEach(button=>button.onclick=()=>editSentence(id,button.dataset.editSentence));
 if(!$('#wordRows'))return;
 const render=()=>{
  const query=$('#wordSearch').value.trim().toLowerCase();
  const entries=groupVocabulary((activeTopic==='translation'&&!$('#fullWordList')?.checked?translationUnits(deck.words):deck.words)
   .filter(word=>!word.deleted&&word.kind!=='sentence'));
  const matches=entries.filter(word=>[word.word,word.meaning,word.otherMeanings,word.source,word.forms,...(word.relatedForms||[]),...(word.relatedExpressions||[])].filter(Boolean).join(' ').toLowerCase().includes(query));
  $('#wordCount').textContent=query?`${matches.length} / ${entries.length} 项`:`${entries.length} 项`;
  $('#wordRows').innerHTML=matches.map(word=>{
   const status=wordStudyStatus(word);
   const mainMeaning=definitionGroups({...word,otherMeanings:''})[0]?.senses[0]||word.meaning;
   return `<li class="vocab-entry"><button class="vocab-term" lang="en" title="${status}" data-lookup="${esc(word.word)}" data-word-id="${esc(word.id)}" data-deck-id="${esc(id)}">${esc(word.word)}${word.starred?'<sup class="vocab-star" aria-label="已收藏">★</sup>':''}</button>
    <div class="vocab-gloss">${esc(mainMeaning)}</div>
    ${word.suspended?`<span class="vocab-skipped">${word.suspensionReason==='hard'?'暂缓':'太简单'}</span>`:`<button class="vocab-start" data-start-word="${esc(word.id)}" aria-label="从 ${esc(word.word)} 开始背" title="从这里背"><svg class="navicon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg></button>`}</li>`;
  }).join('')||`<li class="vocab-empty">${query?'没有找到匹配的词条':'暂无词条'}</li>`;
 };
 $('#wordRows').onclick=event=>{const button=event.target.closest('[data-start-word]');if(button){event.stopPropagation();startStudy(id,'from',button.dataset.startWord);}};
 $('#wordSearch').oninput=render;if($('#fullWordList'))$('#fullWordList').onchange=render; render();
}

function editNote(id) {
 const deck=data.decks.find(item=>item.id===id);
 const dialog=document.createElement('dialog');
 dialog.innerHTML=`<div class="dialoghead"><h2>编辑笔记</h2><button class="icon" aria-label="关闭">×</button></div>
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

function editMaterial(id){
 const deck=data.decks.find(item=>item.id===id),note=isNotebook(deck),exam={...deck.exam,topic:topicOf(deck)};
 const dialog=document.createElement('dialog');
 const isExam=!note&&exam.family!=='postgraduate'&&!!exam.year&&!!exam.month&&!!exam.paper;
 const currentYear=new Date().getFullYear();
 dialog.innerHTML=`<div class="dialoghead"><h2>编辑标题与分类</h2><button class="icon" aria-label="关闭编辑">×</button></div><form>
 <label>标题<input name="title" aria-label="材料标题" required maxlength="120" value="${esc(note?noteTitle(deck):deck.title)}"></label>
 <label>分类<select name="topic">${Object.entries(TOPICS).map(([key,label])=>`<option value="${key}" ${key===exam.topic?'selected':''}>${label}</option>`).join('')}</select></label>
 ${note?`${deck.noteKind!=='analysis'?`<label>章节<select name="chapter">${NOTE_CHAPTERS.map(ch=>`<option ${ch===noteChapter(deck)?'selected':''}>${ch}</option>`).join('')}</select></label>`:''}<label>来源<input name="source" maxlength="600" value="${esc(deck.source||'')}" placeholder="年份、套卷、题号或课程名称"></label><label>考点<input name="tags" maxlength="500" value="${esc(knowledgeMeta(deck).tags.join('，'))}" placeholder="多个考点用逗号分隔"></label>`:''}
 ${!isExam?'':`<div class="metadata-exam"><label>年份<select name="year">${Array.from(new Set([String(exam.year||currentYear),...Array.from({length:currentYear-2005},(_,index)=>String(currentYear-index))])).map(year=>`<option ${year===String(exam.year)?'selected':''}>${year}</option>`).join('')}</select></label><label>月份<select name="month"><option value="6" ${String(exam.month)==='6'?'selected':''}>6 月</option><option value="12" ${String(exam.month)==='12'?'selected':''}>12 月</option></select></label><label>套卷<select name="paper">${[1,2,3].map(paper=>`<option value="${paper}" ${String(exam.paper)===String(paper)?'selected':''}>第 ${paper} 套</option>`).join('')}</select></label><label>小题型<select name="part"></select></label></div>`}
 <p class="muted" role="status"></p><button class="primary full" type="submit">保存修改</button></form>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 const form=dialog.querySelector('form'),title=form.elements.title;
 let autoTitle='';
 const update=(resetPart=false)=>{
  if(note||!isExam)return;
  const topic=form.elements.topic.value,parts=PARTS[topic],select=form.elements.part;
  if(resetPart||!select.options.length)select.innerHTML=parts.map(part=>`<option ${part===exam.part?'selected':''}>${esc(part)}</option>`).join('');
  dialog.querySelector('.metadata-exam').hidden=topic==='other';
  const values=Object.fromEntries(new FormData(form));const nextTitle=examTitle(values);
  if(title.value===autoTitle&&topic!=='other')title.value=nextTitle;
  autoTitle=nextTitle;
 };
 form.elements.topic.onchange=()=>update(true);if(isExam){for(const field of ['year','month','paper','part'])form.elements[field].onchange=()=>update();update();}
 form.onsubmit=event=>{event.preventDefault();const values=Object.fromEntries(new FormData(form));if(!values.title.trim())return;
  const next=structuredClone(data),item=next.decks.find(item=>item.id===id);
  item.title=values.title.trim();item.exam=note?{topic:values.topic}:isExam?{...exam,...values}:{...exam,topic:values.topic};item.notebook=note;item.updatedAt=Date.now();
  if(note){if(values.chapter)item.chapter=values.chapter;item.source=values.source.trim();item.tags=values.tags.split(/[,，、\n]/).map(tag=>tag.trim().slice(0,40)).filter(Boolean).slice(0,12);}
  if(persist(next)){dialog.close();note?noteView(id):deckView(id);}
 };
 showAppDialog(dialog);
}

function editSentence(deckId,id){
 const word=data.decks.find(deck=>deck.id===deckId)?.words.find(word=>word.id===id);if(!word)return;
 const dialog=document.createElement('dialog');
 dialog.innerHTML=`<div class="dialoghead"><h2>编辑整句</h2><button class="icon" aria-label="关闭整句编辑">×</button></div><form><label>中文原句<textarea name="meaning" required maxlength="2000" rows="3">${esc(word.meaning)}</textarea></label><label>参考译文<textarea name="word" required maxlength="600" rows="3">${esc(word.word)}</textarea></label><label>其他正确译法（每行一条）<textarea name="alternatives" maxlength="3000" rows="3">${esc((word.alternatives||[]).join('\n'))}</textarea></label><p role="status"></p><div class="actions"><button class="primary" type="submit">保存整句</button><button class="text danger" type="button" data-delete-sentence>删除整句</button></div></form>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 dialog.querySelector('[data-delete-sentence]').onclick=()=>{dialog.close();deleteItem(deckId,id);};
 dialog.querySelector('form').onsubmit=event=>{event.preventDefault();try{
  const fields=Object.fromEntries(new FormData(event.target));const [normalized]=normalizeWords([{...fields,kind:'sentence',source:fields.meaning,alternatives:fields.alternatives.split('\n').map(value=>value.trim()).filter(Boolean)}]);if(!normalized)throw Error('请填写完整的中文原句和英文译文。');
  const next=structuredClone(data),item=next.decks.find(deck=>deck.id===deckId).words.find(word=>word.id===id);Object.assign(item,{word:normalized.word,meaning:normalized.meaning,source:normalized.source,alternatives:normalized.alternatives,contentAt:Date.now()});
  if(persist(next)){dialog.close();deckView(deckId);}
 }catch(error){dialog.querySelector('[role="status"]').textContent=error.message;}};
 showAppDialog(dialog);
}

function favorites() {
 rememberRoute({page:'favorites'});
 view='favorites'; nav();
 const words=uniqueVocabulary(allWords().filter(word=>word.starred).sort((a,b)=>Number(!!a.suspended)-Number(!!b.suspended)),true);
 $('#main').innerHTML=`<button class="text back" id="pageBack">‹ 返回</button><div class="sectionhead"><h1>收藏词 <small class="list-total">${words.length}</small></h1><div class="material-actions"><button class="primary" id="studyFavorites" ${words.some(word=>!word.suspended)?'':'disabled'}>背词</button><button class="secondary" id="meaningFavorites" ${words.some(w=>!w.suspended)?'':'disabled'}>${data.meaningRound?'继续看释义背词':'看释义背词'}</button><button class="secondary" id="writeFavorites" ${words.some(word=>!word.suspended&&word.meaning)?'':'disabled'}>默写</button></div></div>
 ${words.length?`<div class="favorite-finder"><input class="search" id="favoriteSearch" type="search" aria-label="搜索收藏词" placeholder="搜索收藏词、释义或来源"></div><p id="noFavoriteMatch" class="muted" hidden>没有匹配的收藏词。</p><div class="favorite-list">${words.map(word=>`<article class="note-section"><div><strong><button class="lookup-word" data-lookup="${esc(word.word)}" data-word-id="${esc(word.id)}" data-deck-id="${esc(word.deckId)}">${esc(word.word)}</button></strong><p>${esc(word.deckTitle)}${word.suspended?' · 已暂停':''}</p><details open><summary>查看释义</summary><p>${esc(word.meaning)}</p></details></div><button class="text" data-unstar="${esc(word.id)}" data-origin="${esc(word.deckId)}">取消收藏</button></article>`).join('')}</div>`:'<p class="muted">背词时点 ☆，收藏的单词会集中显示在这里。</p>'}`;
 if($('#favoriteSearch'))$('#favoriteSearch').oninput=e=>{
  const query=e.target.value.trim().toLowerCase();let count=0;
  document.querySelectorAll('.favorite-list article').forEach((row,i)=>{const w=words[i];row.hidden=![w.word,w.meaning,w.deckTitle].join(' ').toLowerCase().includes(query);if(!row.hidden)count++;});
  $('#noFavoriteMatch').hidden=count>0;
 };
 $('#studyFavorites').onclick=()=>startStudy(null,'favorites');
 $('#meaningFavorites').onclick=()=>startStudy(null,'favoriteMeaning');
 $('#writeFavorites').onclick=()=>startDictation('@favorites','words');
 $('#pageBack').onclick=()=>goBack();
 document.querySelectorAll('[data-unstar]').forEach(button=>button.onclick=()=>{
  const next=structuredClone(data);
  const word=next.decks.find(deck=>deck.id===button.dataset.origin).words.find(item=>item.id===button.dataset.unstar);
  word.starred=false; word.favoriteAt=Date.now();
  if(persist(next)) favorites();
 });
}



function editWord(deckId,id,onSaved=()=>deckView(deckId)){const w=data.decks.find(d=>d.id===deckId).words.find(w=>w.id===id);const dialog=document.createElement('dialog');dialog.innerHTML=`<div class="dialoghead"><h2>编辑 ${esc(w.word)}</h2><button class="icon" aria-label="关闭">×</button></div>${[['meaning','本篇释义'],['partOfSpeech','本义词性'],['phonetic','音标'],['example','阅读原句'],['translation','原句翻译'],...Object.entries(WORD_DETAILS)].map(([k,label])=>`<label>${label}<textarea data-field="${k}" rows="2">${esc(w[k])}</textarea></label>`).join('')}<label><input id="suspended" type="checkbox" ${w.suspended?'checked':''} style="width:auto"> 暂停学习和复习</label><button class="primary full" id="saveWord">保存修改</button><button class="text danger" id="deleteWord">删除词条</button>`;document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.querySelector('#deleteWord').onclick=()=>{dialog.close();deleteItem(deckId,id);};dialog.querySelector('#saveWord').onclick=()=>{const values={};dialog.querySelectorAll('[data-field]').forEach(i=>values[i.dataset.field]=i.value.slice(0,3000));const next=structuredClone(data);const item=next.decks.find(d=>d.id===deckId).words.find(w=>w.id===id);Object.assign(item,values,{contentAt:Date.now(),exampleStatus:values.example===w.example?item.exampleStatus:''});const suspended=dialog.querySelector('#suspended').checked;if(suspended!==!!item.suspended){item.suspended=suspended;item.suspensionReason=suspended?'easy':'';item.suspensionAt=Date.now();}if(persist(next)){dialog.close();onSaved();}};showAppDialog(dialog);}
const year = new Date().getFullYear();
$('#examYear').innerHTML=Array.from({length:year-2005},(_,index)=>`<option>${year-index}</option>`).join('');
$('#examMonth').value=new Date().getMonth() + 1 >= 12 ? '12' : '6';
$('#examTopic').innerHTML=Object.entries(TOPICS).map(([key,label])=>`<option value="${key}">${label}</option>`).join('');
let draftDocuments=[],draftNote='', parsedSource='', importTarget=null, importMode='words';
const examFields=['year','month','paper','topic','part'];

function selectedExam() {
 if(importMode==='notes'&&!importTarget)return {topic:$('#examTopic').value};
 const exam=Object.fromEntries(examFields.map(field=>[field,$('#exam'+field[0].toUpperCase()+field.slice(1)).value]));
 if(['other','translation'].includes(exam.topic)&&$('#listPurpose').value==='phrases')exam.practiceList=true;
 if(exam.topic==='other')exam.title=$('#customTitle').value.trim()||'其他词汇 · '+today();
 return exam;
}

function refreshExam(part) {
 if(part !== undefined) {
  const parts=PARTS[$('#examTopic').value];
  $('#examPart').innerHTML=parts.map(label=>`<option>${label}</option>`).join('');
  if(parts.includes(part)) $('#examPart').value=part;
 }
 const standalone=importMode==='notes'&&!importTarget;
 $('#examTitle').textContent=standalone?'保存到'+TOPICS[$('#examTopic').value]+'笔记，标题从正文自动提取。':examTitle(selectedExam());
 const custom=$('#examTopic').value==='other';
 $('#listPurpose option[value=words]').textContent=$('#examTopic').value==='translation'?'真题原文与解析':'词汇资料';
 $('#listPurposeField').hidden=standalone||!['translation','other'].includes($('#examTopic').value);
 for(const field of ['Year','Month','Paper','Part'])$('#exam'+field).closest('label').hidden=custom||standalone;
 $('#customTitleField').hidden=!custom||standalone;
 $('.exam-fields').classList.toggle('custom-fields',custom);
 $('#promptPurpose').textContent=$('#examTopic').value==='translation'?'选好套卷，复制提示词给豆包。真题笔记、词块和整句默写可一起导入。':$('#examTopic').value==='reading'?'覆盖原文、题干和选项。词汇、笔记与长难句一次导入，分别归档。':'提取重点词汇、材料原句和助记。课程技巧请单独导入笔记。';
 if(custom)$('#promptPurpose').textContent='支持词表和中英对照短语。导入后可背词、速刷或看中文默写。';
 if(!$('#noteSample').hidden) renderNoteSample();
}

$('#examTopic').onchange=()=>refreshExam('');
 $('#customTitle').oninput=()=>refreshExam();
for(const field of ['Year','Month','Paper','Part']) $('#exam'+field).onchange=()=>refreshExam();

function openImport(exam = {}, target = null, mode = 'words') {
 if(mode==='notes'&&!target)return openKnowledgeImport(exam.topic||activeTopic);
 if(mode==='analysis')return openKnowledgeImport(exam.topic||activeTopic,'analysis');
 if($('#aiParse').disabled) return;
 importTarget=target;
 importMode=mode;
 const notesOnly=mode==='notes';
 $('#importDialog').classList.toggle('note-only',notesOnly);
 $('#importHeading').textContent=notesOnly?'导入笔记':'导入词汇与阅读资料';
 $('#importWordFields').hidden=notesOnly;
 $('.parse-actions').hidden=notesOnly;
 $('#noteTools').hidden=!notesOnly;
 $('#preview').hidden=notesOnly;
 $('#importStatus').hidden=true;
 $('#noteSample').hidden=true;
 $('#noteExample').setAttribute('aria-expanded','false');
 $('#noteExample').textContent='看格式';
 $('#noteInput').open=true;
 $('#confirmImport').textContent=notesOnly?'保存笔记':'保存资料';
 $('#confirmImport').hidden=notesOnly?false:!(draft.length||draftDocuments.length||draftNote||(!$('#raw').value.trim()&&$('#rawNote').value.trim()));
 for(const field of ['year','month','paper']) {
  if(exam[field]) $('#exam'+field[0].toUpperCase()+field.slice(1)).value=exam[field];
 }
 $('#examTopic').value=exam.topic || activeTopic;
 $('#customTitle').value=exam.title||'';
 $('#listPurpose').value=exam.practiceList?'phrases':'words';
 refreshExam(exam.part || '');
 $('#parse').textContent='直接解析词表';
 showAppDialog($('#importDialog'));
}

function preview(rows,page=0) {
 const pageSize=30;page=Math.max(0,Math.min(page,Math.ceil(rows.length/pageSize)-1));
 const offset=page*pageSize;
 draft=rows;
 const notes=[draftNote,$('#rawNote').value.trim()].filter(Boolean).join('\n\n');
 $('#confirmImport').hidden=!(draft.length || draftDocuments.length || notes || importTarget);
 $('#preview').innerHTML=`<div class="previewcount"><h3>检查导入资料</h3><small>${rows.length} 项${rows.some(w=>w.kind==='sentence')?` · ${rows.filter(w=>w.kind==='sentence').length} 个整句`:''}${notes?' · 含笔记':''}${draftDocuments.length?' · '+draftDocuments.length+' 条笔记 / 分析':''}</small></div>
 ${rows.length?`<div class="tablewrap"><table><thead><tr><th>单词</th><th>释义</th><th>例句</th><th></th></tr></thead><tbody>
 ${rows.slice(offset,offset+pageSize).map((word,localIndex)=>{const index=offset+localIndex;return `<tr>${['word','meaning','example'].map(field=>`<td><input data-index="${index}" data-field="${field}" aria-label="第 ${index+1} 项 ${field}" value="${esc(word[field])}"></td>`).join('')}<td><button class="text" data-remove="${index}">移除</button></td></tr>`}).join('')}
 </tbody></table>${rows.length>pageSize?`<div class="actions"><button class="text" id="prevPreview" ${page?'':'disabled'}>上一页</button><span>${page+1} / ${Math.ceil(rows.length/pageSize)}</span><button class="text" id="nextPreview" ${offset+pageSize<rows.length?'':'disabled'}>下一页</button></div>`:''}</div>`:''}${notes?`<details class="preview-note" open><summary>预览笔记</summary>${noteHtml(notes.slice(0,50000))}</details>`:''}${draftDocuments.map(doc=>`<details class="knowledge-preview" open><summary>${doc.noteKind==='analysis'?'长难句':'笔记'} · ${esc(doc.title)}</summary>${noteHtml(doc.note)}${noteChecks(doc)}</details>`).join('')}`;
 $('#preview').querySelectorAll('input').forEach(input=>input.oninput=()=>draft[+input.dataset.index][input.dataset.field]=input.value);
 if($('#prevPreview'))$('#prevPreview').onclick=()=>preview(draft,page-1);
 if($('#nextPreview'))$('#nextPreview').onclick=()=>preview(draft,page+1);
 document.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>preview(draft.filter((_,index)=>index!==+button.dataset.remove),page));
}

function status(text,error=true,scroll=true) {
 const element=$('#importStatus');
 element.textContent=text; element.hidden=false; element.className=error?'import-error':'import-success';
 if(!scroll)return;
 requestAnimationFrame(()=>{
  const target=!error&&$('.previewcount')?$('.previewcount'):element;
  target.scrollIntoView({behavior:'instant',block:'nearest'});
 });
}

function resetImportResult() {
 draft=[]; draftDocuments=[];draftNote=''; parsedSource='';
 $('#preview').innerHTML=''; $('#confirmImport').hidden=true; $('#importStatus').hidden=true;
}

$('#raw').addEventListener('input',resetImportResult);
$('#rawNote').addEventListener('input',()=>{
 if(importMode!=='notes' && !$('#preview').innerHTML && !$('#raw').value.trim()) $('#confirmImport').hidden=!$('#rawNote').value.trim();
});

$('#confirmImport').onclick=()=>saveImport(false);
function saveImport(completeOnly){
 try {
  const notesOnly=importMode==='notes';
  if(!notesOnly && $('#raw').value.trim() && parsedSource!==$('#raw').value) throw Error('请先解析词表。');
  const normalized=!notesOnly && draft.length?normalizeWords(draft):[];
  const missing=normalized.filter(word=>!word.meaning),words=normalized.filter(word=>word.meaning);
  if(missing.length&&(!completeOnly||!words.length)){
   const index=normalized.indexOf(missing[0]);
   preview(normalized,Math.floor(index/30));
   status(`第 ${index+1} 项「${missing[0].word}」缺少中文释义，共 ${missing.length} 项待补。`,true,false);
   const field=$('#preview').querySelector(`[data-index="${index}"][data-field="meaning"]`);
   field.setAttribute('aria-invalid','true');field.placeholder='填写中文释义';field.focus();field.scrollIntoView({block:'center'});
   if(words.length){
    const partial=document.createElement('button');partial.className='secondary';partial.textContent=`先保存完整的 ${words.length} 项`;
    partial.onclick=()=>saveImport(true);field.closest('td').append(partial);
   }
   return;
  }
  const pasted=$('#rawNote').value.trim();
  const note=[notesOnly?'':draftNote,splitImport(pasted).noteText || pasted].filter(Boolean).join('\n\n');
  if(note.length>50000) throw Error('笔记超过 5 万字，请拆开保存。');
  if(!words.length&&!draftDocuments.length&&!note&&!importTarget) throw Error('请粘贴词汇或笔记。');
  const exam=selectedExam(),standalone=!words.length&&!!note&&!importTarget;
  const title=standalone?(noteSections(note)[0]?.title||TOPICS[exam.topic]+'笔记 · '+today()).slice(0,120):examTitle(exam);
  const next=structuredClone(data);
  let deck=next.decks.find(item=>item.id===importTarget) || (!standalone&&next.decks.find(item=>!isNotebook(item)&&!item.deleted&&(item.title===title||materialKey(item)&&materialKey(item)===materialKey({exam,words:[{}]}))));
  const now=Date.now();
  if(!deck&&(words.length||note||importTarget)){
   deck={id:standalone?'note:'+crypto.randomUUID():'book:'+crypto.randomUUID(),title,exam,notebook:standalone,createdAt:now,updatedAt:now,words:[]};
   next.decks.push(deck);
  }
  if(deck?.deleted){deck.deleted=false;deck.deletionAt=now;}
  if(importTarget&&deck)deck.updatedAt=now;
  for(const word of words){
   const existing=deck.words.find(item=>vocabularyKey(item)===vocabularyKey(word)&&(item.kind==='sentence')===(word.kind==='sentence')
    &&(item.source||'')===(word.source||'')&&(item.sourceIndex||0)===(word.sourceIndex||0)) || (word.kind==='sentence'&&draftDocuments.some(n=>n.chapter==='真题')&&deck.words.find(item=>item.kind==='sentence'&&item.sourceIndex===word.sourceIndex&&item.meaning===word.meaning));
   if(existing){
    if(!existing.meaning)existing.meaning=word.meaning;
    existing.otherMeanings=additionalMeanings(existing.meaning,existing.otherMeanings,word.meaning,word.otherMeanings);
    const keepExample=word.exampleSource==='generated'&&existing.exampleSource!=='generated'&&hasOriginalExample(existing);
    for(const [key,value] of Object.entries(word)){
     if(['meaning','otherMeanings','example','exampleSource','exampleStatus','translation'].includes(key))continue;
     if(Array.isArray(value)?value.length:typeof value==='string'?value.trim():value)existing[key]=value;
    }
    if(word.example&&!keepExample)Object.assign(existing,{example:word.example,exampleSource:word.exampleSource,exampleStatus:word.exampleStatus,translation:word.translation||(existing.example===word.example?existing.translation:'')});
    existing.contentAt=now;if(existing.deleted){existing.deleted=false;existing.deletionAt=now;}
   }else{
    deck.words.push({...word,id:deck.id+':'+encodeURIComponent(word.word.toLowerCase()+(word.source?'|'+word.source:'')+(word.sourceIndex?'|#'+word.sourceIndex:'')),reviews:0,due:0,contentAt:now});
   }
  }
  if(note){
   const combined=deck.note && deck.note!==note ? deck.note+'\n\n'+note : note;
   if(combined.length>50000) throw Error('合并后的笔记超过 5 万字，请先编辑原笔记。');
   deck.note=combined; deck.noteAt=now;
  }
  let firstDocument;
  for(const document of draftDocuments){
   const paper=deck&&document.chapter==='真题'&&exam.topic==='translation';
   const matching=next.decks.find(item=>!item.deleted&&isNotebook(item)&&
    ((paper&&item.id===deck.linkedNoteId&&item.chapter==='真题'&&item.exam?.year===document.exam.year&&item.exam?.month===document.exam.month&&item.exam?.paper===document.exam.paper&&draftDocuments.filter(n=>n.chapter==='真题').length===1)||
     (item.title===document.title&&item.note===document.note&&item.noteKind===document.noteKind&&topicOf(item)===topicOf(document))));
   const id=matching?.id||(document.noteKind==='analysis'?'analysis:':'note:')+crypto.randomUUID();
   firstDocument??=id;
   if(!matching)next.decks.push({...document,source:document.source||(exam.topic==='other'?'':title),id,createdAt:now,updatedAt:now,noteAt:now});
   else if(paper)Object.assign(matching,document,{updatedAt:now,noteAt:now});
   if(paper){deck.linkedNoteId=id;deck.updatedAt=now;}
  }
  if(!persist(next))return;
  if(missing.length){
   importTarget=deck.id;draftDocuments=[];draftNote='';$('#rawNote').value='';
   parsedSource=JSON.stringify({words:missing},null,2);$('#raw').value=parsedSource;
   preview(missing);status(`已保存 ${words.length} 项，剩余 ${missing.length} 项可继续补释义。`,false);return;
  }
  $('#importDialog').close();
  if(!notesOnly) $('#raw').value='';
  $('#rawNote').value=''; $('#noteInput').open=false;
  resetImportResult(); importTarget=null; toast(notesOnly?'笔记已保存':'资料已保存');
  if(deck)deckView(deck.id,words.length?'words':'notes');else if(firstDocument){const first=next.decks.find(n=>n.id===firstDocument);if(first.noteKind==='analysis')noteView(firstDocument);else readNotebook(topicOf(first),firstDocument);}
 }catch(error){status(error.message);}
};

$('#selectWordFile').onclick=()=>$('#wordFile').click();
$('#wordFile').onchange=async()=>{
 const input=$('#wordFile'),file=input.files[0];if(!file)return;
 const dialog=$('#importDialog'),token=dialog.dataset.historyToken;
 const controls=[...dialog.querySelectorAll('button:not(.close),select,textarea,input')];
 const disabled=controls.map(control=>control.disabled);
 controls.forEach(control=>control.disabled=true);
 try{
  const value=await readStudyDocument(file,message=>status(message,false));
  if(!dialog.open||dialog.dataset.historyToken!==token)return;
  $('#raw').value=value;resetImportResult();
  if($('#examTopic').value==='other'&&!$('#customTitle').value.trim()){
   $('#customTitle').value=file.name.replace(/\.[^.]+$/,'').slice(0,120);
   $('#customTitle').dispatchEvent(new Event('input'));
  }
  const sourceText=$('#raw').value;
  const local=parseNumberedList(sourceText);
  if(local){parsedSource=sourceText;preview(local);status(`已在本机识别 ${local.length} 个词条，可以保存。也可用 DeepSeek 按原文整理和补充。`,false);}
  else status('已读取 '+file.name+'。可直接解析或用 DeepSeek 整理。',false);
 }catch(error){if(dialog.open&&dialog.dataset.historyToken===token)status(error.message);}
 finally{controls.forEach((control,i)=>control.disabled=disabled[i]);input.value='';}
};
$('#parse').onclick=()=>{
 resetImportResult();
 try{
  const input=$('#raw').value;
  const imported=splitImport(input);
  let words=[];
  if(imported.wordText.trim() && imported.wordText!=='[]') words=parseText(imported.wordText);
  draftDocuments=[...normalizeKnowledge(imported.documents||[],{topic:$('#examTopic').value,kind:'note',exam:selectedExam()}),...normalizeKnowledge(imported.analyses||[],{topic:$('#examTopic').value,kind:'analysis',origin:'derived'})];draftNote=draftDocuments.length?'':imported.noteText;
  if(!words.length&&!draftDocuments.length&&!draftNote&&!$('#rawNote').value.trim()&&!importTarget) throw Error('请粘贴词汇或笔记。');
  parsedSource=input; preview(alignPaperPractice(words,draftDocuments));
  status('已整理，请检查后保存。',false);
 }catch(error){status(error.message);}
};

let batchCache={input:'',model:'',parts:new Map()};
$('#aiParse').onclick=async()=>{
 if(parsedSource!==$('#raw').value)resetImportResult();
 const input=$('#raw').value;
 if(!input.trim()){status('请先粘贴词表内容。');return;}
 if(!draft.length){
  try{const local=parseNumberedList(input);if(local){parsedSource=input;preview(local);}}catch{}
 }
 if(!apiKey){status(draft.length?'词表可以直接保存。使用 AI 整理需要在设置中填写 DeepSeek Key。':'请先在设置中保存 DeepSeek API Key。');return;}
 if(batchCache.input!==input||batchCache.model!==model)batchCache={input,model,parts:new Map()};
 const cachedRequest=async (part,mode)=>{
  if(!$('#importDialog').open)throw Error('已停止整理。');
  if(batchCache.parts.has(part))return batchCache.parts.get(part);
  const result=await requestWords(part,mode);batchCache.parts.set(part,result);return result;
 };
 const button=$('#aiParse');
 $('#confirmImport').disabled=true;
 $('#preview').inert=true;
 button.disabled=true; $('#selectWordFile').disabled=true; button.textContent='解析中…';
 $('#parse').disabled=true; $('#raw').disabled=true; $('#example').disabled=true;
 status('正在识别文档结构…',false);
 try{
  const imported=splitImport(input);
  const numbered=parseNumberedList(imported.wordText);
  const entries=numberedEntries(imported.wordText,numbered);
  const progress=(done,total)=>status(`DeepSeek 已整理 ${done} / ${total} 批`,false,false);
  let words=[];
  const exam=selectedExam(),paperImport=exam.topic==='translation'&&!exam.practiceList;
  if(paperImport&&imported.documents?.some(n=>n.chapter==='真题')&&imported.wordText!=='[]'){
   words=parseText(imported.wordText);
  }else if(paperImport&&!numbered&&!/^\s*[\[{]/.test(imported.wordText)&&!imported.documents?.length){
   status('正在整理翻译笔记和同版默写…',false);
   const result=await requestWords('归档套卷：'+examTitle(exam)+'\n'+imported.wordText,'examTranslation');
   words=result.words;imported.documents=result.notes;
  }else if(entries){
   // Associate by the source entry; edited or removed preview rows stay as the user left them.
   if(!draft.length){draft=numbered.map(row=>({...row}));parsedSource=input;}
   const originals=new Map(draft.map(row=>[row.word.toLowerCase(),row]));
   const rows=numbered.map(row=>originals.get(row.word.toLowerCase()));
   const apply=patches=>{
    for(const {id,...patch} of patches){
     const row=rows[id];if(!row)continue;
     for(const [field,value] of Object.entries(patch)){
      if(field==='exampleSource')continue;
      if(field==='translation'&&patch.example&&row.example&&row.example!==patch.example)continue;
      if(field==='otherMeanings'){row.otherMeanings=additionalMeanings(row.meaning,row.otherMeanings,value);continue;}
      if(row[field]&&field!=='meaning')continue;
      if(field==='meaning'&&row.meaning!==numbered[id].meaning)continue;
      if(field==='meaning')row.otherMeanings=additionalMeanings(value,row.otherMeanings,row.meaning);
      row[field]=value;
      if(field==='example')row.exampleSource=patch.exampleSource;
     }
    }
   };
   await collectVocabulary(JSON.stringify(entries),part=>cachedRequest(part,'supplement'),progress,apply);
   words=draft;
  }else if(imported.wordText!=='[]'){
   words=await collectVocabulary(imported.wordText,part=>cachedRequest(part,'extract'),progress);
   // Arbitrary table columns must be interpreted from their headings by the model.
   if(numbered||/^\s*[\[{]/.test(imported.wordText)){
    let known=numbered||[];try{known=parseText(imported.wordText);}catch{}
    words=preserveInputExamples(words,known);
   }
  }
  draftDocuments=[...normalizeKnowledge(imported.documents||[],{topic:$('#examTopic').value,kind:'note',exam:selectedExam()}),...normalizeKnowledge(imported.analyses||[],{topic:$('#examTopic').value,kind:'analysis',origin:'derived'})];draftNote=draftDocuments.length?'':imported.noteText; parsedSource=input; preview(words.length?alignPaperPractice(normalizeWords(words),draftDocuments):[]);
  status('整理完成，请核对 AI 补充内容。',false);
 }catch(error){if(draft.length)preview(draft);status((error.name==='TimeoutError'?'整理超时。':error.message)+(draft.length?' 已识别的词表仍可保存。':'')+(batchCache.parts.size?' 再点 DeepSeek 会继续已完成的进度。':''));}
 finally{
  $('#confirmImport').disabled=false;$('#preview').inert=false;button.disabled=false; $('#selectWordFile').disabled=false; button.textContent='DeepSeek 解析';
  $('#parse').disabled=false; $('#raw').disabled=false; $('#example').disabled=false;
 }
};

const sample='scenario | n. 情景；可能发生的情况\npersist | v. 坚持；持续\nimplication | n. 可能的影响；含义';
$('#example').onclick=()=>{
 resetImportResult();
 const topic=$('#examTopic').value;
 if(topic==='listening'||topic==='translation'){
  const listening=topic==='listening';
  const words=listening?[{word:'rule out',meaning:'排除（某种可能）',example:'',translation:'',collocations:'rule out the possibility',distinctions:'rule out 排除；find out 查明'}]:
   [{word:'take into account',meaning:'把……考虑在内',example:'',translation:'',alternatives:['take account of'],mnemonic:'联想助记：在心里的账本里给这个因素留一栏。',collocations:'take the cost into account：把成本考虑在内',synonyms:'consider：考虑，后面直接接宾语',distinctions:'take into account 强调纳入考虑；account for 表示解释原因或占比。'},
    {word:'preserve traditional culture',meaning:'保护传统文化',example:'',translation:'',forms:'preservation n. 保护；保存',collocations:'preserve cultural heritage：保护文化遗产',distinctions:'preserve 强调保护、留存；reserve 强调预留或预订。'}];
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

function showPrompt(prompt,title='豆包提示词'){
 const dialog=document.createElement('dialog');dialog.className='prompt-dialog';
 dialog.innerHTML=`<div class="dialoghead"><h2>${esc(title)}</h2><button class="icon" aria-label="关闭提示词">×</button></div><p class="muted">点复制后，直接粘贴给豆包，再附上材料。</p><div class="prompt-copybar"><button class="primary" data-copy-prompt>复制提示词</button><span class="prompt-status" role="status"></span></div><pre class="prompt-content">${esc(prompt)}</pre>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();showAppDialog(dialog);
 const copy=async()=>{const status=dialog.querySelector('.prompt-status');status.textContent='正在复制…';let timer;
  try{await Promise.race([navigator.clipboard.writeText(prompt),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),1800);})]);if(dialog.open)status.textContent='已复制';}
  catch{if(!dialog.open)return;const hidden=document.createElement('textarea');hidden.value=prompt;hidden.setAttribute('aria-hidden','true');hidden.style.cssText='position:fixed;left:-9999px;top:0;opacity:0';dialog.append(hidden);hidden.focus();hidden.select();let copied=false;try{copied=document.execCommand('copy');}catch{}hidden.remove();window.getSelection()?.removeAllRanges();dialog.querySelector('[data-copy-prompt]').focus();status.textContent=copied?'已复制':'浏览器阻止了复制，可长按下方文字复制。';}
  finally{clearTimeout(timer);}
 };
 dialog.querySelector('[data-copy-prompt]').onclick=copy;
}
function openPrompt(mode){showPrompt(doubaoPrompt(selectedExam(),mode),mode==='notes'?'笔记提示词':'词表整理提示词');}
$('#prompt').onclick=()=>openPrompt('words');

function renderNoteSample(){
 $('#noteSample').innerHTML=noteHtml('## 知识点名称\n### 什么时候用\n粘贴老师讲到的适用情况。\n### 怎么做\n按步骤整理原讲解。\n### 原句与解析\n保留材料原句及参考译文，没有原句则留空。\n### 易错点\n记录材料里指出的错误及原因。');
}

$('#noteExample').onclick=()=>{
 const sample=$('#noteSample'), open=sample.hidden;
 sample.hidden=!open;
 if(open) renderNoteSample();
 $('#noteExample').setAttribute('aria-expanded',String(open));
 $('#noteExample').textContent=open?'收起格式':'看格式';
};

$('#notePrompt').onclick=()=>openPrompt('notes');



function demo(){const id=crypto.randomUUID(),next=structuredClone(data);next.decks.push({id,title:'体验词本 · 阅读示例',demo:true,createdAt:Date.now(),words:parseText(sample).map(w=>({...w,id:crypto.randomUUID(),reviews:0,due:0}))});if(persist(next))startStudy(id);}
let randomOrder=false,lastQuick='flash';
try{randomOrder=localStorage.getItem('yedu-random-order')==='on';const saved=localStorage.getItem('yedu-quick-mode');if(['quiz','flash','reverseFlash','reverseQuiz'].includes(saved))lastQuick=saved;}catch{}
function shuffle(items){
 for(let i=items.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[items[i],items[j]]=[items[j],items[i]];}
 return items;
}
let studyRun;
const quickWordKey=w=>JSON.stringify([w.deckId,w.id]);
function saveQuickProgress(current){
 const key=studyRun.key+current.quick;
 const snapshot={trail:current.trail,back:current.back,order:current.queue.map(quickWordKey),pool:current.choicePool.map(quickWordKey),done:current.done,
  hits:current.hits,misses:current.misses,answers:current.answers,picked:current.picked,revealed:current.revealed,reference:current.reference};
 try{localStorage.setItem(key,JSON.stringify(snapshot));}catch{if(!studyRun.storageWarning){studyRun.storageWarning=true;toast('本轮进度已保留，当前设备未能保存速刷记录。');}}
}
function quickSession(format,fresh=false){
 const base=studyRun.normal,queue=[...studyRun.order];
 const current={...base,trail:[],back:0,quick:format,queue,initial:queue.length,done:0,hits:0,misses:0,revealed:false,hint:false,answers:null,picked:null,reference:null};
 if(fresh)return current;
 try{
  const saved=JSON.parse(localStorage.getItem(studyRun.key+format));
  if(!saved||!Array.isArray(saved.order)||!Array.isArray(saved.pool))return current;
  const available=new Map(queue.map(w=>[quickWordKey(w),w])),previous=new Set(saved.pool);
  current.queue=[...new Set(saved.order)].map(k=>available.get(k)).filter(Boolean);
  current.queue.push(...queue.filter(w=>!previous.has(quickWordKey(w))));
  current.done=queue.length-current.queue.length;
  current.hits=Number.isInteger(saved.hits)?saved.hits:0;current.misses=Number.isInteger(saved.misses)?saved.misses:0;
  restoreBrowseTrail(current,saved);
  const first=current.queue[0];
  if(first&&saved.order[0]===quickWordKey(first)&&(format.startsWith('reverse')?JSON.stringify([first.word,first.meaning]):first.meaning)===saved.reference){
   current.answers=Array.isArray(saved.answers)&&saved.answers.every(v=>typeof v==='string')?saved.answers:null;
   current.picked=Number.isInteger(saved.picked)?saved.picked:null;
   current.revealed=!!saved.revealed;
  }
 }catch{}
 return current;
}
function switchStudyFormat(format){
 if(format==='normal'||format==='meaning'){
  session=studyRun.normal;session.reverse=format==='meaning';session.hint=false;stopPronunciation();
  if(session.reverse&&session.deckId&&['new','manual','from'].includes(studyRun.mode)&&!session.trackMeaning){
   const deck=activeDecks().find(d=>d.id===session.deckId);
   session.trackMeaning=true;session.bookmarkAt=deck.meaningRoundAt||0;
   // The user changed direction on the open card. Keep that card as the resume point.
   saveMeaningRound(session);
  }
  try{localStorage.setItem('yedu-reverse:'+ (session.deckId||'all'),session.reverse?'on':'off');}catch{}
 }
 else{
  if(!studyRun.formats.has(format))studyRun.formats.set(format,quickSession(format));
  session=studyRun.formats.get(format);lastQuick=format;
  try{localStorage.setItem('yedu-quick-mode',format);}catch{}
 }
 renderReview();
}
function openStudySettings(word){
 const dialog=$('#studySettingsDialog');
 $('#studyAutoVoice').checked=autoVoice;$('#studyRandom').checked=randomOrder;$('#studyFormat').value=session.quick?(/quiz/i.test(session.quick)?'quiz':'flash'):'normal';
 $('#studyDirection').value=(session.quick?session.quick.startsWith('reverse'):session.reverse)?'reverse':'forward';
 $('#editCurrent').disabled=!word;
 $('#studyRandom').onchange=e=>{
  randomOrder=e.target.checked;
  const [first,...remaining]=session.queue;
  if(first)session.queue=[first,...(randomOrder?shuffle(remaining):remaining.sort((a,b)=>a.bookOrder-b.bookOrder))];
  if(session.quick)saveQuickProgress(session);else saveMeaningRound(session);
  try{localStorage.setItem('yedu-random-order',randomOrder?'on':'off');}catch{}
 };
 $('#studyDirection').onchange=$('#studyFormat').onchange=()=>{
  const reverse=$('#studyDirection').value==='reverse',format=$('#studyFormat').value;
  stopPronunciation();switchStudyFormat(!reverse?format:({normal:'meaning',flash:'reverseFlash',quiz:'reverseQuiz'})[format]);
  const next=session.queue[0];$('#editCurrent').disabled=!next;
  $('#editCurrent').onclick=()=>next&&editWord(next.deckId,next.id,renderReview);
 };
 $('#editCurrent').onclick=()=>word&&editWord(word.deckId,word.id,renderReview);
 showAppDialog(dialog);
}
function openDeferredWords(){
 const dialog=document.createElement('dialog');
 dialog.innerHTML='<div class="dialoghead"><h2>暂缓词</h2><button class="icon" aria-label="关闭">×</button></div><div class="deferred-list"></div>';
 document.body.append(dialog);
 const render=()=>{
  const seen=new Set(),rows=allWords().filter(w=>{
   const key=vocabularyKey(w);
   if(!w.suspended||w.suspensionReason!=='hard'||seen.has(key))return false;
   seen.add(key);return true;
  }).sort((a,b)=>b.suspensionAt-a.suspensionAt);
  const list=dialog.querySelector('.deferred-list');
  list.innerHTML=rows.map((w,i)=>`<div><span><strong>${esc(w.word)}</strong><br>${meaningPromptHtml(w)}</span><button class="secondary" data-resume="${i}">恢复</button></div>`).join('')||'<p>暂无暂缓词。</p>';
  list.onclick=e=>{
   const button=e.target.closest('[data-resume]');if(!button)return;
   const w=rows[Number(button.dataset.resume)],next=structuredClone(data);
   const item=next.decks.find(d=>d.id===w.deckId)?.words.find(v=>v.id===w.id);
   if(!item)return;
   Object.assign(item,{suspended:false,suspensionReason:'',suspensionAt:Date.now()});
   if(persist(next)){render();toast('已恢复学习');}
  };
 };
 dialog.querySelector('.icon').onclick=()=>dialog.close();
 dialog.onclose=()=>{dialog.remove();const route=renderedRoute;if(route?.page==='deck')deckView(route.id,route.tab);else if(route?.page==='library')restoreRoute(route);};
 render();showAppDialog(dialog);
}
function pauseCard(word,reason){
 const next=structuredClone(data);
 const item=next.decks.find(d=>d.id===word.deckId&&!d.deleted)?.words.find(w=>w.id===word.id&&!w.deleted);
 if(!item)return false;
 Object.assign(item,{suspended:true,suspensionReason:reason,suspensionAt:Date.now()});
 if(!persist(next))return false;
 stopPronunciation();if(reason==='hard')toast('已放入暂缓词');return true;
}
const hardAction='<button class="easy-action" id="hard">太难</button>';
const easyAction='<button class="easy-action" id="easy">太简单</button>';
function restoreBrowseTrail(round,saved){
 round.trail=Array.isArray(saved.trail)?saved.trail.filter(k=>typeof k==='string'):[];
 round.back=Math.min(round.trail.length,Math.max(0,Number(saved.back)||0));
}

function studyFavoriteButton(word){return `<button class="tool" id="favorite" aria-label="${word.starred?'取消收藏':'收藏单词'}" aria-pressed="${!!word.starred}">${word.starred?'★':'☆'}</button>`;}
function bindStudyFavorite(word){
 $('#favorite').onclick=()=>{
  const next=structuredClone(data);
  const item=next.decks.find(deck=>deck.id===word.deckId).words.find(item=>item.id===word.id);
  item.starred=!item.starred;item.favoriteAt=Date.now();
  if(persist(next)) {
   const button=$('#favorite');
   button.textContent=item.starred?'★':'☆';
   button.setAttribute('aria-pressed',item.starred);button.setAttribute('aria-label',item.starred?'取消收藏':'收藏单词');
   button.setAttribute('aria-label',item.starred?'取消收藏':'收藏单词');
  }
 };
}
function studyArrows(round,progress=''){
 return `<div class="study-arrow-row"><button type="button" class="study-arrow prev" aria-label="上一个" ${round.trail?.length>round.back?'':'disabled'}>‹</button>${progress}<button type="button" class="study-arrow next" aria-label="下一个" ${round.back||round.queue.length>1?'':'disabled'}>›</button></div>`;
}

function recordVisit(round,word){
 const key=quickWordKey(word);
 round.trail=[...(round.trail||[]).filter(k=>k!==key),key];
 round.back=0;
}

function bindStudyArrows(round){
 const prev=$('.study-arrow.prev'),next=$('.study-arrow.next');
 if(!prev||!next)return;
 function move(direction){
  if(animating||session!==round)return;
  if(direction<0&&!round.back&&round.queue.length>1&&round.trail.at(-1)===quickWordKey(round.queue.at(-1))){
   round.queue.unshift(round.queue.pop());round.trail.pop();
   Object.assign(round,{revealed:false,hint:false,grade:null,picked:null,answers:null,reference:null});
  }else if(direction<0)round.back++;
  else if(round.back)round.back--;
  else if(round.queue.length>1){
   const word=round.queue.shift();recordVisit(round,word);round.queue.push(word);
   Object.assign(round,{revealed:false,hint:false,grade:null,picked:null,answers:null,reference:null});
  }
  if(round.quick)saveQuickProgress(round);else saveMeaningRound(round);
  renderReview(true);
 }
 prev.onclick=()=>move(-1);next.onclick=()=>move(1);
}

function renderPastStudyCard(round){
 const words=new Map(allWords().filter(w=>!w.suspended).map(w=>[quickWordKey(w),w]));
 round.trail=round.trail.filter(k=>words.has(k));round.back=Math.min(round.back,round.trail.length);
 if(!round.back)return false;
 const word=words.get(round.trail[round.trail.length-round.back]);
 $('#main').innerHTML=`<section class="review recall-page"><div class="reviewtop"><button class="text" id="exitStudy">退出</button><span>回看</span>${studyFavoriteButton(word)}</div>${studyArrows(round)}<div class="wordstage"><div class="wordcenter"><h1 class="word">${esc(word.word)}</h1></div><div class="answer">${studyAnswerHtml(word)}</div></div><div class="studycontrols"><button class="nextword" id="returnToStudy">回到当前词</button></div></section>`;
 $('#exitStudy').onclick=exitReview;
 if($('#speakExample'))$('#speakExample').onclick=()=>speak(word.example,false);
 $('#returnToStudy').onclick=()=>{round.back=0;if(round.quick)saveQuickProgress(round);else saveMeaningRound(round);renderReview(true);};
 bindStudyFavorite(word);bindStudyArrows(round);return true;
}
function renderQuick(current,queued,newCard){
 const reverse=current.quick.startsWith('reverse'),choiceMode=/quiz/i.test(current.quick);
 if(!queued){
  saveQuickProgress(current);stopPronunciation();
  $('#main').innerHTML=`<section class="review"><div class="reviewtop"><button class="text" id="finishQuick">返回</button><span>本轮记录</span><button class="text" id="openStudySettings">设置</button></div><h1>速刷完成</h1><p>本轮已看完 ${current.done} 个词。</p>${choiceMode?`<p>答对 ${current.hits} · 答错 ${current.misses}</p>`:''}<button class="primary" id="restartQuick">再刷一遍</button></section>`;
  $('#finishQuick').onclick=exitReview;$('#openStudySettings').onclick=()=>openStudySettings(null);
  $('#restartQuick').onclick=()=>{session=quickSession(current.quick,true);studyRun.formats.set(current.quick,session);renderReview(true);};return;
 }
 const saved=activeDecks().find(d=>d.id===queued.deckId)?.words.find(w=>w.id===queued.id);
 const word={...queued,...saved,otherMeanings:additionalMeanings(saved?.meaning||queued.meaning,saved?.otherMeanings,queued.otherMeanings)};
 const cardKey=quickWordKey(word);
 const reference=reverse?JSON.stringify([word.word,word.meaning]):word.meaning;
 if((current.activeCard&&current.activeCard!==cardKey)||(current.reference!=null&&current.reference!==reference)){
  current.revealed=false;current.picked=null;current.answers=null;
 }
 current.activeCard=cardKey;
 if(choiceMode&&!current.answers){
  const meanings=w=>new Set(definitionGroups(w).flatMap(g=>g.senses));
  const correct=meanings(word),options=[reverse?word.word:word.meaning];
  for(const w of shuffle([...current.choicePool])){
   if(w.word.toLowerCase()===word.word.toLowerCase()||!w.meaning||options.includes(reverse?w.word:w.meaning)||[...meanings(w)].some(m=>correct.has(m)))continue;
   options.push(reverse?w.word:w.meaning);if(options.length===4)break;
  }
  current.answers=shuffle(options);
 }
 const quiz=choiceMode&&current.answers.length>1;
 const wrong=quiz&&current.revealed;
 const showMeaningPrompt=reverse&&!current.revealed;
 current.reference=reference;saveQuickProgress(current);
 $('#main').innerHTML=`<section data-subject="${esc(word.topic||activeTopic)}" class="review"><div class="reviewtop"><button class="text" id="exitStudy">退出</button><span>${reverse?'释义速刷':quiz?'选义速刷':'卡片速刷'} · ${current.done+1} / ${current.initial}</span><div class="reviewtools">${studyFavoriteButton(word)}<button class="text" id="openStudySettings">设置</button></div></div>
 ${reverse?studyArrows(current):''}<div class="quick-content quick-round"><div class="wordcenter"><h1 lang="${showMeaningPrompt?'zh-CN':'en'}" class="word ${showMeaningPrompt?'recall-meaning':''}">${showMeaningPrompt?meaningToggleHtml(word):esc(word.word)}</h1>${!reverse||current.revealed?`<div class="phonetic">${esc(word.phonetic||'')} <button class="speak" id="speakWord" aria-label="朗读单词">${speakerIcon}</button></div>`:''}</div>
 ${current.revealed?`<section class="quick-definitions ${wrong?'quick-correction':''}" aria-label="完整释义">${wrong?`<div class="quick-error" role="status"><strong>选错了</strong><span>你选了　${esc(current.answers[current.picked])}</span></div>`:''}<div class="quick-definition-heading"><strong>完整释义</strong></div><div id="quickMeanings">${studyAnswerHtml(word)}</div></section>`:''}
 ${showMeaningPrompt&&quiz?'<section id="meaningPreview" class="meaning-preview" aria-label="详细释义" hidden></section>':''}
 ${quiz&&!wrong?`<div class="quick-question">选择对应的${reverse?'英文':'释义'}</div><div class="quiz-options">${current.answers.map((m,i)=>`<button class="quiz-choice" data-answer="${i}"><span aria-hidden="true">${String.fromCharCode(65+i)}</span><b>${esc(m)}</b></button>`).join('')}</div>`:''}</div><div class="studycontrols quick-controls">${hardAction}${!quiz||wrong?`<button class="nextword" id="quickAdvance">${current.revealed?'下一个':reverse?'查看英文' :'查看释义'}</button>`:''}${easyAction}</div></section>`;
 if($('#speakExample'))$('#speakExample').onclick=()=>speak(word.example,false);
 bindStudyFavorite(word);if(reverse)bindStudyArrows(current);
 if(showMeaningPrompt){
  if(quiz)bindMeaningPreview(word);
  else $('#meaningToggle').onclick=()=>$('#quickAdvance').click();
  const face=$('#meaningToggle').closest('.wordcenter');
  face.onclick=e=>{if(e.target===face||e.target===face.querySelector('h1'))$('#meaningToggle').click();};
 }
 if(showMeaningPrompt&&!primaryPart(word)||current.revealed)void enrichStudyWord(word);
 $('#exitStudy').onclick=exitReview;$('#openStudySettings').onclick=()=>openStudySettings(word);
 if($('#speakWord'))$('#speakWord').onclick=()=>speak(word.word,true);
 if(!reverse&&newCard===true&&autoVoice&&!document.hidden)speak(word.word,true,true);
 for(const [selector,reason] of [['#easy','easy'],['#hard','hard']]){
  $(selector).onclick=()=>{if(session===current&&current.queue[0]===queued&&pauseCard(word,reason))advance();};
 }
 function advance(){
  if(reverse)recordVisit(current,queued);
  current.queue.shift();current.done++;current.revealed=false;current.picked=null;current.answers=null;renderReview(true);
 }
 document.querySelectorAll('[data-answer]').forEach(button=>button.onclick=()=>{
  if(current!==session||current.queue[0]!==queued||current.revealed)return;
  const choice=Number(button.dataset.answer);
  if(current.answers[choice]===(reverse?word.word:word.meaning)){current.hits++;advance();return;}
  current.misses++;current.picked=choice;current.revealed=true;renderReview();if(reverse&&autoVoice&&!document.hidden)speak(word.word,true,true);
  $('#quickAdvance')?.focus({preventScroll:true});
 });
 if($('#quickAdvance'))$('#quickAdvance').onclick=()=>{
  if(!current.revealed){current.revealed=true;renderReview();if(reverse&&autoVoice&&!document.hidden)speak(word.word,true,true);return;}
  advance();
 };
}
function meaningSnapshot(round){
 return {
  entry:round.entry,startId:round.startId,favoritePool:round.entry==='favoriteMeaning'?round.choicePool.map(quickWordKey):undefined,trail:round.trail,back:round.back,queue:round.queue.map(w=>[round.entry==='favoriteMeaning'?quickWordKey(w):w.id,w.sessionSuccess||0,!!w.hadFailure,!!w.reviewsAtStart]),
  checkpoint:round.checkpoint.map(w=>round.entry==='favoriteMeaning'?quickWordKey(w):w.id),manual:round.manual,newDone:round.newDone,reviewDone:round.reviewDone,
  grade:round.grade,revealed:round.revealed,hint:round.hint,elapsed:Math.max(0,Date.now()-round.start)
 };
}

function storeMeaningRound(next,round,finished=false){
 if(!round.trackMeaning)return;
 const deck=round.entry==='favoriteMeaning'?next:next.decks.find(d=>d.id===round.deckId);
 // Only an explicit study action writes a bookmark. Keep the card the learner acted on.
 if(!deck)return;
 deck.meaningRound=finished?null:meaningSnapshot(round);
 deck.meaningRoundAt=Math.max(Date.now(),(deck.meaningRoundAt||0)+1);
 return deck.meaningRoundAt;
}

function saveMeaningRound(round,finished=false){
 if(!round.trackMeaning)return;
 const next=structuredClone(data);
 const stamp=storeMeaningRound(next,round,finished);
 if(stamp&&persist(next))round.bookmarkAt=stamp;
}

function meaningRoundWords(pool,deckId,saved){
 if(saved?.entry==='from'&&saved.startId){
  const available=studyWords(pool,'quick',deckId),from=studyWords(pool,'from',deckId,saved.startId);
  return [...available,...from].map((w,i)=>({...w,bookOrder:i}));
 }
 return [...studyWords(pool,'new',deckId),...studyWords(pool,'manual',deckId)].map((w,i)=>({...w,bookOrder:i}));
}
function restoreMeaningRound(round,saved,words){
 if(!Array.isArray(saved?.queue)||!Array.isArray(saved.checkpoint))return;
 const key=saved.entry==='favoriteMeaning'?quickWordKey:w=>w.id;
 const byId=new Map(words.map(w=>[key(w),w]));
 const queue=saved.queue.flatMap(row=>{
  if(!Array.isArray(row))return [];
  const [id,success,failure,review]=row,word=byId.get(id);
  if(!word||(!saved.manual&&!review&&word.reviews))return [];
  return [{...word,sessionSuccess:saved.manual?success:word.sessionSuccess,hadFailure:saved.manual?failure:word.hadFailure,reviewsAtStart:!!review}];
 });
 if(Array.isArray(saved.favoritePool)){
  const seen=new Set(saved.favoritePool);
  for(const w of words)if(!seen.has(key(w)))queue.push({...w,reviewsAtStart:!!w.reviews,sessionSuccess:0,hadFailure:false});
 }
 round.queue=queue;round.entry=saved.entry||round.entry;round.startId=saved.startId;restoreBrowseTrail(round,saved);
 round.checkpoint=saved.checkpoint.map(id=>byId.get(id)).filter(Boolean);
 round.manual=!!saved.manual;round.newDone=Number(saved.newDone)||0;round.reviewDone=Number(saved.reviewDone)||0;
 round.done=round.newDone+round.reviewDone;round.initial=round.done+queue.length;
 round.reviewTotal=round.reviewDone+queue.filter(w=>w.reviewsAtStart).length;
 round.start=Date.now()-(Number(saved.elapsed)||0);
 if(queue.length&&key(queue[0])===saved.queue[0]?.[0]){
  round.revealed=!!saved.revealed;round.grade=saved.grade;round.hint=!!saved.hint;
 }
}

function startStudy(deckId, mode = 'new', startId) {
 const pool=allWords();
 const deck=activeDecks().find(d=>d.id===deckId);
 const favoriteMeaning=mode==='favoriteMeaning';
 let reverse=mode==='meaning'||favoriteMeaning;
 try{if(!reverse)reverse=localStorage.getItem('yedu-reverse:'+(deckId||'all'))==='on';}catch{}
 const trackMeaning=favoriteMeaning||!!deck&&(mode==='meaning'||(reverse&&['new','from','manual'].includes(mode)));
 const stored=trackMeaning?(favoriteMeaning?data:deck).meaningRound:null;
 const acceptsBookmark=(mode!=='from'||stored?.startId===startId)&&(mode!=='manual'||stored?.manual);
 const bookmark=acceptsBookmark?stored:null;
 const studyMode=favoriteMeaning?'favorites':mode==='meaning'?(studyWords(pool,'new',deckId).length?'new':'manual'):mode;
 const manual=studyMode==='manual'||studyMode==='favorites';
 const words=studyWords(pool,studyMode,deckId,startId);
 if(!words.length&&!bookmark){toast(mode==='new'||mode==='book'?'没有待学新词，可以在复习入口练习已学词。':mode==='due'?'没有到期的复习词。':mode==='from'?'这个词已暂停或不存在，请重新选择。':'暂无可复习的词');return;}
 rememberRoute({page:'review',id:deckId,mode,...(startId?{startId}:{})});
 const queue=startQueue(words,manual).map((word,index)=>({...word,bookOrder:index,reviewsAtStart:!!word.reviews}));
 if(randomOrder&&mode==='from'&&queue.length>1){
  const [first,...rest]=queue;queue.splice(0,queue.length,first,...shuffle(rest));
 }else if(randomOrder)shuffle(queue);
 else if(trackMeaning&&!bookmark&&!manual&&mode!=='from'){
  // Reconstruct unfinished first-pass moves recorded before round bookmarks existed.
  const pending=new Set(queue.filter(w=>w.pending).map(w=>w.id));
  if(pending.size){
   for(const event of data.history.filter(h=>pending.has(h.wordId)&&!h.completed)){
    if(queue[0]?.id===event.wordId){const word=queue.shift();queue.splice(Math.min(3,queue.length),0,word);}
   }
  }
 }
 const reviewTotal=queue.filter(word=>word.reviewsAtStart).length;
 session={quick:'',choicePool:words,queue,checkpoint:[],initial:queue.length,done:0,newDone:0,reviewDone:0,reviewTotal,
   start:Date.now(),revealed:false,grade:null,hint:false,manual,deckId,origin:view};
 session.reverse=reverse;session.entry=mode;session.startId=startId;session.trail=[];session.back=0;
 session.trackMeaning=trackMeaning;session.bookmarkAt=(favoriteMeaning?data:deck)?.meaningRoundAt||0;
 if(bookmark){
  const available=favoriteMeaning?words:meaningRoundWords(pool,deckId,bookmark);
  restoreMeaningRound(session,bookmark,available);
 }
 if(mode==='meaning')try{localStorage.setItem('yedu-reverse:'+(deckId||'all'),'on');}catch{}
 studyRun={mode,normal:session,order:[...queue],formats:new Map(),key:'yedu-quick-progress:'+JSON.stringify([deckId,mode,startId||''])+':'};
 if(trackMeaning&&mode==='from'&&!bookmark)saveMeaningRound(session);
 if(mode==='quick'){session=quickSession(lastQuick);studyRun.formats.set(lastQuick,session);}
 view='review'; nav(); renderReview(true);
}

function exitReview() {
 stopPronunciation();
 const deckId=session?.deckId,fromFavorites=['favoriteMeaning','favorites'].includes(session?.entry);
 session=null;
 goBack(()=>fromFavorites?favorites():deckId?deckView(deckId):home());
}

function showHint() {
 if(animating||session.revealed||session.hint)return;
 if(session.reverse){$('#meaningToggle')?.click();return;}
 session.hint=true;
 renderReview();
 if(!reduced()) $('.hintbox')?.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:150,easing:'ease-out'});
}

function highlighted(text,word) {
 const pattern=word.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 return text.split(new RegExp('('+pattern+')','ig')).map((part,index)=>index%2?`<mark><button class="lookup-word" data-lookup="${esc(part)}">${esc(part)}</button></mark>`:lookupHtml(part)).join('');
}

function relatedHtml(word,includeForms=false,showMemoryHint=true){
 const forms=[...(word.relatedForms||[]),...(includeForms&&word.forms?[word.forms]:[])];
 return [[includeForms&&word.forms?'词形与词性':'其他词性',forms],['同义表达',word.relatedExpressions||[]],['常用近义表达',showMemoryHint&&word.simpleSynonyms?[word.simpleSynonyms]:[]]].filter(([,items])=>items.length)
  .map(([label,items])=>`<div class="related-vocab"><b>${label}</b> ${items.map(esc).join(' · ')}</div>`).join('');
}
function detailsHtml(word) {
 return relatedHtml(word)+[['记忆方法',['roots','mnemonic'],true],['词形与搭配',['forms','collocations'],false],['近反义与辨析',['synonyms','antonyms','distinctions'],false],['补充笔记',['notes'],false]].map(([title,fields,open])=>{
  const content=fields.filter(key=>word[key]).map(key=>`<div class="detail-item"><h3>${WORD_DETAILS[key]}</h3><p class="notes">${lookupHtml(word[key])}</p></div>`).join('');
  return content?`<details class="notebox" open><summary>${title}</summary>${content}</details>`:'';
 }).join('');
}

function studyAnswerHtml(word){
 return `<div id="studyMeanings">${meaningsHtml(word)}</div><div id="studyExample">${studyExampleHtml(word)}</div><div id="studyDetails">${detailsHtml(word)}</div>`;
}

function studyExampleHtml(word){
 if(!hasOriginalExample(word))return '';
 return `<div class="examplebox"><span class="examplelabel">${word.exampleSource==='material-translation'?'参考译文':'例句'}</span><p>${highlighted(word.example,word.word)}</p>
 ${word.translation?`<small>${lookupHtml(word.translation)}</small>`:''}<button class="text" id="speakExample" ${englishVoice?'':'hidden'}>朗读例句</button></div>`;
}

let loadingStudyWord=false;
const studyFailures=new Map();
function studyIdentity(word){return JSON.stringify([word.deckId,word.id,word.word,word.meaning]);}
function showStudyRetry(word){
 const box=$('#studyRetry'),failure=studyFailures.get(studyIdentity(word));
 if(!box||!failure)return;
 box.hidden=false;box.title=failure.message;
 box.onclick=()=>{box.hidden=true;studyFailures.delete(studyIdentity(word));void enrichStudyWord(word);};
}
async function enrichStudyWord(word){
 if(!apiKey||loadingStudyWord||!word)return;
 const signature=JSON.stringify([6,word.word,word.meaning]);
 const identity=studyIdentity(word);
 if(word.studyEnrichedFor===signature||studyFailures.get(identity)?.until>Date.now())return;
 if(word.simpleSynonyms&&primaryPart(word)&&word.forms&&word.otherMeanings&&hasOriginalExample(word)&&word.translation&&(word.mnemonic||word.roots)&&word.collocations&&(word.synonyms||word.antonyms||word.distinctions))return;
 const context=Object.fromEntries(['word','meaning','phonetic','example','translation','exampleSource','source',...Object.keys(WORD_DETAILS)].filter(k=>word[k]).map(k=>[k,word[k]]));
 loadingStudyWord=true;
 try{
  const result=await requestWords(JSON.stringify([{id:0,entry:JSON.stringify(context)}]),'study');
  const patch=result.words[0];
  if(!patch||(!Object.keys(WORD_DETAILS).some(k=>word[k]||patch[k])&&!patch.partOfSpeech&&!patch.meaning&&!patch.otherMeanings&&!patch.example&&!hasOriginalExample(word)))throw Error('这次没有返回学习资料。');
  const next=structuredClone(data);
  const item=next.decks.find(d=>!d.deleted&&d.id===word.deckId)?.words.find(w=>!w.deleted&&!w.suspended&&w.id===word.id);
  if(!item||item.word!==word.word||item.meaning!==word.meaning)return;
  if(!primaryPart(item)&&patch.partOfSpeech)item.partOfSpeech=primaryPart({...item,partOfSpeech:patch.partOfSpeech});
  for(const field of Object.keys(WORD_DETAILS)){
   if(field==='otherMeanings'){item.otherMeanings=additionalMeanings(item.meaning,item.otherMeanings,patch.otherMeanings,patch.meaning);continue;}
   if(!item[field]&&typeof patch[field]==='string')item[field]=patch[field].trim().slice(0,3000);
  }
  if(!item.example&&!word.example&&patch.example&&hasOriginalExample({...item,example:patch.example,exampleStatus:''})){
   item.example=patch.example.slice(0,3000);item.exampleStatus='';item.exampleSource=patch.exampleSource||'generated';
  }
  if(!item.translation&&item.example&&(!patch.example||item.example===patch.example)&&
    (item.example===word.example||item.example===patch.example)&&patch.translation)item.translation=patch.translation.slice(0,3000);
  item.studyEnrichedFor=signature;item.contentAt=Date.now();
  if(!persist(next))return;
  studyFailures.delete(identity);
  if(session?.back||session?.queue[0]?.id!==word.id||session.queue[0].deckId!==word.deckId)return;
  if($('#meaningToggle'))$('#meaningToggle').innerHTML=meaningPromptHtml(item);
  if($('#studyRetry'))$('#studyRetry').hidden=true;
  if($('#studyExample')){
   $('#studyMeanings').innerHTML=meaningsHtml({...item,otherMeanings:additionalMeanings(item.meaning,item.otherMeanings,word.otherMeanings)});
   const box=$('#studyExample'),details=$('#studyDetails');
   const open=new Map([...details.querySelectorAll('details')].map(d=>[d.querySelector('summary').textContent,d.open]));
   if(item.example!==word.example||item.translation!==word.translation){
    box.innerHTML=studyExampleHtml(item);if($('#speakExample'))$('#speakExample').onclick=()=>speak(item.example,false);
   }
   details.innerHTML=detailsHtml({...word,...item});
   details.querySelectorAll('details').forEach(d=>{const key=d.querySelector('summary').textContent;if(open.has(key))d.open=open.get(key);});
  }else if(!session?.reverse&&$('#hintText')&&hasOriginalExample(item))$('#hintText').innerHTML=highlighted(item.example,item.word);
 }catch(error){
  studyFailures.set(identity,{until:Date.now()+60000,message:error.message});
  if(session?.queue[0]?.id===word.id&&session.queue[0].deckId===word.deckId)showStudyRetry(word);
 }
 finally{
  loadingStudyWord=false;
  // A fast learner may already be several cards ahead. Only fetch the card now on screen.
  const latest=session?.queue[0];
  if(latest&&($('.wordstage')||$('.wordcenter .recall-meaning')||$('#quickMeanings')&&!latest.otherMeanings)&&(latest.id!==word.id||latest.deckId!==word.deckId)){
   const saved=activeDecks().find(d=>d.id===latest.deckId)?.words.find(w=>w.id===latest.id&&!w.deleted&&!w.suspended);
   if(saved)void enrichStudyWord({...latest,...saved});
  }
 }
}

function renderReview(newCard=false) {
 if(newCard===true)stopPronunciation();
 const current=session;
 current.queue=current.queue.filter(queued=>activeDecks().some(deck=>deck.id===queued.deckId&&deck.words.some(word=>word.id===queued.id&&!word.deleted&&!word.suspended)));
 if(current.back&&renderPastStudyCard(current))return;
 const queued=current.queue[0];
 if(current.quick){renderQuick(current,queued,newCard);return;}
 if(!queued||hasCheckpoint(current)){stopPronunciation();complete();return;}
 const saved=activeDecks().find(deck=>deck.id===queued.deckId)?.words.find(word=>word.id===queued.id&&!word.deleted);
 const word={...queued,...saved,otherMeanings:additionalMeanings(saved?.meaning||queued.meaning,saved?.otherMeanings,queued.otherMeanings)};
 const shown=current.revealed,recallingEnglish=current.reverse&&!shown;
 let progressLabel=current.done+'/'+current.initial,progressFraction=current.done/current.initial;
 if(current.trackMeaning&&current.deckId&&current.reverse){
  if(!current.bookIds)current.bookIds=new Set(meaningRoundWords(allWords(),current.deckId).map(w=>w.id));
  const book=activeDecks().find(d=>d.id===current.deckId).words.filter(w=>current.bookIds.has(w.id)&&!w.deleted&&!w.suspended);
  const seen=book.filter(w=>w.reviews||w.encounters||w.pending).length;
  progressLabel='已学过 '+seen+'/'+book.length;progressFraction=seen/Math.max(1,book.length);
 }
 const progressLine=`<div class="progressline"><span style="width:${progressFraction*100}%"></span></div>`;
 $('#main').innerHTML=`<section data-subject="${esc(word.topic||activeTopic)}" class="review recall-page ${shown?'is-revealed':''}">
 <div class="reviewtop"><button class="text" id="exitStudy">退出</button>
 <span class="reviewtitle">${esc(word.deckTitle)} · ${progressLabel}</span>
 <div class="reviewtools">${studyFavoriteButton(word)}
 <button class="text" id="openStudySettings">设置</button></div></div>
 ${current.reverse?studyArrows(current,progressLine):progressLine}
 ${shown?'':`<div class="sessionstats">
 <div>本轮复习<strong>${current.reviewDone} / ${current.reviewTotal}</strong></div>
 <div>本轮新词<strong>${current.newDone} / ${current.initial-current.reviewTotal}</strong></div>
 <div>学习时间<strong id="studyTime">${Math.floor((Date.now()-current.start)/60000)}<small> min</small></strong></div></div>`}
 <div class="wordstage"><div class="wordcenter">
 ${recallingEnglish?'<h1 class="word recall-meaning">'+meaningToggleHtml(word)+'</h1>':`<h1 class="word"><button class="lookup-word" data-lookup="${esc(word.word)}" data-word-id="${esc(word.id)}" data-deck-id="${esc(word.deckId)}">${esc(word.word)}</button></h1><div class="phonetic ${word.phonetic?'':'phonetic-empty'}">${esc(word.phonetic)}
 <button class="speak" id="speakWord" aria-label="朗读单词" title="词典发音">${speakerIcon}</button>
 </div>`}
 </div>
 ${shown?`<div class="answer" tabindex="0" aria-label="释义与助记">
 <div class="definitiontabs"><strong>释义</strong></div>${studyAnswerHtml(word)}
 <button class="text" id="studyRetry" hidden>重试补充资料</button><div class="sourcecaption">${esc(word.deckTitle)}</div></div>`
 :recallingEnglish?`<button class="recallprompt" id="showAll">回想英文<span>查看英文</span></button><section id="meaningPreview" class="answer meaning-preview" aria-label="详细释义" hidden></section>`
 :current.hint?`<div class="hintbox"><span id="hintText">${hasOriginalExample(word)?highlighted(word.example,word.word):'暂无例句提示'}</span><button class="text" id="showAll">查看释义</button></div>`
 :'<button class="recallprompt" id="hint">回想释义<span>查看例句提示</span></button>'}</div>
 <div class="studycontrols">${shown?`<div class="feedback study-feedback">${hardAction}
 <button class="text" id="correct">${current.grade==='good'?'改为不认识' :'改为认识'}</button>${easyAction}</div><button class="nextword" id="nextWord">下一个</button>`
 :`<div class="recognition with-easy">${hardAction}<button class="unknown" id="unknown">${current.hint?'没想起来':'不认识'}</button><button class="known" id="known">${current.hint?'想起来了' :'我认识'}</button>${easyAction}</div>`}</div>
 <div class="reviewhint">${shown?'Enter 下一个':current.reverse?'空格 查看英文　·　1 不认识　·　2 我认识':'空格 提示　·　1 不认识　·　2 我认识'}</div></section>`;
 $('#exitStudy').onclick=exitReview;
 if($('#speakWord'))$('#speakWord').onclick=()=>speak(word.word,true);
 if(newCard===true&&!recallingEnglish&&autoVoice&&!document.hidden)speak(word.word,true,true);
 $('#hard').onclick=()=>{
  if(animating||session!==current||!pauseCard(word,'hard'))return;
  current.queue.shift();current.initial--;
  if(word.reviewsAtStart)current.reviewTotal--;
  current.hint=false;current.revealed=false;current.grade=null;saveMeaningRound(current);renderReview(true);
 };
 $('#easy').onclick=()=>{current.grade='easy';nextWord();};
 bindStudyFavorite(word);
 $('#openStudySettings').onclick=()=>openStudySettings(word);
 if(shown){
  $('#nextWord').onclick=nextWord;
  $('#correct').onclick=()=>{current.grade=current.grade==='good'?'again':'good';saveMeaningRound(current);renderReview();};
  if($('#speakExample')) $('#speakExample').onclick=()=>speak(word.example,false);
 }else{
  $('#unknown').onclick=()=>reveal('again'); $('#known').onclick=()=>reveal(current.hint?'hard':'good');
  if($('#hint')) $('#hint').onclick=showHint;
  if(recallingEnglish)bindMeaningPreview(word);
  else if($('#showAll'))$('#showAll').onclick=()=>reveal('again');
 }
 if(current.reverse)bindStudyArrows(current);
 showStudyRetry(word);
 void enrichStudyWord(word);
}

function reveal(grade) {
 if(animating)return;
 session.grade=grade;
 session.revealed=true;
 saveMeaningRound(session);
 renderReview();
 if(session.reverse&&autoVoice&&!document.hidden)speak(session.queue[0].word,true,true);
 if(!reduced()) $('.answer')?.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}],{duration:180,easing:'ease-out'});
}

function reduced(){return matchMedia('(prefers-reduced-motion: reduce)').matches||typeof Element.prototype.animate!=='function';}

async function nextWord() {
 stopPronunciation();
 if(animating||!session)return;
 animating=true;
 const current=session,word=current.queue[0];
 try {
  const next=structuredClone(data);
  const item=next.decks.find(deck=>deck.id===word.deckId).words.find(item=>item.id===word.id);
  const skipped=current.grade==='easy';
  const progress=recognize(current.manual?word:item,current.grade,current.hint,current.manual||word.reviewsAtStart);
  const finished=!progress.pending;
  if(!current.manual&&!skipped){
   Object.assign(item,progress);
   if(finished){
    Object.assign(item,schedule(item,'good'));
    item.sessionSuccess=0;item.hadFailure=false;
   }else item.due=0;
   item.progressAt=Date.now();
  }
  if(skipped){item.suspensionReason='easy';item.suspended=true;item.suspensionAt=Date.now();}
  next.history.push({id:crypto.randomUUID(),date:today(),wordId:word.id,grade:current.grade,hinted:current.hint,completed:finished&&!skipped});
  const advanced={...current,queue:[...current.queue],checkpoint:[...current.checkpoint],revealed:false,hint:false,grade:null};
  const updatedWord={...word,...item,sessionSuccess:current.manual?progress.sessionSuccess:item.sessionSuccess,hadFailure:current.manual?progress.hadFailure:item.hadFailure};
  if(current.reverse&&!skipped)recordVisit(advanced,word);
  advanceQueue(advanced,updatedWord,finished,skipped);
  advanced.bookmarkAt=storeMeaningRound(next,advanced)||advanced.bookmarkAt;
  if(!persist(next))return;
  Object.assign(current,advanced);
  const stage=$('.wordstage');
  if(stage&&!reduced()) await stage.animate([{opacity:1,transform:'translateX(0)'},{opacity:0,transform:'translateX(-12px)'}],{duration:100,easing:'ease-in'}).finished.catch(()=>{});
  if(session!==current)return;
  renderReview(true);
  if(!reduced()) $('.wordstage')?.animate([{opacity:0,transform:'translateX(14px)'},{opacity:1,transform:'translateX(0)'}],{duration:160,easing:'ease-out'});
 }finally{animating=false;}
}

function complete() {
 const current=session,more=current.queue.length>0;
 const checkpoint=current.checkpoint;
 $('#main').innerHTML=`<section class="review recall-page review-summary">
 <div class="reviewtop"><button class="text" id="exitStudy">退出</button><span>${current.done} / ${current.initial}</span></div>
 <h1>${checkpoint.length?'词汇回顾':'本轮学习完成'}</h1>
 ${checkpoint.length?`<p class="muted">点击灰色区域查看${current.reverse?'英文':'释义'}</p><div class="checkpoint-list">${checkpoint.map((word,index)=>`<div class="recall-row"><strong>${esc(current.reverse?word.meaning:word.word)}</strong><button class="meaning-mask" data-recall="${index}" aria-label="显示答案" aria-expanded="false"><span aria-hidden="true">${esc(current.reverse?word.word:[word.meaning,word.otherMeanings].filter(Boolean).join('；'))}</span><small>点击显示${current.reverse?'英文':'释义'}</small></button></div>`).join('')}</div>`:'<p class="muted">本轮没有需要回顾的词。</p>'}
 <div class="studycontrols"><button class="nextword" id="finish">${more?'继续学习':'完成'}</button></div></section>`;
 $('#exitStudy').onclick=exitReview;
 document.querySelectorAll('[data-recall]').forEach(button=>button.onclick=()=>{const shown=button.getAttribute('aria-expanded')==='true';button.setAttribute('aria-expanded',String(!shown));button.setAttribute('aria-label',shown?'显示答案':'隐藏答案');button.querySelector('span').setAttribute('aria-hidden',String(shown));});
 $('#finish').onclick=()=>{if(more){current.checkpoint=[];saveMeaningRound(current);renderReview(true);}else{saveMeaningRound(current,true);exitReview();}};
}

function syncPracticeViewport(){
 const viewport=window.visualViewport;
 document.body.classList.toggle('keyboard-open',!!viewport&&viewport.height<window.innerHeight*.75);
 document.documentElement.style.setProperty('--practice-height',(viewport?.height||window.innerHeight)+'px');
 document.documentElement.style.setProperty('--practice-top',(viewport?.offsetTop||0)+'px');
}
window.visualViewport?.addEventListener('resize',syncPracticeViewport);
window.visualViewport?.addEventListener('scroll',syncPracticeViewport);
window.addEventListener('resize',syncPracticeViewport);

const practiceCache=new Map();let practiceSaveTimer,practiceSaveFailed=false,lastPractice=null;
const practiceStorageKey=(deckId,scope)=>'yedu-practice-v1:'+JSON.stringify([deckId,scope]);
function practiceDeck(deckId){return deckId==='@favorites'?{id:deckId,title:'收藏词',words:allWords().filter(word=>word.starred)}:activeDecks().find(item=>item.id===deckId);}
function savePractice(state,immediate=true){
 const key=practiceStorageKey(state.deckId,state.scope);
 practiceCache.set(key,state);lastPractice={deckId:state.deckId,scope:state.scope};
 clearTimeout(practiceSaveTimer);
 const save=()=>{try{
  localStorage.setItem(key,JSON.stringify(snapshotPractice(state)));
  localStorage.setItem('yedu-practice-recent',JSON.stringify(lastPractice));practiceSaveFailed=false;
 }catch{if(!practiceSaveFailed)toast('默写草稿保存失败，请先保留答案，检查浏览器存储空间。');practiceSaveFailed=true;}};
 if(immediate)save();else practiceSaveTimer=setTimeout(save,300);
}
function readPractice(deckId,scope){
 const deck=practiceDeck(deckId);if(!deck)return null;
 const words=practiceWords(deck.words,scope,false),key=practiceStorageKey(deckId,scope),cached=practiceCache.get(key);
 if(cached?.queue.some(item=>item.pending))return cached;
 let saved=null;
 try{saved=cached?snapshotPractice(cached):JSON.parse(localStorage.getItem(key)||'null');}catch{}
 return {...restorePractice(saved,words),deckId,scope,title:deck.title};
}
function recentPractice(){
 try{const recent=lastPractice||JSON.parse(localStorage.getItem('yedu-practice-recent')||'null');
  if(!recent||!['sentence','words'].includes(recent.scope))return null;
  const state=readPractice(recent.deckId,recent.scope);
  return state&&state.index<state.queue.length?state:null;
 }catch{return null;}
}
window.addEventListener('pagehide',()=>{if(dictation)savePractice(dictation);});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dictation)savePractice(dictation);});
function startDictation(deckId,scope,fresh=false){
 const deck=practiceDeck(deckId);if(!deck)return library();
 if(dictation)savePractice(dictation);
 scope=scope|| (practiceWords(deck.words,'sentence').length?'sentence':'words');
 const queue=practiceWords(deck.words,scope,false);
 rememberRoute({page:'dictation',id:deckId,scope});
 dictation=fresh?{...newPractice(queue),deckId,scope}:readPractice(deckId,scope);renderDictation();
}
function addSentence(deckId){
 const dialog=document.createElement('dialog');
 dialog.innerHTML=`<div class="dialoghead"><h2>添加整句默写</h2><button class="icon" aria-label="关闭添加整句">×</button></div><form><label>中文原句<textarea name="chinese" required maxlength="3000" rows="3"></textarea></label><label>对应英文译文<textarea name="english" required maxlength="600" rows="3" autocapitalize="off" spellcheck="false"></textarea></label><p class="muted">粘贴材料里的中英对照原句，或豆包根据中文原文整理的参考译文。</p><p role="status"></p><button class="primary full">保存并默写</button></form>`;
 document.body.append(dialog);dialog.querySelector('.icon').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 dialog.querySelector('form').onsubmit=event=>{event.preventDefault();try{
  const values=Object.fromEntries(new FormData(event.target));const [word]=normalizeWords([{kind:'sentence',word:values.english,meaning:values.chinese,source:values.chinese}]);
  const next=structuredClone(data),deck=next.decks.find(item=>item.id===deckId);if(!deck)throw Error('资料不存在');
  if(!deck.words.some(item=>item.word===word.word&&item.meaning===word.meaning))deck.words.push({...word,id:deckId+':sentence:'+crypto.randomUUID(),contentAt:Date.now(),reviews:0,due:0});
  deck.updatedAt=Date.now();if(persist(next)){dialog.close();startDictation(deckId,'sentence');}
 }catch(error){dialog.querySelector('[role="status"]').textContent=error.message;}};
 showAppDialog(dialog);
}
async function requestGrade(entry,input){
 const word={kind:entry.kind,word:entry.word,meaning:entry.meaning,source:entry.source||'',alternatives:entry.alternatives||[]};
 if(hasOriginalExample(entry))word.source=[word.source,entry.example].filter(Boolean).join('\n').slice(0,3000);
 if(location.hostname.endsWith('.github.io'))return gradeTranslation({word,input,key:apiKey,model});
 try{
  const response=await fetch('/api/grade',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({word,input,key:apiKey,model}),signal:AbortSignal.timeout(65000)});
  const result=await response.json();if(!response.ok)throw Error(result.error||'批改失败，请重试。');return result;
 }catch(error){throw Error(error.name==='TimeoutError'?'批改超时，答案已保留，可以重新提交或先做下一项。':error instanceof TypeError?'网络连接失败，答案已保留，请检查网络后重试。':error instanceof SyntaxError?'批改服务返回异常，答案已保留，请稍后重试。':error.message);}
}
function saveMistake(deckId,word,input,result){
 if(!result.ai||result.passed)return null;
 let hash=2166136261;for(const char of word.id+'|'+input)hash=Math.imul(hash^char.charCodeAt(0),16777619);
 const id='mistake:'+deckId+':'+(hash>>>0).toString(36);const previous=data.decks.find(deck=>deck.id===id);if(previous&&!previous.deleted)return id;
 const title=(result.errors[0]?.knowledge||result.errors[0]?.reason||'翻译错题复盘').slice(0,60);
 const note=[`## ${title}`,`中文原句：${word.meaning}`,`我的答案：${input}`,`修正译文：${result.corrected}`,...result.errors.map((error,index)=>`### ${index+1}. ${error.original} → ${error.correction}\n${error.reason}\n\n${error.knowledge}`),'以上分析由 AI 根据本题生成。'].join('\n\n');
 const now=Date.now(),next=structuredClone(data);
 const sourceDeck=activeDecks().find(d=>d.id===deckId||deckId==='@favorites'&&d.words.some(w=>w.id===word.id));
 const entry={id,title,exam:{topic:sourceDeck?topicOf(sourceDeck):'other'},chapter:'错题复盘',notebook:true,noteKind:'note',noteOrigin:'derived',noteCategory:'mistake',source:activeDecks().find(deck=>deck.id===deckId)?.title||'',createdAt:now,updatedAt:now,noteAt:now,note,words:[]};
 if(previous)Object.assign(next.decks.find(deck=>deck.id===id),entry,{deleted:false,deletionAt:now});else next.decks.push(entry);
 return persist(next)?id:null;
}
function renderDictation(celebrate=false){
 view='dictation';nav();
 const state=dictation,main=$('#main'),deck=practiceDeck(state.deckId),item=state.queue[state.index];
 if(!deck)return library();savePractice(state);
 const header=`<div class="practice-top"><button class="text" id="leaveDictation">‹ 返回</button><strong>${state.deckId==='@favorites'?'收藏词默写':state.scope==='sentence'?'整句默写':'词语默写'}</strong><span>${state.total?practiceSummary(state).mastered+' / '+state.total+' 已通过':''}</span></div>`;
 const modes=`<div class="practice-mode"><label><select aria-label="练习内容" id="practiceScope" ${state.deckId==='@favorites'?'hidden':''}><option value="sentence" ${state.scope==='sentence'?'selected':''}>整句翻译</option><option value="words" ${state.scope==='words'?'selected':''}>单词与短语</option></select>${state.deckId==='@favorites'?'单词与短语':''}</label><span>${item?(item.retry?'错题再练':(state.index+1)+' / '+state.queue.length):''}</span></div>`;
 const bindHeader=()=>{
  $('#leaveDictation').onclick=()=>goBack(()=>state.deckId==='@favorites'?favorites():deckView(state.deckId));
  if($('#practiceScope'))$('#practiceScope').onchange=event=>startDictation(state.deckId,event.target.value);
 };
 if(!state.queue.length){
  main.innerHTML=`<section class="practice-shell">${header}${modes}<div class="practice-empty"><h1>暂无可默写的${state.scope==='sentence'?'整句':'词语'}</h1><p>${state.scope==='sentence'?'添加中文原句与对应英文译文后开始。':'已标为太简单的词不会出题；可在词表编辑中恢复。'}</p>${state.deckId==='@favorites'?'':`${state.scope==='sentence'?'<button class="primary" id="addSentence">添加整句</button>':''}<button class="text" id="importPractice">导入${state.scope==='sentence'?'整句':'词语'}</button>`}</div></section>`;
  bindHeader();if($('#addSentence'))$('#addSentence').onclick=()=>addSentence(state.deckId);if($('#importPractice'))$('#importPractice').onclick=()=>openImport(deck.exam,deck.id);return;
 }
 if(!item){
  const summary=practiceSummary(state);
  main.innerHTML=`<section class="practice-shell">${header}<div class="practice-empty"><h1>本轮结束</h1><p>独立通过 ${summary.mastered} / ${state.total} 项${summary.remaining.length?'，还有 '+summary.remaining.length+' 项未通过。':'。'}</p>${summary.remaining.length?'<button class="primary" id="retryDictation">继续未通过的项目</button>':''}<button class="text" id="restartDictation">重新练习全部</button><button class="text" id="showMistakeNotes">查看错题复盘</button></div><div class="practice-footer"><button class="secondary" id="previousDictation">上一项</button><span></span><button class="secondary" id="finishDictation">返回资料</button></div></section>`;
  bindHeader();if($('#retryDictation'))$('#retryDictation').onclick=()=>{const graded=state.queue.filter(item=>item.result);dictation={...state,queue:[...graded,...newPractice(summary.remaining).queue],index:graded.length};renderDictation();};
  $('#restartDictation').onclick=()=>startDictation(state.deckId,state.scope,true);
  $('#previousDictation').onclick=()=>{state.index--;renderDictation();};$('#finishDictation').onclick=()=>goBack(()=>state.deckId==='@favorites'?favorites():deckView(state.deckId));$('#showMistakeNotes').onclick=()=>readNotebook(state.deckId==='@favorites'?'all':topicOf(deck));return;
 }
 const word=item.word,sentence=word.kind==='sentence';
 main.innerHTML=`<section class="practice-shell practice-sheet" data-subject="${esc(topicOf(deck))}">${header}<progress class="practice-progress" value="${practiceSummary(state).mastered}" max="${state.total}" aria-label="本轮通过进度"></progress>${modes}
 <div class="practice-question"><p>${meaningPromptHtml(word)}</p>${!sentence&&word.source?`<details><summary>所属原句</summary><p>${esc(word.source)}</p></details>`:''}</div>
 <div class="practice-work" id="practiceWork"><div class="practice-editor" id="practiceEditor"><div class="practice-input-label"><label for="dictationInput">${item.retry?'再写一遍':'英文答案'}</label><span>${sentence?'允许不同的正确译法':'参考表达 '+spellTokens(word.word).length+' 个词'}</span></div>
 <textarea id="dictationInput" aria-label="英文答案" maxlength="2000" enterkeyhint="done" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${sentence?'写出完整译文':'填写单词或短语'}"></textarea>
 <div class="practice-support"><button class="text" id="dictationHint">${item.hints?'继续提示':'提示'}</button><span class="spell-slots" id="spellSlots" aria-label="拼写提示"></span><button class="text" id="dictationShow">看答案</button></div>
 <div id="practiceError" class="practice-error" role="status"></div></div><div id="dictationResult" aria-live="polite"></div></div>
 <div class="practice-footer"><button class="secondary" id="previousDictation" ${state.index===0?'disabled':''}>上一项</button><button class="primary" id="checkDictation">核对答案</button><button class="secondary" id="nextDictation">下一项</button></div><p class="practice-shortcut">Enter 核对答案</p></section>`;
 bindHeader();
 const input=$('#dictationInput');input.value=item.input;input.oninput=()=>{item.input=input.value;item.error='';$('#practiceError').textContent='';savePractice(state,false);};
 const current=()=>dictation===state&&view==='dictation'&&state.queue[state.index]===item;
 const drawSlots=()=>{
  const slots=spellingSlots(word.word,item.hints);
  $('#spellSlots').innerHTML=(!sentence||item.hints)?slots.map(slot=>`<span>${esc(slot)}</span>`).join(''):'';
  $('#dictationHint').disabled=item.hints>=Math.max(1,spellTokens(word.word).length);
 };drawSlots();
 function showError(message){item.error=message;$('#practiceError').innerHTML=`<span>${esc(message)}</span>${!apiKey?'<button class="text" id="gradeSettings">设置 DeepSeek</button>':''}`;if($('#gradeSettings'))$('#gradeSettings').onclick=openSettings;}
 const move=offset=>{if(item.pending)return;item.input=input.value;state.index+=offset;renderDictation();};
 function renderResult(){
  if(!current())return;
  input.blur();$('#practiceEditor').hidden=true;
  const result=item.result;
  const panel=$('#dictationResult'),status=result.passed?'correct':'retry';
  panel.className='answer-review '+status+(celebrate?' just-graded':'');
  const examples=hasOriginalExample(word)&&word.example.trim().toLowerCase()!==word.word.trim().toLowerCase()?`<section class="practice-example"><h3>词本例句</h3><p lang="en">${lookupHtml(word.example)}</p>${word.translation?`<small>${esc(word.translation)}</small>`:''}</section>`:'';
  const different=item.input.trim().toLowerCase()!==word.word.trim().toLowerCase();
  const reference=different||!result.passed?`<div class="answer-reference"><small>参考答案</small><p lang="en">${lookupHtml(word.word)}</p></div>`:'';
  panel.innerHTML=`<div class="verdict"><span class="verdict-icon" aria-hidden="true">${result.passed?'✓':'↻'}</span><div><strong>${result.passed?(item.hints?'提示后答对':'答对了'):'再练一次'}</strong>${result.ai?'<small>DeepSeek 批改</small>':''}</div></div>
   ${item.input?`<p class="written-answer" lang="en">${lookupHtml(item.input)}</p>`:''}${reference}
   ${result.ai?`<p class="grade-summary">${esc(result.summary)}</p>`:''}
   ${!result.passed&&result.ai?`${result.corrected!==word.word&&result.corrected.trim().toLowerCase()!==item.input.trim().toLowerCase()?`<div class="answer-reference"><small>建议改为</small><p>${lookupHtml(result.corrected)}</p></div>`:''}${result.errors.map(e=>`<div class="grade-error"><p><del>${esc(e.original)}</del> → <strong>${esc(e.correction)}</strong></p><p>${esc(e.reason)}</p>${e.knowledge?`<p class="grade-knowledge">${esc(e.knowledge)}</p>`:''}</div>`).join('')}`:''}
   ${!result.passed||item.hints?'<p class="retry-caption">本轮稍后再写一次</p>':''}${examples}
   ${relatedHtml(word,true)}<div class="related-expressions"></div>
   ${item.noteId?'<button class="text" id="openMistakeNote">查看错题笔记</button>':''}${!result.passed&&result.ai&&!item.noteId?'<button class="text" id="saveMistakeAgain">记入错题复盘</button>':''}`;
  const related=panel.querySelector('.related-expressions');
  function showExpressions(){
   const known=(word.alternatives||[]).filter(e=>typeof e==='string').map(english=>({english,usage:''}));
   const seen=new Set([word.word,item.input].map(x=>x.trim().toLowerCase()));
   const rows=[...(Array.isArray(result.expressions)?result.expressions:[]),...known].filter(x=>{
    if(!x||typeof x.english!=='string')return false;const key=x.english.trim().toLowerCase();if(!key||seen.has(key))return false;seen.add(key);return true;
   });
   related.innerHTML=(rows.length?`<h3>其他表达</h3>${rows.map(x=>`<p><b lang="en">${lookupHtml(x.english)}</b> ${esc(x.usage)}</p>`).join('')}`:'')+(!Array.isArray(result.expressions)?'<button class="text" data-enrich>补充其他表达</button>':'');
   const enrich=related.querySelector('[data-enrich]');if(!enrich)return;
   enrich.onclick=async()=>{
    if(!apiKey){openSettings();return;}
    enrich.disabled=true;enrich.textContent='正在查找…';
    try{const extra=await requestGrade(word,word.word);result.expressions=extra.expressions||[];
     if(current()){savePractice(state);showExpressions();if(!result.expressions.length&&!known.length)related.textContent='暂无其他合适表达。';}
    }catch(error){enrich.disabled=false;enrich.textContent='重新查找';let msg=related.querySelector('[role=status]');if(!msg){msg=document.createElement('p');msg.setAttribute('role','status');related.append(msg);}msg.textContent=error.message;}
   };
  }
  showExpressions();$('#checkDictation').hidden=true;$('#nextDictation').className='primary';$('#nextDictation').textContent=state.index===state.queue.length-1?'看结果 →':'下一项 →';
  main.querySelector('.practice-footer').classList.add('reviewed');
  if($('#openMistakeNote'))$('#openMistakeNote').onclick=()=>noteView(item.noteId);
  if($('#saveMistakeAgain'))$('#saveMistakeAgain').onclick=()=>{item.noteId=saveMistake(state.deckId,word,item.input,result);savePractice(state);renderResult();};
  if(celebrate&&result.passed){
   const timer=setTimeout(()=>{
    if(!current()||!panel.isConnected||document.hidden||$('dialog[open]'))return;
    move(1);
    const nextInput=$('#dictationInput');
    if(nextInput&&!state.queue[state.index]?.result)nextInput.focus({preventScroll:true});
   },1200);
   // Let the learner stay on this result to read an example or look up an expression.
   const stay=()=>clearTimeout(timer);
   for(const type of ['pointerdown','click','focusin'])panel.addEventListener(type,stay,{once:true});
   $('#practiceScope')?.addEventListener('focus',stay,{once:true});
  }
 }
 async function check(show=false){
  if(item.pending||item.result)return;item.input=input.value;
  if(!show&&!spellTokens(item.input).length){showError('先填写英文；不想写可以直接点下一项。');return;}
  let result=localGrade(word,item.input);
  if(show){item.hints=Math.max(1,item.hints);result={...result,passed:false,summary:'先对照答案，稍后再默写一次。'};}
  if(!show&&!result.passed&&!apiKey){showError('答案和参考表达不同。连接 DeepSeek 可以核对这种写法。');return;}
  if(!show&&!result.passed&&apiKey){
   item.pending=true;$('#checkDictation').textContent='批改中…';$('#checkDictation').disabled=true;$('#previousDictation').disabled=true;$('#nextDictation').disabled=true;$('#dictationShow').disabled=true;$('#dictationHint').disabled=true;input.readOnly=true;$('#practiceScope').disabled=true;$('#practiceError').textContent='';
   try{result=await requestGrade(word,item.input);}catch(error){item.pending=false;if(current()){renderDictation();showError(error.message);}return;}
   item.pending=false;
  }
  recordPractice(state,item,result);savePractice(state);
  if(current())renderDictation(true);
 }
 $('#checkDictation').onclick=()=>check();
 $('#nextDictation').onclick=()=>move(1);
 $('#previousDictation').onclick=()=>move(-1);
 input.onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();check();}};
 $('#dictationHint').onclick=()=>{item.hints++;drawSlots();$('#dictationHint').textContent='继续提示';savePractice(state);};$('#dictationShow').onclick=()=>check(true);
 if(item.result)renderResult();else if(item.error)showError(item.error);
 if(item.pending){input.readOnly=true;for(const id of ['checkDictation','previousDictation','nextDictation','dictationHint','dictationShow','practiceScope'])$('#'+id).disabled=true;$('#checkDictation').textContent='批改中…';}
}


let playback=null,dictionaryAudio=null;
function stopPronunciation(){
 const current=playback;if(!current)return;
 playback=null;
 clearTimeout(current.timer);
 if(current.audio){
  current.audio.onended=current.audio.onerror=current.audio.onplaying=null;
  current.audio.pause();current.audio.removeAttribute('src');current.audio.load();
 }
 if(current.utterance)window.speechSynthesis?.cancel();
}
function speak(text,dictionary,automatic=false){
 stopPronunciation();
 const current={};playback=current;
 const finish=message=>{
  if(playback!==current)return;
  stopPronunciation();if(message)toast(message);
 };
 const systemVoice=()=>{
  if(playback!==current)return;
  if(!englishVoice){finish(dictionary?'词典音频暂时无法播放，请稍后再试。':'此设备没有可用的英语语音。');return;}
  const utterance=new SpeechSynthesisUtterance(text);
  current.utterance=utterance;
  utterance.voice=englishVoice;utterance.lang=englishVoice.lang;utterance.rate=.94;
  utterance.onend=()=>finish();utterance.onerror=()=>finish('发音未能播放，请再试一次。');
  window.speechSynthesis.speak(utterance);
 };
 if(!dictionary){systemVoice();return;}
 const audio=dictionaryAudio??=new Audio();current.audio=audio;
 const fallback=()=>{
  if(playback!==current||!current.audio)return;
  clearTimeout(current.timer);current.audio=null;
  audio.onended=audio.onerror=audio.onplaying=null;
  audio.pause();audio.removeAttribute('src');audio.load();
  systemVoice();
 };
 audio.onplaying=()=>clearTimeout(current.timer);
 audio.onended=()=>finish();
 audio.onerror=fallback;
 audio.src='https://dict.youdao.com/dictvoice?type=2&audio='+encodeURIComponent(text.trim());
 current.timer=setTimeout(fallback,6500);
 audio.play().catch(error=>{
  if(playback!==current)return;
  if(automatic&&error.name==='NotAllowedError'){finish();return;}
  fallback();
 });
}
window.addEventListener('pagehide',stopPronunciation);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPronunciation();});
document.addEventListener('keydown',e=>{if(view==='dictation'&&e.key==='Enter'&&!e.isComposing&&!$('dialog[open]')&&!/INPUT|TEXTAREA|BUTTON|SELECT/.test(e.target.tagName)&&dictation?.queue[dictation.index]?.result){e.preventDefault();$('#nextDictation')?.click();return;}if(view!=='review'||animating||!session||session.back||!session.queue.length||session.quick||$('dialog[open]')||/INPUT|TEXTAREA|BUTTON/.test(e.target.tagName))return;if(e.code==='Space'&&!session.revealed){e.preventDefault();session.hint?reveal('again'):showHint();}if(e.key==='1'&&!session.revealed)reveal('again');if(e.key==='2'&&!session.revealed)reveal(session.hint?'hard':'good');if(e.key==='Enter'&&session.revealed)nextWord();});
setInterval(()=>{if($('#studyTime')&&session)$('#studyTime').innerHTML=`${Math.floor((Date.now()-session.start)/60000)}<small> min</small>`;},15000);
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{session=null;({home,library,favorites,notebook,analysis:()=>notebook('all','all','analysis')})[b.dataset.view]();});$('.brand').onclick=e=>{e.preventDefault();session=null;home();};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());function openSettings(){settingsTab('practice');$('#settingsAutoVoice').checked=autoVoice;syncFields();try{$('#exportRecovery').hidden=!localStorage.getItem(KEY+'-recovery');}catch{}$('#apiKey').value=apiKey;$('#model').value=model;$('#settingsStatus').textContent='';showAppDialog($('#settingsDialog'));}
function settingsTab(id){
 $('#settingsPracticePanel').hidden=id!=='practice';$('#settingsDataPanel').hidden=id!=='data';
 document.querySelectorAll('[data-settings-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.settingsTab===id)));
 $('#settingsDialog').scrollTop=0;
}
document.querySelectorAll('[data-settings-tab]').forEach(b=>b.onclick=()=>settingsTab(b.dataset.settingsTab));
$('#settings').onclick=openSettings;
$('#settingsAutoVoice').onchange=$('#studyAutoVoice').onchange=e=>setAutoVoice(e.target.checked);
$('#saveSettings').onclick=()=>{const next={key:$('#apiKey').value.trim(),model:$('#model').value.trim()||'deepseek-flash'};try{saveApiSettings(localStorage,next);apiKey=next.key;model=next.model;$('#apiKey').value='';$('#settingsDialog').close();toast(apiKey?'设置已保存':'API Key 已清除');}catch{$('#settingsStatus').textContent='浏览器保存失败，请检查浏览器存储设置后重试。';}};
$('#clearApiKey').onclick=()=>{try{saveApiSettings(localStorage,{key:'',model});apiKey='';$('#apiKey').value='';$('#settingsStatus').textContent='API Key 已清除';}catch{$('#settingsStatus').textContent='清除失败，请重试。';}};
$('#backup').onclick=()=>{let content=JSON.stringify({...data,version:1},null,2),damaged=false;try{const raw=localStorage.getItem(KEY);if(raw){try{mergeLearning(JSON.parse(raw),{decks:[],history:[]});}catch{content=raw;damaged=true;}}}catch{toast('无法读取浏览器存储，将导出当前页面中的数据。');}const blob=new Blob([content],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`页词${damaged?'故障原始数据':'备份'}-${today()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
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
let syncConfig=null, syncTimer, syncing=false, syncAgain=false,syncNotice='',syncPhase='off';
try{syncConfig=syncSettings(localStorage);}catch{}
function scheduleSync() {
 if(!syncConfig)return;
 if(syncing){syncAgain=true;return;}
 if(syncTimer)return;
 syncMessage('本机更改等待上传','pending');
 syncTimer=setTimeout(()=>runSync(),800);
}

let syncViewPending=false;
function refreshSyncedView(){
 if(!syncViewPending||$('dialog[open]')||document.activeElement?.matches('input,textarea,select,[contenteditable=true]'))return;
 syncViewPending=false;
 if(!renderedRoute||['review','dictation'].includes(renderedRoute.page))return;
 const x=window.scrollX,y=window.scrollY;
 const fields=['wordSearch','fullWordList','chapterSearch','bookYear','bookTag','bookQuery'];
 const saved=fields.flatMap(id=>{const el=document.getElementById(id);return el?[{id,value:el.value,checked:el.checked}]:[];});
 const paper=$('#bookPaper')?.scrollTop,side=$('#bookToc');
 const sidebarHidden=side?.hidden;
 restoringRoute=true;
 try{restoreRoute(renderedRoute);}finally{restoringRoute=false;}
 for(const field of saved){
  const el=document.getElementById(field.id);if(!el)continue;
  if(el.type==='checkbox'){el.checked=field.checked;el.dispatchEvent(new Event('change'));}
  else if(field.value&&(!el.options||[...el.options].some(option=>option.value===field.value))){el.value=field.value;el.dispatchEvent(new Event(el.options?'change':'input'));}
 }
 if(sidebarHidden!==undefined&&$('#bookToc')&&$('#bookToc').hidden!==sidebarHidden)$('#bookTocToggle').click();
 if(paper&&$('#bookPaper'))$('#bookPaper').scrollTop=paper;
 window.scrollTo(x,y);
}
document.addEventListener('focusout',()=>{if(syncViewPending)setTimeout(refreshSyncedView,0);});
document.addEventListener('close',()=>{if(syncViewPending)setTimeout(refreshSyncedView,0);},true);

function syncMessage(message,phase=syncPhase) {
 syncNotice=message;syncPhase=phase;
 $('#syncStatus').textContent=message;
 const button=$('#syncShortcut');
 button.textContent=phase==='pending'?'待同步':phase==='busy'?'同步中…':phase==='success'?'已同步 '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):phase==='error'?'同步失败':syncConfig?'立即同步':'未开启同步';
 button.dataset.state=phase;button.title=message;button.setAttribute('aria-label',message+(phase==='error'||!syncConfig?' 打开同步设置':' 点击立即同步'));button.disabled=phase==='busy';
}

async function runSync(candidate=syncConfig, connecting=false) {
 if(!candidate)return;
 clearTimeout(syncTimer);syncTimer=null;
 if(syncing){if(connecting)syncMessage('同步进行中，请稍后再试。');else syncAgain=true;return;}
 syncing=true;
 syncMessage('正在同步…','busy');
 try{
  const merged=await syncLearning(candidate,()=>data);
  if(!connecting && syncConfig!==candidate)return;
  const next=mergeLearning(merged,data);
  if(JSON.stringify(next)!==JSON.stringify(data)){
   if(!persist(next,false))throw Error('同步成功，但当前设备保存失败。');
   syncViewPending=true;refreshSyncedView();
  }
  if(connecting){storeSyncSettings(localStorage,candidate);syncConfig=candidate;syncFields();}
  if(!syncAgain)syncMessage('已同步 · '+new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),'success');
  if(connecting)toast('手机与平板同步已开启');
 }catch(error){syncMessage(error.message==='Failed to fetch'?'无法连接 GitHub，稍后会重试。':error.message,'error');}
 finally{syncing=false;if(syncAgain){syncAgain=false;scheduleSync();}}
}

function syncFields() {
 $('#syncStatus').textContent=syncNotice||(syncConfig?'这台设备已连接同步。':'这台设备尚未连接同步。');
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
 try{storeSyncSettings(localStorage,null);syncConfig=null;clearTimeout(syncTimer);syncTimer=null;syncFields();syncMessage('已断开，学习数据仍保存在当前设备。','off');}
 catch{syncMessage('无法更新本地设置，请重试。');}
};
window.addEventListener('focus',()=>runSync());
window.addEventListener('online',()=>runSync());
document.addEventListener('visibilitychange',()=>{if(!document.hidden||syncTimer)runSync();});
setInterval(()=>{if(syncConfig&&!document.hidden&&!syncing&&navigator.onLine)runSync();},15000);
window.addEventListener('pageshow',event=>{if(event.persisted)runSync();});



window.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue){try{data=mergeLearning(JSON.parse(e.newValue),data);syncViewPending=true;refreshSyncedView();toast('已合并其他窗口的数据，当前练习继续保留。');}catch{toast('其他窗口的数据无法读取，当前数据已保留。');}}});
if(location.hostname.endsWith('.github.io'))$('#keyUsage').textContent='Key 与模型设置保存在当前浏览器，刷新后自动恢复。Key 仅直接发送到 api.deepseek.com，不写入词本、备份或 GitHub。';
history.replaceState({...history.state,overlay:undefined},'');
restoringRoute=true;restoreRoute(initialRoute);restoringRoute=false;
$('#syncShortcut').onclick=()=>{if(!syncConfig||syncPhase==='error'){openSettings();settingsTab('data');$('.sync-settings').open=true;$('.sync-settings').scrollIntoView({block:'start'});}else runSync();};
syncMessage(syncConfig?'这台设备已连接同步。':'这台设备尚未连接同步。','off');
if(syncConfig)runSync();

$('#exportRecovery').onclick=()=>{try{const raw=localStorage.getItem(KEY+'-recovery');if(!raw)return;const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([raw],{type:'text/plain;charset=utf-8'}));link.download='页词原始数据故障备份.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}catch{toast('导出失败，请检查浏览器存储设置。');}};
$('#organizeCatalog').onclick=()=>{$('#settingsDialog').close();setTimeout(organizeLibrary,100);};
$('#settingsBackup').onclick=()=>$('#backup').click();
$('#settingsRestore').onclick=()=>$('#restore').click();
$('#openTrash').onclick=()=>{$('#settingsDialog').close();trashView();};
