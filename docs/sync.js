import {vocabularyKey} from './study-data.js?v=20261211-memory';
const STORAGE_KEY = 'yedu-github-sync-v1';
const FILE_NAME = 'yedu-learning.json';
const API = 'https://api.github.com';

export function syncSettings(storage) {
  const settings = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
  return settings?.repository && settings?.token ? settings : null;
}

export function storeSyncSettings(storage, settings) {
  if (settings) storage.setItem(STORAGE_KEY, JSON.stringify(settings));
  else storage.removeItem(STORAGE_KEY);
}

function mergeById(first, second, combine) {
  const entries = new Map(first.map(item => [item.id, item]));
  for (const item of second) {
    entries.set(item.id, entries.has(item.id) ? combine(entries.get(item.id), item) : item);
  }
  return [...entries.values()];
}

function newest(a, b, field = 'updatedAt') {
  return (a[field] || 0) > (b[field] || 0) ? a : b;
}

const CONTENT_FIELDS = ['word','meaning','partOfSpeech','otherMeanings','kind','source','sourceIndex','phonetic','example','translation','roots','mnemonic','forms','collocations','simpleSynonyms','synonyms','antonyms','distinctions','notes','alternatives','ai','exampleStatus','exampleSource','exampleBeforeCorrection','studyEnrichedFor'];

export function mergeWord(remote, local) {
  const content = newest(remote, local, 'contentAt');
  const progress = newest(remote, local, 'progressAt');
  const favorite = newest(remote, local, 'favoriteAt');
  const suspension = newest(remote, local, 'suspensionAt');
  const deletion = newest(remote, local, 'deletionAt');
  const merged = {...progress, starred:!!favorite.starred, favoriteAt:favorite.favoriteAt,
    suspended:!!suspension.suspended,suspensionReason:suspension.suspended?suspension.suspensionReason:'', suspensionAt:suspension.suspensionAt, contentAt:content.contentAt,
    deleted:!!deletion.deleted,deletionAt:deletion.deletionAt};
  for (const key of CONTENT_FIELDS) merged[key] = content[key];
  const previous=content===remote?local:remote;
  if(content.simpleSynonyms===undefined&&previous.word===content.word&&previous.meaning===content.meaning)
    merged.simpleSynonyms=previous.simpleSynonyms;
  return merged;
}

// Decks retain their source examples and IDs. A recognized expression shares its schedule.
export function shareVocabularyProgress(decks){
  const groups=new Map();
  for(const deck of decks){
    if(deck.deleted||deck.notebook)continue;
    for(const word of deck.words){
      if(word.deleted||word.kind==='sentence')continue;
      const key=vocabularyKey(word);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(word);
    }
  }
  for(const copies of groups.values()){
    if(copies.length<2)continue;
    const latest=(field,legacy)=>copies.reduce((a,b)=>(a[field]||0)===(b[field]||0)?(Number(a[legacy]||0)>=Number(b[legacy]||0)?a:b):newest(a,b,field));
    const progress=latest('progressAt','reviews'),suspension=latest('suspensionAt','suspended'),favorite=latest('favoriteAt','starred');
    for(const copy of copies){
      for(const key of ['progressAt','reviews','due','interval','lastGrade','encounters','sessionSuccess','hadFailure','pending']){
        if(progress[key]!==undefined)copy[key]=progress[key];
        else delete copy[key];
      }
      Object.assign(copy,{suspended:!!suspension.suspended,suspensionReason:suspension.suspended?suspension.suspensionReason:'',suspensionAt:suspension.suspensionAt,starred:!!favorite.starred,favoriteAt:favorite.favoriteAt});
    }
  }
}

