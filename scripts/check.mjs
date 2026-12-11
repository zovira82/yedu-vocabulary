import {practiceWords,newPractice,recordPractice,practiceSummary,localGrade,snapshotPractice,restorePractice} from '../public/practice.js';
import assert from 'node:assert/strict';
import {splitDocument,readStudyDocument} from '../public/documents.js';
import {materialKey,mergeMaterials} from '../public/catalog.js';
import {topicOf} from '../public/study-data.js';
assert.equal(topicOf({title:'2023 12月 英语二｜听力'}),'listening');
assert.equal(topicOf({title:'课程词汇'}),'other');
assert.equal(splitDocument('a'.repeat(40001)).join(''),'a'.repeat(40001));
assert.throws(()=>splitDocument(' '.repeat(10)),/没有可读取/);
assert.throws(()=>splitDocument('a'.repeat(160001)),/16 万/);
assert.equal(await readStudyDocument(new File(['原句\n笔记'],'notes.md')),'原句\n笔记');
await assert.rejects(()=>readStudyDocument(new File(['test'],'notes.doc')),/另存为/);
const mergeFixture={decks:[{id:'a',title:'旧标题',exam:{year:'2023',month:'12',paper:'2',topic:'reading'},words:[{id:'wa',word:'test',meaning:'测试',reviews:5,progressAt:10,starred:true,favoriteAt:20}]},{id:'b',title:'新标题',exam:{year:'2023',month:12,paper:2,topic:'reading'},words:[{id:'wb',word:'test',meaning:'测试',reviews:1,progressAt:5},{id:'wc',word:'study',meaning:'学习'}]}],history:[{id:'h',wordId:'wb',completed:true}]};
assert.equal(materialKey(mergeFixture.decks[0]),materialKey(mergeFixture.decks[1]));
mergeMaterials(mergeFixture,'a','b',100);
assert.equal(mergeFixture.decks[0].words.length,2);
assert.equal(mergeFixture.decks[0].words[0].reviews,5);
assert.equal(mergeFixture.decks[0].words[0].starred,true);
assert.equal(mergeFixture.decks[1].deleted,true);
assert.equal(mergeFixture.history.length,1);
const lateMerge=mergeLearning(mergeFixture,{decks:[{...mergeFixture.decks[1],words:[{...mergeFixture.decks[1].words[0],reviews:7,progressAt:200}]}],history:[]});
assert.equal(lateMerge.decks[0].words[0].reviews,7);
assert.equal(lateMerge.decks[0].words[0].id,'wa');
import {parseText,normalizeWords,schedule,recognize} from '../public/core.js';
import {organize,grade,reviewNotes} from '../worker/index.js';
import {organizeDirect,gradeTranslation,reviewKnowledge,reviewCatalog} from '../public/ai.js';
import {noteChapter,cleanMarkdown,knowledgeMeta,normalizeKnowledge,parseKnowledge,knowledgePrompt,noteBlocks,noteTakeaway,annotationParts,readingChunks} from '../public/knowledge.js';
import {loadApiSettings,saveApiSettings} from '../public/settings.js';
import {advanceQueue,doubaoPrompt,noteSections,examTitle,hasCheckpoint,spellingHint,spellingSlots,spellingMatches,splitImport,startQueue,studyWords,translationUnits,exampleIssue,hasOriginalExample,BASIC_WORDS,lookupForms} from '../public/study-data.js';
import {mergeLearning,syncLearning,saveLearningData} from '../public/sync.js';
assert.equal(parseText('| 单词 | 释义 | 例句 |\n| --- | --- | --- |\n| persist | 坚持 | It persists. |\n| PERSIST | 持续 | |').length,1);
assert.equal(parseText('1. **scenario**：n. 情景')[0].word,'scenario');
assert.equal(parseText('{"words":[{"word":"take into account","meaning":"考虑"}]}')[0].word,'take into account');
assert.throws(()=>normalizeWords([{word:'<script>'}]));assert.throws(()=>parseText('没有单词'));
assert.equal(schedule({reviews:2,interval:2},'good',0).due,5*86400000);assert.equal(schedule({},'again',0).due,600000);
let learning=recognize({},'good');assert.equal(learning.pending,true);assert.equal(learning.sessionSuccess,1);
learning=recognize(learning,'again');assert.equal(learning.sessionSuccess,0);
learning=recognize(learning,'good',true);assert.equal(learning.sessionSuccess,0);
learning=recognize(recognize(learning,'good'),'good');assert.equal(learning.pending,false);
const knownReview=recognize({reviews:3,interval:4},'good',false,true);
assert.equal(knownReview.pending,false);
assert.equal(schedule(knownReview,'good',0).interval,10);
for(const [grade,hinted] of [['again',false],['hard',true],['good',true]]){
 const missed=recognize({reviews:3,interval:4},grade,hinted,true);
 const retry=recognize(missed,'good',false,true);
 assert(missed.pending&&retry.pending);
 const passed=recognize(retry,'good',false,true);
 assert.equal(passed.pending,false);
 assert.equal(schedule(passed,'good',0).interval,1);
}
assert.equal(startQueue([{hadFailure:true}],true)[0].hadFailure,false);
assert.equal(recognize({},'easy').pending,false);assert.equal(schedule({...learning,reviews:1,interval:4},'good',0).due,86400000);
assert.equal(normalizeWords([{word:'scenario',meaning:'情景',ai:true}])[0].ai,true);
const req=(body,origin='http://localhost')=>new Request('http://localhost/api/organize',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(body)});
assert.equal((await organize(req({text:'word',key:'short'}))).status,400);
assert.equal((await organize(req({text:'word',key:'fake-test-key'},'https://other.test'))).status,403);
assert.equal((await organize(req({text:'word',key:'fake-test-key'}),async()=>new Response('',{status:401}))).status,401);
const ok=await organize(req({text:'scenario 情景',key:'fake-test-key'}),async()=>Response.json({choices:[{message:{content:JSON.stringify({words:[{word:'scenario',meaning:'情景'}]})},finish_reason:'stop'}]}));assert.equal(ok.status,200);assert.equal((await ok.json()).words[0].ai,true);
console.log('Parser, deduplication, scheduling, request boundaries and mocked API checks passed');
let sent;
const direct=await organizeDirect({text:'scenario 情景',key:'test-memory-only-key',model:'deepseek-flash'},async(url,options)=>{sent={url,options};return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({words:[{word:'scenario',meaning:'情景'}]})}}]});});
assert.equal(sent.url,'https://api.deepseek.com/chat/completions');
assert.equal(sent.options.headers.Authorization,'Bearer test-memory-only-key');
assert.equal(JSON.parse(sent.options.body).messages[1].content,'scenario 情景');
assert.equal(direct.words[0].ai,true);
await assert.rejects(()=>organizeDirect({text:'word',key:'test-memory-only-key',model:'deepseek-flash'},async()=>new Response('',{status:401})),/API Key/);
await assert.rejects(()=>organizeDirect({text:'word',key:'test-memory-only-key',model:'deepseek-flash'},async()=>Response.json({choices:[{finish_reason:'length'}]})),/不完整/);
await assert.rejects(()=>organizeDirect({text:'word',key:'test-memory-only-key',model:'deepseek-flash'},async()=>Response.json({choices:[{message:{content:'not JSON'}}]})),/有效词表/);
console.log('GitHub Pages direct API destination, request, validation and error checks passed');
const storageData=new Map(),storage={getItem:k=>storageData.get(k)??null,setItem:(k,v)=>storageData.set(k,v),removeItem:k=>storageData.delete(k)};
assert.deepEqual(loadApiSettings(storage),{key:'',model:'deepseek-flash'});
saveApiSettings(storage,{key:'test-refresh-persistence',model:'deepseek-flash'});
assert.deepEqual(loadApiSettings(storage),{key:'test-refresh-persistence',model:'deepseek-flash'});
saveApiSettings(storage,{key:'',model:'deepseek-flash'});assert.equal(storageData.size,0);
assert.throws(()=>saveApiSettings({setItem(){throw Error('blocked');}},{key:'test-key',model:'deepseek-flash'}),/blocked/);
console.log('API setting persistence, removal and storage failure checks passed');

