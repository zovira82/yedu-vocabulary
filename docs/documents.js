export function splitDocument(text, limit=16000) {
 if(!text.trim())throw Error('文档没有可读取的文字。图片型 PDF 请先识别文字，再导入。');
 if(text.length>160000)throw Error('文档超过 16 万字符，请按章节拆分后导入。');
 const chunks=[];let rest=text;
 while(rest.length>limit){let end=rest.lastIndexOf('\n',limit);if(end<limit/2)end=limit;chunks.push(rest.slice(0,end));rest=rest.slice(end);}
 if(rest.trim())chunks.push(rest);return chunks;
}
let mammothReady;
async function loadMammoth(){
 if(!mammothReady)mammothReady=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('./vendor/mammoth.browser.min.js',import.meta.url);script.onload=()=>resolve(globalThis.mammoth);script.onerror=()=>{mammothReady=null;script.remove();reject(Error('Word 读取组件加载失败，请刷新后重试。'));};document.head.append(script);});
 return mammothReady;
}
export async function readStudyDocument(file,onProgress=()=>{}){
 if(!file||file.size>20*1024*1024)throw Error('请选择不超过 20 MB 的文档。');
 const extension=file.name.split('.').pop().toLowerCase();let text;
 if(['txt','md'].includes(extension))text=await file.text();
 else if(extension==='docx'){
  const mammoth=await loadMammoth();
  const result=await mammoth.convertToHtml({arrayBuffer:await file.arrayBuffer()},{convertImage:mammoth.images.imgElement(async()=>({alt:''}))});
  const template=document.createElement('template');template.innerHTML=result.value;
  for(const br of template.content.querySelectorAll('br'))br.replaceWith('\n');
  for(const part of template.content.querySelectorAll('td p, th p, li p'))part.append(' ');
  for(const list of [...template.content.querySelectorAll('ol,ul')].reverse()){
   const lines=Array.from(list.children,(item,i)=>(list.tagName==='OL'?(Number(list.getAttribute('start')||1)+i)+'. ':'• ')+item.textContent.trim());
   list.replaceWith('\n'+lines.join('\n')+'\n');
  }
  for(const table of template.content.querySelectorAll('table')){
   const lines=Array.from(table.rows,row=>Array.from(row.cells,cell=>cell.textContent.trim().replace(/\s+/g,' ')).join('\t'));
   table.replaceWith('\n\n'+lines.join('\n')+'\n\n');
  }
  text=Array.from(template.content.childNodes,node=>node.textContent.trim()).filter(Boolean).join('\n\n');
 }else if(extension==='pdf'){
  const pdfjs=await import('./vendor/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
  let pdf,task;
  try{
   task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,cMapUrl:new URL('./vendor/cmaps/',import.meta.url).href,cMapPacked:true,standardFontDataUrl:new URL('./vendor/standard_fonts/',import.meta.url).href});pdf=await task.promise;
   if(pdf.numPages>100)throw Error('PDF 超过 100 页，请按章节拆分。');
   const pages=[],empty=[];
   for(let i=1;i<=pdf.numPages;i++){
    onProgress(`正在读取第 ${i} / ${pdf.numPages} 页…`);
    const page=await pdf.getPage(i),content=await page.getTextContent();
    const value=content.items.map(item=>item.str+(item.hasEOL?'\n':' ')).join('').trim();
    if(!value)empty.push(i);pages.push(`【第 ${i} 页】\n${value}`);page.cleanup();
   }
   if(empty.length)throw Error(`第 ${empty.slice(0,12).join('、')} 页没有可读取文字。请先识别这些页的文字或移除空白页再导入。`);
   text=pages.join('\n\n');
  }finally{await task?.destroy();}
 }else throw Error('支持 Word（.docx）、PDF、TXT 和 Markdown；旧版 .doc 请另存为 .docx。');
 splitDocument(text);return text.trim();
}