export function mergeLearning(remote, local) {
  if (!remote || !Array.isArray(remote.decks) || !Array.isArray(remote.history) ||
      remote.decks.some(deck => !deck || typeof deck.id !== 'string' || !Array.isArray(deck.words) ||
        deck.words.some(word => !word || typeof word.id !== 'string' || typeof word.word !== 'string' || typeof word.meaning !== 'string'))) {
    throw Error('学习数据格式不正确。');
  }
  const decks = mergeById(remote.decks, local.decks, (a,b) => ({
    ...newest(a,b),
    meaningRound:newest(a,b,'meaningRoundAt').meaningRound,meaningRoundAt:newest(a,b,'meaningRoundAt').meaningRoundAt,
    deleted:!!newest(a,b,'deletionAt').deleted,deletionAt:newest(a,b,'deletionAt').deletionAt,
    words:mergeById(a.words,b.words,mergeWord),
    note:newest(a,b,'noteAt').note || '',
    noteAt:newest(a,b,'noteAt').noteAt,
  }));
  // Carry late offline progress from merged books into their surviving word IDs.
  for(const source of decks.filter(d=>d.deleted&&d.mergedInto)){
    const target=decks.find(d=>d.id===source.mergedInto&&!d.deleted);if(!target)continue;
    for(const word of source.words){const id=source.wordRedirects?.[word.id],index=target.words.findIndex(w=>w.id===id);if(index>=0)target.words[index]={...mergeWord(word,target.words[index]),id};}
  }
  const history = new Map();
  for (const event of [...remote.history, ...local.history]) {
    if (!event || typeof event.wordId !== 'string') continue;
    const key = event.id || JSON.stringify([event.date,event.wordId,event.grade,event.hinted,event.completed]);
    history.set(key,event);
  }
  shareVocabularyProgress(decks);
  const favorites=newest(remote,local,'meaningRoundAt');
  return {decks,history:[...history.values()],...(favorites.meaningRoundAt?{meaningRound:favorites.meaningRound,meaningRoundAt:favorites.meaningRoundAt}:{})};
}

export function saveLearningData(storage,key,next) {
  mergeLearning(next,{decks:[],history:[]});
  const previous=storage.getItem(key);
  if(previous){
    let invalid=false;
    try{mergeLearning(JSON.parse(previous),{decks:[],history:[]});}catch{invalid=true;}
    if(invalid){
      const recovery=storage.getItem(key+'-recovery');
      if(recovery&&recovery!==previous)storage.setItem(key+'-recovery-'+Date.now(),recovery);
      // If preserving the original fails, leave the primary data untouched.
      storage.setItem(key+'-recovery',previous);
    }
  }
  storage.setItem(key,JSON.stringify(next));
}

function encode(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(binary);
}

const remoteFiles=new WeakMap();
export async function syncLearning(settings, getLocal, request = fetch) {
  const {repository, token} = settings;
  if (!/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(repository) || !token) throw Error('请填写私人仓库和 GitHub 令牌。');
  const headers = {Authorization:`Bearer ${token}`, Accept:'application/vnd.github.object+json'};
  const call = (path, options = {}) => request(`${API}${path}`,{headers,...options,cache:'no-store',signal:AbortSignal.timeout(20000)});
  const repo = await call(`/repos/${repository}`);
  if (!repo.ok) throw Error('无法访问同步仓库，请检查仓库名称和令牌权限。');
  const info = await repo.json();
  if (info.visibility !== 'private') throw Error('同步仓库必须是私有仓库。');
  const path = `/repos/${repository}/contents/${FILE_NAME}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await call(path);
    let remote = {decks:[],history:[]}, sha;
    if (response.ok) {
      const file = await response.json();
      if (file.type !== 'file') throw Error('同步文件无法读取。');
      const cached=remoteFiles.get(settings);
      if(file.sha&&cached?.sha===file.sha){
        remote=cached.data;
      }else if (file.encoding === 'base64') {
        remote = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content.replace(/\s/g,'')), c => c.charCodeAt(0))));
      } else {
        const raw = await call(path,{headers:{...headers,Accept:'application/vnd.github.raw+json'}});
        if (!raw.ok) throw Error('读取同步文件失败。');
        remote = await raw.json();
      }
      sha = file.sha;
    } else if (response.status !== 404 && response.status !== 409) {
      throw Error('读取同步文件失败。');
    }
    const merged = mergeLearning(remote, getLocal());
    if(sha)remoteFiles.set(settings,{sha,data:remote});
    const payload = JSON.stringify(merged);
    if ((sha && payload === JSON.stringify(remote)) || (!sha && !merged.decks.length)) return merged;
    const content = encode(payload);
    const saved = await call(path,{method:'PUT',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({message:'Sync learning data',content,sha})});
    if (saved.ok) return merged;
    if (saved.status !== 409 && saved.status !== 422) throw Error('写入同步文件失败，请检查 Contents 读写权限。');
  }
  throw Error('同步时另一台设备正在写入，稍后会重试。');
}