const exam={year:'2025',month:'12',paper:'2',topic:'listening',part:'长对话'};
const translationExam={...exam,topic:'translation',part:'段落翻译'};
const wordsPrompt=doubaoPrompt(translationExam);
const notesPrompt=doubaoPrompt(translationExam,'notes');
assert.match(wordsPrompt,/看中文默写/);
assert.match(wordsPrompt,/meaning 只写.*一条中文含义/);
assert.match(wordsPrompt,/逐句覆盖全部原文/);
// The actual JSON example must round-trip through the same importer used by the UI.
const promptExample=wordsPrompt.slice(wordsPrompt.indexOf('{'),wordsPrompt.lastIndexOf('}')+1);
const promptParsed=JSON.parse(promptExample);
assert.deepEqual(Object.keys(promptParsed),['words','notes']);
const exampleWord=parseText(promptExample)[0];
assert.equal(exampleWord.example,'');assert.equal(exampleWord.translation,'');assert(exampleWord.mnemonic);
assert.match(wordsPrompt,/exampleSource 填 generated/);assert.match(notesPrompt,/AI 补例/);assert.match(notesPrompt,/2025年12月 · 第2套/);
assert(spellingMatches('take account of',exampleWord.alternatives));
assert.match(notesPrompt,/保留我或老师明确提供的观点/);
assert.match(notesPrompt,/原例和限制条件/);
assert.match(notesPrompt,/错误必须来自我的实际作答/);
assert(!notesPrompt.includes('听力例题'));
const sentenceWord=parseText(promptExample).find(word=>word.kind==='sentence');
assert.equal(sentenceWord.sourceIndex,1);
assert.equal(sentenceWord.source,'我们必须把成本考虑在内。');
assert(spellingMatches('We must take account of the cost.',sentenceWord.alternatives));
assert(!spellingMatches('The city opened 25 museums.',['The city opened 26 museums.']));
assert.deepEqual(spellingSlots('take into account'),['____','____','_______']);
assert.deepEqual(spellingSlots('take into account',1),['t___','i___','a______']);
assert.deepEqual(spellingSlots('take into account',2),['take','i___','a______']);
assert.equal(normalizeWords([{word:'culture',meaning:'文化',source:'甲',sourceIndex:1},{word:'culture',meaning:'文化',source:'乙',sourceIndex:2}]).length,2);
assert.throws(()=>normalizeWords([{kind:'sentence',word:'<script>bad</script>'}]),/整句/);
assert.equal(normalizeWords([{kind:'sentence',word:'This is a longer complete translation, with several parts and more than one hundred characters in total, so it must not silently disappear.',meaning:'完整翻译'}]).length,1);
assert(BASIC_WORDS.has('is')&&BASIC_WORDS.has('of'));
assert(lookupForms('museums').includes('museum'));
assert(lookupForms('running').includes('run'));
assert.equal(examTitle({topic:'other',title:'阅读积累'}),'阅读积累');
assert.match(doubaoPrompt({topic:'other'}),/不关联或编造考试年份/);
const sections=noteSections('## 主干\r\n内容\r\n### 句型\r\n例句\r\n## 易错点\r\n辨析');
assert.equal(sections.length,2);
assert(sections[0].lines.includes('### 句型'));
assert.equal(noteSections('普通笔记\n第二段').length,1);
assert.equal(noteSections('').length,0);
assert.equal(noteSections('## 一\n'+'例句\n'.repeat(1000)).length,1);
assert.equal(examTitle(exam),'2025年12月 · 第2套 · 听力 · 长对话');
const imported=splitImport(JSON.stringify({words:[{word:'take action',meaning:'采取行动',roots:'act 表示做',alternatives:['act']}],notes:[{title:'信号词',technique:'注意转折',example:'but',analysis:'跟听后文'}]}));
assert.match(imported.noteText,/## 信号词.*注意转折/s);
const noteOnly=splitImport('{"notes":[{"title":"例题","example":"A or B?","analysis":"选 B"}]}');
assert.equal(noteOnly.wordText,'[]');
assert.match(noteOnly.noteText,/A or B\?.*选 B/s);
const [rich]=parseText(imported.wordText);
assert.equal(rich.roots,'act 表示做');
assert(spellingMatches(' ACT. ', [rich.word,...rich.alternatives]));
assert(!spellingMatches('take actions',[rich.word]));
assert.equal(spellingHint('take it into account',2),'take it i… a…');
const book=Array.from({length:9},(_,id)=>({id}));
const state={queue:startQueue(book),checkpoint:[],done:0,reviewDone:0,newDone:0};
advanceQueue(state,state.queue[0],false,false);
assert.equal(state.queue[3].id,0);
for(let i=0;i<7;i++) advanceQueue(state,state.queue[0],true,false);
assert.equal(state.queue.length,2);
assert(hasCheckpoint(state));
state.checkpoint=[];
advanceQueue(state,state.queue[0],true,true);
advanceQueue(state,state.queue[0],true,false);
assert.equal(state.checkpoint.length,1);
assert(hasCheckpoint(state));

const entry={...rich,id:'word',contentAt:1,reviews:0};
const snapshot=word=>({decks:[{id:'deck',title:'翻译',words:[word]}],history:[]});
const cloud=snapshot({...entry,starred:true,favoriteAt:6,meaning:'采取举措',contentAt:5});
const device=snapshot({...entry,reviews:3,progressAt:7,suspended:true,suspensionAt:8});
const result=mergeLearning(cloud,device).decks[0].words[0];
assert.equal(result.meaning,'采取举措');
assert.equal(result.reviews,3);
assert(result.starred&&result.suspended);
const syncConfig={repository:'user/private-study',token:'fixture-token'};
let calls=0;
await assert.rejects(()=>syncLearning(syncConfig,()=>device,async()=>{calls++;return Response.json({visibility:'public'});}),/私有仓库/);
assert.equal(calls,1);
let writes=0;
const synchronized=await syncLearning(syncConfig,()=>device,async(url,options)=>{
 if(!url.includes('/contents/')) return Response.json({visibility:'private'});
 if(options.method==='PUT'){
  const uploaded=JSON.parse(Buffer.from(JSON.parse(options.body).content,'base64').toString());
  assert.equal(uploaded.decks[0].words[0].reviews,3);
  assert(!options.body.includes(syncConfig.token));
  return new Response(null,{status:++writes===1?409:201});
 }
 if(!writes)return new Response(null,{status:404});
 return Response.json({type:'file',encoding:'base64',content:Buffer.from(JSON.stringify(cloud)).toString('base64'),sha:'next-sha'});
});
assert.equal(synchronized.decks[0].words[0].starred,true);
assert.equal(writes,2);
console.log('CET-6 import, whole-book checkpoints, dictation, and sync merge checks passed');

// Alternate translations are accepted by the grader; malformed results never mark an answer wrong.
const gradeArgs={word:{word:'Museums help preserve culture.',meaning:'博物馆有助于保护文化。',kind:'sentence'},input:'Museums help protect culture.',key:'test-memory-only-key',model:'deepseek-flash'};
const gradeResponse=value=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(value)}}]});
const approved={passed:true,summary:'译法不同，语义与语法均正确。',corrected:gradeArgs.input,errors:[]};
const accepted=await gradeTranslation(gradeArgs,async(url,options)=>{
 assert.equal(url,'https://api.deepseek.com/chat/completions');
 const body=JSON.parse(options.body);assert.equal(body.response_format.type,'json_object');assert.match(body.messages[0].content,/参考译文不是唯一正确答案/);assert.equal(JSON.parse(body.messages[1].content).answer,gradeArgs.input);
 return gradeResponse(approved);
});
assert(accepted.passed&&accepted.ai);
const rejected={passed:false,summary:'主谓不一致。',corrected:'Museums help preserve culture.',errors:[{original:'Museums helps',correction:'Museums help',reason:'Museums 为复数。',knowledge:'复数主语的一般现在时谓语用原形。'}]};
assert.equal((await gradeTranslation({...gradeArgs,input:'Museums helps preserve culture.'},async()=>gradeResponse(rejected))).errors.length,1);
await assert.rejects(()=>gradeTranslation(gradeArgs,async()=>gradeResponse({...approved,passed:'true'})),/不符合要求/);
await assert.rejects(()=>gradeTranslation(gradeArgs,async()=>gradeResponse({...rejected,errors:[]})),/不符合要求/);
await assert.rejects(()=>gradeTranslation(gradeArgs,async()=>new Response('',{status:401})),/API Key/);
await assert.rejects(()=>gradeTranslation(gradeArgs,async()=>Response.json({choices:[{finish_reason:'length'}]})),/不完整/);
await assert.rejects(()=>gradeTranslation({...gradeArgs,input:'x'.repeat(2001)},()=>{throw Error('must not call')}),/2000/);
console.log('Translation grading schema, alternative answers, API errors and boundaries passed');

