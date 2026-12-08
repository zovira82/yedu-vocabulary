import {topicOf} from './study-data.js?v=20261208-workspace';
import {mergeWord} from './sync.js?v=20261208-workspace';
export function materialKey(deck){
 if(deck.notebook||!deck.words?.length)return '';
 const e=deck.exam||{};
 if(topicOf(deck)==='other')return '';
 if(e.family==='postgraduate')return ['postgraduate',e.year,e.paper,topicOf(deck),e.part].join('|');
 if(e.year&&['6','12'].includes(String(e.month))&&['1','2','3'].includes(String(e.paper)))return ['cet6',e.year,Number(e.month),e.paper,topicOf(deck)].join('|');
 return '';
}
export function mergeMaterials(data,keepId,removeId,now=Date.now()){
 const keep=data.decks.find(d=>d.id===keepId),other=data.decks.find(d=>d.id===removeId);
 if(!keep||!other||keep===other||keep.deleted||other.deleted||topicOf(keep)!==topicOf(other)||keep.notebook||other.notebook)throw Error('只能合并同一题型的有效词本。');
 const key=w=>[w.word.toLowerCase().trim(),w.meaning.trim(),w.kind||'word'].join('|');
 const index=new Map(keep.words.map(w=>[key(w),w]));const redirects={};
 for(const word of other.words){
  const old=index.get(key(word));
  if(old){
   const merged=mergeWord(old,word);
   if(!old.progressAt&&!word.progressAt&&Number(old.reviews||0)>Number(word.reviews||0)){for(const field of ['reviews','due','interval','streak','ease','lapses','lastReviewed'])if(old[field]!==undefined)merged[field]=old[field];}
   if(!old.favoriteAt&&!word.favoriteAt)merged.starred=!!(old.starred||word.starred);Object.assign(old,merged,{id:old.id});
   redirects[word.id]=old.id;
  }else{const copy={...word};keep.words.push(copy);index.set(key(copy),copy);redirects[word.id]=copy.id;}
 }
 if(other.note&&other.note!==keep.note)keep.note=[keep.note,`## ${other.title}\n${other.note}`].filter(Boolean).join('\n\n');
 keep.mergedSources=[...new Set([...(keep.mergedSources||[]),other.title])];keep.updatedAt=now;keep.noteAt=now;
 other.deleted=true;other.deletionAt=now;other.updatedAt=now;other.mergedInto=keepId;other.wordRedirects=redirects;
 return keep;
}