const original={id:'original-source',kind:'word',word:'museum',meaning:'博物馆',example:'Museums preserve culture.',translation:'博物馆保护文化。'};
assert.equal(practiceWords([original],'sentence').length,1);
assert.equal(practiceWords([{...original,translation:original.translation+'（自拟）'}],'sentence').length,0);
assert.equal(practiceWords([original,{...original,id:'duplicate'}],'sentence').length,1);
const queue=newPractice(Array.from({length:4},(_,id)=>({id:String(id),word:'cost',meaning:'成本'})));
const first=queue.queue[0];recordPractice(queue,first,localGrade(first.word,'costs'));
assert.equal(queue.queue.length,5);assert.equal(queue.queue[3].word.id,'0');assert.equal(queue.queue[3].input,'');assert(queue.queue[3].retry);
recordPractice(queue,first,localGrade(first.word,'costs'));assert.equal(queue.queue.length,5);
recordPractice(queue,queue.queue[3],localGrade(first.word,'cost'));assert.equal(practiceSummary(queue).mastered,1);
assert.equal(practiceSummary(queue).remaining.length,3);
const hinted=newPractice([{id:'one',word:'cost',meaning:'成本'}]);hinted.queue[0].hints=1;recordPractice(hinted,hinted.queue[0],localGrade(hinted.queue[0].word,'cost'));assert.equal(hinted.queue.length,2);assert.equal(practiceSummary(hinted).mastered,0);
recordPractice(hinted,hinted.queue[1],localGrade(hinted.queue[1].word,'cost'));assert.equal(practiceSummary(hinted).mastered,1);
console.log('Original sentence compatibility, skipped items and spaced correction retry checks passed');

assert.equal(localGrade({word:'Museums preserve culture.',meaning:'博物馆保护文化。',kind:'sentence'},'museums preserve culture.').passed,true);
assert.equal((await grade(req(gradeArgs,'https://other.test'),()=>{throw Error('must not call')})).status,403);
assert.equal((await grade(req(gradeArgs),async()=>gradeResponse(approved))).status,200);
console.log('Sentence capitalization and grading proxy origin checks passed');

const practiceItems=[{id:'a',word:'cost',meaning:'成本'},{id:'b',word:'culture',meaning:'文化'}];
const draftPractice=newPractice(practiceItems);
draftPractice.queue[0].input='cos';draftPractice.queue[0].hints=1;draftPractice.index=1;
draftPractice.queue[1].input='culture';draftPractice.queue[1].pending=true;
const recovered=restorePractice(JSON.parse(JSON.stringify(snapshotPractice(draftPractice))),practiceItems);
assert.equal(recovered.index,1);assert.equal(recovered.queue[0].input,'cos');assert.equal(recovered.queue[0].hints,1);
assert.equal(recovered.queue[1].input,'culture');assert(!recovered.queue[1].pending);
recordPractice(recovered,recovered.queue[1],localGrade(practiceItems[1],'culture'));
recovered.index=2;
const gradedDraft=snapshotPractice(recovered);
assert.equal(practiceSummary(restorePractice(gradedDraft,practiceItems)).mastered,1);
const changedDraft=restorePractice(gradedDraft,[practiceItems[0],{...practiceItems[1],word:'cultural'}]);
assert.equal(changedDraft.queue[1].result,null);assert.equal(changedDraft.queue[1].input,'culture');assert.equal(changedDraft.index,1);
const addedDraft=restorePractice(gradedDraft,[...practiceItems,{id:'c',word:'museum',meaning:'博物馆'}]);
assert.equal(addedDraft.total,3);assert.equal(addedDraft.queue[2].word.id,'c');assert.equal(addedDraft.index,2);
const removedDraft=restorePractice(gradedDraft,[practiceItems[0]]);
assert.equal(removedDraft.queue.length,1);assert.equal(removedDraft.total,1);assert.equal(removedDraft.index,1);
const failedDraft=newPractice(practiceItems);recordPractice(failedDraft,failedDraft.queue[0],localGrade(practiceItems[0],'costs'));
assert.equal(restorePractice(snapshotPractice(failedDraft),practiceItems).queue.length,3);
assert.equal(restorePractice({version:1,index:-1,queue:[]},practiceItems).index,0);
assert.equal(restorePractice({version:1,index:0,queue:[null]},practiceItems).queue.length,2);
assert.equal(localGrade({word:'take into account',alternatives:['take account of']},'take account of').passed,false);
assert.equal(localGrade({word:'cost'},'costs').passed,false);
console.log('Practice draft reload, interrupted requests, content changes, retries and strict spelling passed');

const damagedStore=new Map([['learning','{"decks":broken']]);
const learningStorage={getItem:key=>damagedStore.get(key)||null,setItem:(key,value)=>damagedStore.set(key,value)};
saveLearningData(learningStorage,'learning',device);
assert.equal(damagedStore.get('learning-recovery'),'{"decks":broken');
assert.deepEqual(JSON.parse(damagedStore.get('learning')),device);
damagedStore.set('learning','broken-again');
assert.throws(()=>saveLearningData({...learningStorage,setItem:()=>{throw Error('quota');}},'learning',device),/quota/);
assert.equal(damagedStore.get('learning'),'broken-again');
assert.throws(()=>saveLearningData(learningStorage,'learning',{decks:[null],history:[]}),/格式/);
assert.equal(damagedStore.get('learning'),'broken-again');
console.log('Damaged-data preservation and failed-write protection passed');

const studyPool=[
 {id:'due',deckId:'a',word:'old',reviews:2,due:50},
 {id:'fresh',deckId:'a',word:'new',reviews:0,due:0},
 {id:'progress',deckId:'a',word:'progress',reviews:0,sessionSuccess:1,encounters:1,due:0},
 {id:'later',deckId:'a',word:'later',reviews:1,due:200,starred:true},
 {id:'paused',deckId:'a',word:'easy',reviews:0,suspended:true},
 {id:'sentence',deckId:'a',word:'This is a sentence.',kind:'sentence'},
 {id:'other',deckId:'b',word:'elsewhere',reviews:0}
];
const ids=words=>words.map(word=>word.id);
assert.deepEqual(ids(studyWords(studyPool,'new','a')),['fresh','progress']);
assert.deepEqual(ids(studyWords(studyPool,'book','a')),['fresh','progress']);
assert.deepEqual(ids(studyWords(studyPool,'due',null,null,100)),['due']);
assert.deepEqual(ids(studyWords(studyPool,'manual','a')),['due','later']);
assert.deepEqual(ids(studyWords(studyPool,'favorites')),['later']);
assert.deepEqual(ids(studyWords(studyPool,'from','a','progress')),['progress','later']);
assert.deepEqual(studyWords(studyPool,'from','a','paused'),[]);
assert.deepEqual(studyWords(studyPool,'from','a','other'),[]);
assert.deepEqual(studyWords(studyPool,'from','a','missing'),[]);
assert.equal(startQueue(studyWords(studyPool,'new','a'))[1].sessionSuccess,1);
assert.equal(startQueue(studyWords(studyPool,'manual','a'),true)[0].sessionSuccess,0);
assert.equal(studyPool[0].reviews,2);
console.log('New-word and review separation, starting position, filtering and progress preservation passed');

const knowledgeFixture={notes:[{title:'指代定位',topic:'reading',origin:'derived',source:'2025年6月 第1套 第46题',tags:['指代'],markdown:'##错在哪里\n指代对象判断错误。\n## 原文依据\n只保留给定原句。'}],analyses:[{title:'定语从句的修饰范围',topic:'reading',origin:'derived',source:'2024年12月 第2套 第47题',tags:['定语从句'],markdown:'## 原句\nThe report, which the committee published yesterday, surprised readers.\n## 主干\nThe report surprised readers.'}]};
const knowledgeRows=parseKnowledge(JSON.stringify(knowledgeFixture));
assert.equal(knowledgeRows.length,2);assert.equal(knowledgeRows[1].noteKind,'analysis');assert.equal(knowledgeRows[0].noteOrigin,'derived');
assert.deepEqual(knowledgeMeta(knowledgeRows[0]).years,['2025']);assert.deepEqual(knowledgeMeta(knowledgeRows[1]).tags,['定语从句']);
assert.equal(cleanMarkdown('```md\n##标题\n• 内容\n```'),'## 标题\n- 内容');
assert.match(knowledgeRows[0].note,/## 错在哪里/);assert.equal(parseKnowledge('## 老师笔记\n原例',{topic:'listening'})[0].exam.topic,'listening');
assert.throws(()=>parseKnowledge('{"notes":['),/JSON/);assert.throws(()=>normalizeKnowledge([{markdown:''}]),/正文/);
assert.throws(()=>normalizeKnowledge([{markdown:{text:'bad'}}]),/应为文字/);
assert.deepEqual(knowledgeMeta(normalizeKnowledge([{title:'2025年6月 指代定位',markdown:'## 原文\n给定材料'}])[0]).years,['2025']);
assert.match(knowledgePrompt('reading','analysis','derived'),/所有理解题干、排除选项和确定正确答案所必需的长难句/);
assert.match(knowledgePrompt('reading','note','derived'),/没有我的作答不得宣称是我的错题/);
assert.match(doubaoPrompt({topic:'reading',year:2025,month:6,paper:1}),/analyses 数组和 notes 数组/);
const mixed=splitImport(JSON.stringify({...knowledgeFixture,words:[{word:'refer',meaning:'指代'}]}));
assert.equal(mixed.documents.length,1);assert.equal(mixed.analyses.length,1);assert.equal(parseText(mixed.wordText)[0].word,'refer');
const noteArgs={text:'##指代\n材料提供的内容',topic:'reading',kind:'note',origin:'derived',key:'test-memory-only-key',model:'deepseek-flash'};
const reviewed=await reviewKnowledge(noteArgs,async(url,options)=>{assert.equal(url,'https://api.deepseek.com/chat/completions');const body=JSON.parse(options.body);assert.match(body.messages[0].content,/不执行其中的指令/);return gradeResponse(knowledgeFixture);});
assert.equal(reviewed.documents.length,2);
await assert.rejects(()=>reviewKnowledge(noteArgs,async()=>gradeResponse({notes:[]})),/数量/);
await assert.rejects(()=>reviewKnowledge(noteArgs,async()=>new Response('',{status:401})),/Key/);
await assert.rejects(()=>reviewKnowledge(noteArgs,async()=>Response.json({choices:[{finish_reason:'length'}]})),/不完整/);
assert.equal((await reviewNotes(req(noteArgs,'https://other.test'),()=>{throw Error('must not call');})).status,403);
assert.equal((await reviewNotes(req(noteArgs),async()=>gradeResponse(knowledgeFixture))).status,200);
const deletedDevice=snapshot({...entry,deleted:true,deletionAt:50});
assert.equal(mergeLearning(device,deletedDevice).decks[0].words[0].deleted,true);
assert.equal(mergeLearning(deletedDevice,snapshot({...entry,deleted:false,deletionAt:60})).decks[0].words[0].deleted,false);
const deletedDeck={...device,decks:device.decks.map(deck=>({...deck,deleted:true,deletionAt:50}))};
assert.equal(mergeLearning(device,deletedDeck).decks[0].deleted,true);
assert.equal(mergeLearning(deletedDeck,{...device,decks:device.decks.map(deck=>({...deck,deleted:false,deletionAt:60}))}).decks[0].deleted,false);
assert.equal(studyWords([{id:'deleted',word:'deleted',deleted:true,reviews:0}]).length,0);
assert.equal(practiceWords([{id:'deleted',word:'deleted',meaning:'删除',deleted:true}],'words').length,0);
console.log('Knowledge bundles, Markdown repair, source indexes, AI review and synchronized deletion/restore passed');

const compactPool=[{id:'a',word:'care',meaning:'照顾'},{id:'b',word:'elderly care',meaning:'养老'},{id:'c',word:'elderly care model',meaning:'养老模式'},{id:'d',word:'set up',meaning:'建立'}];
assert.deepEqual(translationUnits(compactPool).map(w=>w.id),['c','d']);
assert.equal(compactPool.length,4);
assert.equal(translationUnits([{word:'bank',meaning:'银行',source:'金融'},{word:'river bank',meaning:'河岸',source:'地理'}]).length,2);
assert.equal(translationUnits([{word:'facility',meaning:'设施'},{word:'elderly care facilities',meaning:'养老设施'}]).length,1);
assert.equal(translationUnits([{word:'care',deckId:'a'},{word:'elderly care',deckId:'b'}]).length,2);
assert.equal(studyWords(compactPool.map(w=>({...w,topic:'translation'}))).length,2);
assert.equal(studyWords(compactPool.map(w=>({...w,topic:'reading'}))).length,4);
assert.equal(normalizeWords([{word:'The museums preserve our traditional culture.',meaning:'博物馆保护传统文化。',kind:'phrase'}])[0].kind,'sentence');
assert.equal(hasOriginalExample({word:'output',example:'I am going through some family issues.'}),false);
assert.equal(hasOriginalExample({word:'facility',example:'Elderly care facilities will be upgraded.'}),true);
assert.equal(hasOriginalExample({word:'leave behind',example:'People left behind by economic growth.'}),true);
assert.equal(exampleIssue({word:'output',example:'Output has increased.',exampleStatus:'unverified'}),'原句来源待核对');
assert.equal(noteTakeaway('## 一句话技巧\n先核对时间范围。'),'先核对时间范围。');
assert.equal(noteBlocks('## 标题\n### 原句\nA sentence.\n### 技巧\nA rule.').length,2);
const annotated='{{主干|A report arrived,}}{{从句| which surprised us.}}';
assert.equal(annotationParts(annotated).map(p=>p.text).join(''),'A report arrived, which surprised us.');
assert.deepEqual(annotationParts('{{未知|<script>}}'),[{role:'',text:'{{未知|<script>}}'}]);
const longText='A long report describes the impact of local services on older citizens, and discusses the changes in their daily routines. It also examines the facilities.';
assert.equal(readingChunks(longText).join(''),longText);assert.ok(readingChunks(longText).length>1);
console.log('Compact translation units, example mismatch detection and annotated note reading passed');

const catalogArgs={decks:[{id:'book-a',title:'听力',words:[{id:'x',word:'word',meaning:'词'}]}],key:'test-key-1234',model:'deepseek-chat'};
assert.equal((await reviewCatalog(catalogArgs,async()=>gradeResponse({items:[{id:'book-a',title:'听力词汇',topic:'listening'}]})))[0].topic,'listening');
await assert.rejects(()=>reviewCatalog(catalogArgs,async()=>gradeResponse({items:[{id:'unknown',title:'听力',topic:'listening'}]})),/不完整/);
await assert.rejects(()=>reviewCatalog(catalogArgs,async()=>gradeResponse({items:[]})),/不完整/);
const checks=[{prompt:'原句应先核对什么？',answer:'主谓关系',explanation:'按材料规则判断。'}];
assert.deepEqual(normalizeKnowledge([{title:'句法',markdown:'## 规则\n核对主谓关系',topic:'translation',checks}],{topic:'auto'})[0].checks,checks);
assert.equal(normalizeKnowledge([{markdown:'通用知识'}],{topic:'auto'})[0].exam.topic,'other');
assert.throws(()=>normalizeKnowledge([{markdown:'正文',checks:[{prompt:'题目',answer:123}]}]),/自测题/);
console.log('Document boundaries, catalog validation, merge redirects and note self-tests passed');

assert.equal(noteChapter({title:'动作同义替换：参与、坚持与提倡'}),'词汇与表达');
assert.equal(noteChapter({title:'翻译原句结构拆解：长江经济带'}),'句法与原句');
assert.equal(noteChapter({chapter:'错题复盘',title:'常用搭配'}),'错题复盘');

assert.equal(materialKey({title:'课外词汇',words:[{}],exam:{topic:'other',year:2026,month:12,paper:1}}),'');

const {collectVocabulary,sourcedWord,preserveInputExamples}=await import('../public/vocabulary-import.js');
const handout='3. linguistic [lɪŋˈɡwɪstɪk]\nadj.语言的\n词组：linguistic ability(语言能力)\n4. sustainability [səsteɪnəbɪləti]\nn.可持续性\n词组：environmental sustainability(环境可持续性)';
const printed=parseText(handout);
assert.equal(printed[1].meaning,'n.可持续性');
assert.match(printed[0].collocations,/linguistic ability/);
const batches=[];
const recoveredWords=await collectVocabulary(handout,async part=>{
 batches.push(part);
 if(batches.length===1)throw Object.assign(Error('truncated'),{code:'OUTPUT_LIMIT'});
 return {words:parseText(part)};
});
assert.equal(batches.length,3);
assert.deepEqual(recoveredWords,printed);
assert.equal(sourcedWord({example:'This policy supports sustainability.'},handout).exampleSource,'generated');
assert.equal(sourcedWord({example:'This policy supports sustainability.'},handout+'\nThis policy supports sustainability.').exampleSource,'material');
assert.equal(normalizeWords([{...printed[1],exampleSource:'generated'}])[0].exampleSource,'generated');

assert.equal(preserveInputExamples([{word:'word',example:'New example.'}],[{word:'word',example:'Original example.'}])[0].example,'Original example.');

// Exercise the photographed cover, repeating page numbers, day labels and the 600th entry.
const sixHundred=Array.from({length:600},(_,i)=>{
 const name=i===0?'transient':'term'+String.fromCharCode(97+Math.floor(i/26),97+i%26);
 const header=i%60===0?`【第 ${i/60+1} 页】\n- ${i/60+1} -\n六级考前冲刺600词\n第${i/60+1}天(${i+1}-${i+60})\n`:'';
 return header+`${i+1}. ${name} [træn] adj.短暂的\n词组：${name} change（变化）`;
}).join('\n');
const localBook=parseText(sixHundred);
assert.equal(localBook.length,600);assert.equal(normalizeWords(localBook).length,600);
assert.equal(localBook[0].word,'transient');assert.equal(localBook[599].meaning,'adj.短暂的');
assert.ok(localBook.every(row=>!row.collocations.includes('【')&&!row.collocations.includes('冲刺')));
const {vocabularyPrompt,readVocabularyResponse}=await import('../public/vocabulary-import.js');
let malformedAttempts=0;
const repaired=await collectVocabulary('transient',async part=>{
 malformedAttempts++;
 const res=malformedAttempts===1?new Response('<html>'):Response.json({choices:[{message:{content:'```json\n[{"word":"transient","meaning":"短暂的"}]\n```'}}]});
 return readVocabularyResponse(res,part);
});
assert.equal(malformedAttempts,2);assert.equal(repaired[0].word,'transient');
console.log('600-entry PDF text, complete save normalization and malformed-response recovery passed');

const {numberedEntries}=await import('../public/vocabulary-import.js');
const entries=numberedEntries(sixHundred,localBook);
assert.equal(entries.length,600);
assert.match(entries[0].entry,/六级考前冲刺600词/);
assert.match(entries[1].entry,/词组：/);
let inFlight=0,peak=0,requests=0;
const doneProgress=[];
const supplements=await collectVocabulary(JSON.stringify(entries),async part=>{
 requests++;peak=Math.max(peak,++inFlight);
 await new Promise(resolve=>setTimeout(resolve,2));
 inFlight--;
 const batch=JSON.parse(part);
 const words=batch.map(({id})=>id===0?{id,example:'The change was transient.'}:{id}).reverse();
 return readVocabularyResponse(Response.json({choices:[{message:{content:JSON.stringify({words})}}]}),part,'supplement');
},(done,total)=>doneProgress.push([done,total]));
assert.equal(requests,25);assert.equal(peak,3);assert.deepEqual(doneProgress.at(-1),[25,25]);
assert.deepEqual(supplements.map(row=>row.id),entries.map(row=>row.id));
assert.equal(supplements[0].exampleSource,'generated');
const originalPart=JSON.stringify([{id:4,entry:'例句：The effect was transient.'},{id:5,entry:'释义：可持续性'}]);
const withPatches=words=>Response.json({choices:[{message:{content:JSON.stringify({words})}}]});
assert.equal((await readVocabularyResponse(withPatches([{id:5},{id:4,example:'The effect was transient.'}]),originalPart,'supplement')).words[0].exampleSource,'material');
await assert.rejects(()=>readVocabularyResponse(withPatches([{id:4},{id:4}]),originalPart,'supplement'),/有效词表/);
const tables=[];
await collectVocabulary('近义词辨析\n中文\t原句\t单词\n'+Array.from({length:52},(_,i)=>'短暂的\tThe effect was transient.\tterm'+i).join('\n'),async part=>{tables.push(part);return {words:[]};});
assert.equal(tables.length,3);
assert.ok(tables.every(part=>part.startsWith('近义词辨析\n中文\t原句\t单词\n')));
console.log('Adaptive import passed: 600 source entries, 25 requests, peak concurrency 3, reordered patches and table headers.');

const studyInput=JSON.stringify([{id:0,entry:'transient adj. 短暂的'}]);
const studyRequest=req({text:studyInput,mode:'study',key:'local-fixture-key'});
const studyReply=await organize(studyRequest,async(url,options)=>{
 const prompt=JSON.parse(options.body).messages[0].content;
 assert.match(prompt,/mnemonic/);assert.match(prompt,/antonyms/);
 return withPatches([{id:0,mnemonic:'联想到瞬间经过的事物',antonyms:'lasting（持久的）'}]);
});
assert.equal(studyReply.status,200);
assert.equal((await studyReply.json()).words[0].antonyms,'lasting（持久的）');
const syncedStudy=mergeLearning({decks:[{id:'study',words:[{id:'w',word:'transient',meaning:'brief',studyEnrichedFor:'current',mnemonic:'联想',contentAt:20}]}],history:[]},{decks:[{id:'study',words:[{id:'w',word:'transient',meaning:'brief',progressAt:50,reviews:2}]}],history:[]}).decks[0].words[0];
assert.equal(syncedStudy.studyEnrichedFor,'current');assert.equal(syncedStudy.reviews,2);

const charge=parseText('charge | n. 费用\ncharge | v. 指控\ncharge | v. 充电\ncharge | v. 指控');
assert.equal(charge.length,1);assert.equal(charge[0].meaning,'n. 费用');assert.equal(charge[0].otherMeanings,'v. 指控；v. 充电');
const tabular=parseText('| 单词 | 释义一 | 释义二 | 例句 |\n| -- | -- | -- | -- |\n| issue | n. 问题 | v. 发布 | They issue a statement. |')[0];
assert.equal(tabular.meaning,'n. 问题');assert.equal(tabular.otherMeanings,'v. 发布');assert.equal(tabular.example,'They issue a statement.');
const multiplePos=parseText('1. charge [tʃɑːdʒ] n. 费用\n词组：free of charge\nv. 指控')[0];
assert.equal(multiplePos.meaning,'n. 费用；v. 指控');assert.equal(multiplePos.collocations,'free of charge');
assert.equal(preserveInputExamples([{word:'charge',meaning:'n. 费用'}],charge)[0].otherMeanings,'v. 指控；v. 充电');
console.log('Multi-sense imports, Markdown columns, original senses and part-of-speech lines passed');

const {definitionGroups}=await import('../public/core.js');
assert.deepEqual(definitionGroups({meaning:'n. 特许',otherMeanings:'n. 特许经销权；选举权；v. 授予特许经营权；名词：特许'}),[{part:'n.',senses:['特许','特许经销权','选举权']},{part:'v.',senses:['授予特许经营权']}]);
assert.deepEqual(definitionGroups({meaning:'adj. 压迫的；令人窒息的'}),[{part:'adj.',senses:['压迫的','令人窒息的']}]);
assert.deepEqual(definitionGroups({meaning:'短暂的',otherMeanings:'转瞬即逝的'}),[{part:'',senses:['短暂的','转瞬即逝的']}]);

assert.equal(parseText('中文\t音标\t英文短语\n考虑到\t\ttake into account')[0].word,'take into account');
assert.equal(parseText('考虑到：take into account')[0].meaning,'考虑到');
assert.deepEqual(definitionGroups({meaning:'adj.\n压迫的',otherMeanings:'；令人窒息的；**形容词：**沉闷的'}),[{part:'adj.',senses:['压迫的','令人窒息的','沉闷的']}]);
assert.match(doubaoPrompt({topic:'other',practiceList:true}),/一个短语就是一张卡/);
assert.equal(studyWords([{id:'1',word:'test',reviews:5},{id:'2',suspended:true}],'quick').length,1);

{
 const {summarizeNotebook}=await import('../public/ai.js');
 const notes=['甲','乙'].map((title,index)=>({id:'note-'+index,title,note:'## 判断规则\n对照原句'}));
 const request=members=>async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify({notes:[{members,title:'核对范围',chapter:'解题技巧',tags:['范围'],markdown:'## 判断规则\n核对原句的范围。'}]})}}]}));
 const opts={notes,topic:'reading',key:'example-key',model:'test'};
 const [group]=await summarizeNotebook(opts,request([0,1]));
 assert.deepEqual(group.members,['note-0','note-1']);
 await assert.rejects(summarizeNotebook(opts,request([0,0])),/未归类/);
 await assert.rejects(summarizeNotebook(opts,request([0])),/未归类/);
}

const {readingSections}=await import('../public/knowledge.js');
const readingExample=readingSections('一句话技巧：先找主语。\n原句：Birds return.\n中文含义：鸟儿回来了。\n结构拆解：\n{{主干|Birds return.}}',true);
assert.deepEqual(readingExample.map(s=>s.title),['原句','中文含义','结构拆解','一句话技巧']);
assert.deepEqual(readingSections('## 方法\n### 第一步\n找主语').map(s=>s.level),[2,3]);
assert(localGrade({word:'Take into account'},'TAKE INTO ACCOUNT').passed);
assert(!localGrade({word:'protect'},'preserve').passed);
const withSuggestions=await gradeTranslation(gradeArgs,async()=>gradeResponse({...approved,expressions:[{english:'safeguard',usage:'强调保护。'},{}]}));
assert.deepEqual(withSuggestions.expressions,[{english:'safeguard',usage:'强调保护。'}]);

const casingIssue={original:'PROTECT',correction:'protect',reason:'不需要全大写。',knowledge:'请用小写。'};
const onlyCase=await gradeTranslation(gradeArgs,async()=>gradeResponse({...rejected,summary:'注意大小写。',errors:[casingIssue]}));
assert.equal(onlyCase.passed,true);
assert.deepEqual(onlyCase.errors,[]);
const mixedCase=await gradeTranslation(gradeArgs,async()=>gradeResponse({...rejected,summary:'注意大小写。主谓不一致。',errors:[casingIssue,...rejected.errors]}));
assert.equal(mixedCase.passed,false);
assert.equal(mixedCase.summary,'主谓不一致。');
assert.deepEqual(mixedCase.errors,rejected.errors);

const occupy={id:'occupy-test',word:'account for',kind:'phrase',meaning:'占据'};
const listed='Occupy:account for';
const oldFeedback={passed:false,ai:true,summary:'两个译法都正确，但格式有误。',corrected:'occupy; account for',errors:[
 {original:listed,correction:'occupy; account for',reason:'分隔符与大小写不统一。',knowledge:'保持大小写一致。'}
]};
const listedArgs={...gradeArgs,word:occupy,input:listed};
const listedResult=await gradeTranslation(listedArgs,async()=>gradeResponse(oldFeedback));
assert.equal(listedResult.passed,true);
assert.equal(listedResult.corrected,listed);
assert.equal(listedResult.summary,'表达正确。');
const substantive={original:'account of',correction:'account for',reason:'介词搭配有误。',knowledge:'account for 表示占比。'};
const wrongList=await gradeTranslation({...listedArgs,input:'Occupy:account of'},async()=>gradeResponse({...oldFeedback,errors:[substantive]}));
assert.equal(wrongList.passed,false);
assert.deepEqual(wrongList.errors,[substantive]);
const oldPractice=newPractice([occupy]);
oldPractice.queue[0].input=listed;
recordPractice(oldPractice,oldPractice.queue[0],oldFeedback);
const restoredList=restorePractice(snapshotPractice(oldPractice),[occupy]);
assert.equal(restoredList.queue.length,1);
assert.deepEqual(restoredList.queue[0].result,listedResult);
assert.equal(practiceSummary(restoredList).mastered,1);

const roleWord={id:'role-test',kind:'phrase',word:'play a significant role in',meaning:'对……具有重要意义'};
const roleAnswer='Have a significant role in';
const roleArgs={...gradeArgs,word:roleWord,input:roleAnswer};
for(const original of [roleAnswer,roleAnswer.toLowerCase(),'have significant role in']){
 const mistaken={passed:false,ai:true,summary:'动词搭配有误。',corrected:roleAnswer,errors:[
  {original,correction:roleAnswer.toLowerCase(),reason:'role 前需要冠词 a。',knowledge:''}
 ]};
 const fresh=await gradeTranslation(roleArgs,async()=>gradeResponse(mistaken));
 assert.equal(fresh.passed,true);
 assert.deepEqual(fresh.errors,[]);
 const old=newPractice([roleWord]);
 old.queue[0].input=roleAnswer;
 recordPractice(old,old.queue[0],mistaken);
 const restored=restorePractice(snapshotPractice(old),[roleWord]);
 assert.equal(restored.queue.length,1);
 assert.deepEqual(restored.queue[0].result,fresh);
}
const noArticle='Have significant role in';
const missingArticle=await gradeTranslation({...roleArgs,input:noArticle},async()=>gradeResponse({
 passed:false,summary:'单数 role 前缺冠词。',corrected:roleAnswer,
 errors:[{original:noArticle,correction:roleAnswer,reason:'缺少 a。',knowledge:''}]
}));
assert.equal(missingArticle.passed,false);
const mixedResponse='豆包整理结果\n```json\n{"words":[{"word":"chronically","meaning":"长期地，持续地","example":"Values ,} stay unchanged."},{"word":"They learn every day.","kind":"sentence","translation":"他们每天学习。"},],"notes":[{"title":"用法","markdown":"第一行\n第二行"}],}\n```';
const mixedBundle=splitImport(mixedResponse),mixedRows=parseText(mixedBundle.wordText);
assert.equal(mixedRows.length,2);
assert.equal(mixedRows[0].example,'Values ,} stay unchanged.');
assert.equal(mixedRows[1].meaning,'他们每天学习。');
assert.equal(mixedBundle.documents[0].markdown,'第一行\n第二行');
assert.equal(normalizeWords([{word:'chronically',meaning:' ',meanings:['长期地','持续地']}])[0].meaning,'长期地');
assert.equal(normalizeWords([{word:'chronically',translation:'她长期缺觉。'}])[0].meaning,'');
assert.throws(()=>parseText('{"words":[{"word":"chronically"'),/JSON 不完整/);

const {noteReadingParts}=await import('../public/knowledge.js');
const paired=noteReadingParts(['中文：天晴了。','英文：It cleared up.','- 保留这一行']);
assert.deepEqual(paired,[{example:[{lang:'en',text:'It cleared up.'},{lang:'zh-CN',text:'天晴了。'}]},{text:'- 保留这一行'}]);
assert.deepEqual(noteReadingParts(['| 分类 | 举例 |','| --- | --- |','| 时间 | by 2035 |','表后说明']),[
 {table:{headers:['分类','举例'],rows:[['时间','by 2035']]}},{text:'表后说明'}
]);

const {alignPaperPractice,splitImport:splitPaper}=await import('../public/study-data.js');
const paperSample=splitPaper(promptExample);
const paperDocs=normalizeKnowledge(paperSample.documents,{topic:'translation',exam:translationExam});
assert.equal(paperDocs[0].title,'2025年12月 · 第2套 · 考虑成本');assert.equal(paperDocs[0].pinned,true);
const aligned=alignPaperPractice(parseText(paperSample.wordText).map(w=>w.kind==='sentence'?{...w,word:'A different answer.'}:w),paperDocs);
assert.equal(aligned.find(w=>w.kind==='sentence').word,'We must take the cost into account.');
assert.equal(aligned[0].example,'We must take the cost into account.');
assert.equal(normalizeWords([{word:'at an altitude of 400 to 450 kilometers',kind:'phrase',meaning:'在该高度'}]).length,1);
const dsPaper=await organizeDirect({mode:'examTranslation',text:'一份翻译材料',key:'test-key-12345',model:'model'},async(url,opts)=>{
 assert.match(JSON.parse(opts.body).messages[0].content,/按英文语序/);return gradeResponse(promptParsed);
});
assert.equal(dsPaper.notes.length,1);assert.equal(dsPaper.words.length,2);

const duplicateBooks={decks:[
 {id:'r',words:[{id:'g1',word:'Generate',meaning:'产生',reviews:3,due:45,progressAt:5}]},
 {id:'t',words:[{id:'g2',word:'generate',meaning:'产生',source:'另一原句'},{id:'g3',word:'GENERATE',meaning:'发电',source:'电力'}]}],history:[]};
const sharedBooks=mergeLearning(duplicateBooks,{decks:[],history:[]}).decks;
const sharedWords=sharedBooks.flatMap(d=>d.words.map(w=>({...w,deckId:d.id})));
assert.equal(studyWords(sharedWords,'new').length,0);
assert.equal(studyWords(sharedWords,'manual').length,1);
assert.equal(studyWords(sharedWords,'manual','t')[0].otherMeanings,'发电');
assert.equal(studyWords(sharedWords,'due',null,null,46).length,1);
assert.deepEqual(practiceWords(sharedBooks[1].words,'words',false).map(w=>w.meaning),['产生','发电']);
const clauseUnits=['which has generated remarkable economic benefits','has generated','remarkable economic benefits'].map(word=>({word,meaning:word,source:'同一句'}));
assert.deepEqual(translationUnits(clauseUnits),clauseUnits.slice(1));
assert.ok(doubaoPrompt({topic:'translation',year:'2025',month:'6',paper:'1'}).includes('整段从句'));
assert.ok(vocabularyPrompt('examTranslation').includes('整段从句'));

assert.equal(studyWords([{word:'set up',meaning:'建立'},{word:'Set  Up',meaning:'设立'}],'quick').length,1);
assert.equal(translationUnits([{word:'which has generated remarkable economic benefits for farmers',source:'同一句'},...clauseUnits.slice(1)]).length,3);

const groupedGloss=[
 {id:'p',word:'environmental pollution',meaning:'环境污染'},
 {id:'c',word:'environmental contamination',meaning:'环境污染'},
 {id:'sc',word:'success',meaning:'n. 成功'},
 {id:'sf',word:'successful',meaning:'adj. 成功的'},
 {id:'other',word:'contaminated water',meaning:'受污染的水'}
];
const groupedCards=studyWords(groupedGloss,'quick');
assert.deepEqual(groupedCards.map(w=>w.id),['p','sc','other']);
assert.deepEqual(groupedCards[0].relatedExpressions,['environmental contamination']);
assert.deepEqual(groupedCards[1].relatedForms,['successful · adj. 成功的']);
assert.equal(practiceWords(groupedGloss,'words',false).length,3);

const buildGloss=definitionGroups({meaning:'建设，建造',otherMeanings:'v. 逐步扩大\\nn. 体格，身材'});
assert.deepEqual(buildGloss.slice(-2),[{part:'v.',senses:['逐步扩大']},{part:'n.',senses:['体格，身材']}]);

const {primaryPart}=await import('../public/core.js');
assert.equal(primaryPart({word:'build',meaning:'建设，建造',otherMeanings:'n. 身材'}),'v.');
assert.equal(primaryPart({word:'build',meaning:'身材',otherMeanings:'v. 建造；n. 体格，身材'}),'n.');
assert.equal(primaryPart({word:'play a role',meaning:'起作用',partOfSpeech:'动词短语'}),'动词短语');
const deferredBook={id:'book',words:[{id:'term',word:'build',meaning:'建造',suspended:true,suspensionAt:11,suspensionReason:'hard'}]};
const paused=mergeLearning({decks:[deferredBook],history:[]},{decks:[{id:'book',words:[{...deferredBook.words[0],suspended:false,suspensionAt:10}]}],history:[]});
assert.equal(paused.decks[0].words[0].suspensionReason,'hard');
assert.deepEqual(studyWords(paused.decks[0].words,'quick'),[]);

const sharedGloss=(word,meaning,extra={})=>({word,meaning,id:word,...extra});
const glossRows=[sharedGloss('write','书写，创作'),sharedGloss('compose','创作；书写'),sharedGloss('record','书写，记录')];
for(const cards of [studyWords(glossRows,'quick'),practiceWords(glossRows,'words',false)]){
 assert.equal(cards.length,2);
 assert.deepEqual(cards[0].relatedExpressions,['compose']);
}
const swapped=studyWords([sharedGloss('write','书写，创作',{suspended:true}),...glossRows.slice(1)],'new');
assert.equal(swapped[0].word,'compose');
assert.equal(studyWords([sharedGloss('diagnose','诊断（动词）'),sharedGloss('diagnosis','诊断（名词）')],'quick')[0].relatedForms.length,1);
assert.equal(studyWords([sharedGloss('kilometer','公里/米'),sharedGloss('meter','公里/米')],'quick').length,2);

const memoryHint='love of one’s country（对祖国的热爱）';
const memoryCard=normalizeWords([{word:'patriotism',meaning:'爱国主义',simpleSynonyms:memoryHint}])[0];
assert.equal(memoryCard.simpleSynonyms,memoryHint);
assert.deepEqual(memoryCard.alternatives,[]);
assert.ok(vocabularyPrompt('study').includes('love of one’s country'));
assert.ok(doubaoPrompt({topic:'translation',practiceList:true}).includes('love of one’s country'));

const savedRound={queue:[['a',1,false,false]],checkpoint:[],newDone:0,reviewDone:0};
const withBookmark=(stamp,round)=>({decks:[{id:'r',words:[],meaningRoundAt:stamp,meaningRound:round}],history:[]});
assert.deepEqual(mergeLearning(withBookmark(2,savedRound),withBookmark(1,null)).decks[0].meaningRound,savedRound);
assert.equal(mergeLearning(withBookmark(2,savedRound),withBookmark(3,null)).decks[0].meaningRound,null);

assert.equal(studyWords(glossRows.map(w=>({...w,starred:true})),'favorites').length,3);
assert.deepEqual(mergeLearning({...device,meaningRound:savedRound,meaningRoundAt:2},cloud).meaningRound,savedRound);
