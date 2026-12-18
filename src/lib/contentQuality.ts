import type {Product,BrandIntelligence} from '../types';
import {parseDocument,inlinesToPlainText,type DocumentBlock} from './documentIr';
import {fingerprint} from './productionWire';

export const CONTENT_QC_VERSION=1;
export type ContentScope={title?:string;description?:string};
export type ContentFinding={severity:'FAIL'|'REVIEW';code:string;detail:string;chapter?:string;excerpt?:string};
export type ContentApproval={key:string;accuracy:boolean;alignment:boolean;usefulness:boolean;evidenceNote:string};
export type ContentQCReport={version:number;key:string;productId:string;checkedAt:number;status:'FAIL'|'REVIEW'|'PASS';words:number;chapters:{title:string;words:number}[];findings:ContentFinding[];referenceSignals:number;claimSignals:number;scope:ContentScope;approval?:ContentApproval};
const normalize=(s:string)=>s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const count=(s:string)=>normalize(s).split(/\s+/).filter(Boolean).length;
const navigation=/^(daftar isi|table of contents|contents)\s*[:.]?$/i;
const referenceHeading=/^(daftar pustaka|referensi|bibliografi|sumber(?: rujukan)?|references|bibliography)(?:\s*[:.]|$)/i;
const auxiliary=/^(pengantar|kata pengantar|pendahuluan|penutup|kesimpulan|rangkuman|tentang penulis|hak cipta|disclaimer|bonus|lampiran)(?:\s*[:.]|$)/i;
const placeholders=/\[(?:todo|tbd|placeholder|isi (?:di sini|materi|konten)|insert (?:text|content)|tambahkan (?:materi|konten))[^\]]*\]|\bLorem ipsum dolor sit amet\b/gi;
const claimCue=/\b(?:\d+(?:[.,]\d+)?\s*(?:%|persen\b|percent\b)|penelitian (?:menunjukkan|membuktikan)|studi (?:menunjukkan|membuktikan)|research (?:shows|proves)|terbukti (?:efektif|menyembuhkan|mengobati)|menyembuhkan|diagnosis|dosis|menurunkan risiko|mencegah penyakit|clinically proven\b)/i;
const referenceCue=/https?:\/\/[^\s)]+|\bdoi\s*:\s*\S+|\b10\.\d{4,9}\/\S+|\([\p{L}][^()]{1,70},\s*(?:19|20)\d{2}[a-z]?\)/giu;
function signalCount(text:string){return (text.match(referenceCue)||[]).length;}
function blockText(block:DocumentBlock):string{
  switch(block.type){
    case 'paragraph':return inlinesToPlainText(block.inlines);
    case 'table':return [...block.headers,...block.rows.flat()].map(inlinesToPlainText).join(' ');
    case 'list':return block.items.flatMap(i=>i.children.map(blockText)).join('\n');
    case 'blockquote':return block.children.map(blockText).join('\n');
    case 'answer_space':return block.label||'';
    case 'code':return block.value;
    default:return '';
  }
}
export function contentQCKey(product:Product,brand:BrandIntelligence,scope:ContentScope={}){
  return fingerprint({version:CONTENT_QC_VERSION,id:product.id,title:product.title,content:product.content,brand:brand.brand_name||'',audience:brand.target_audience||'',niche:brand.niche||'',offer:brand.offer||'',blueprint:brand.offer_blueprint??null,scope:{title:scope.title||'',description:scope.description||''}});
}
export async function runContentQC(product:Product,brand:BrandIntelligence,scope:ContentScope={}):Promise<ContentQCReport>{
  if(product.type!=='ebook')throw Error('Content QC hanya untuk ebook.');
  const model=parseDocument(product.content,{productType:'ebook',fallbackTitle:product.title});
  const findings:ContentFinding[]=[];
  const chapters:{title:string;words:number}[]=[];
  let chapter:{title:string;words:number}|undefined;
  let skip=false, references=false, words=0, referenceSignals=signalCount(product.content), claimSignals=0, practical=0;
  const paragraphs=new Map<string,string>();
  const hasH2=model.blocks.some(b=>b.type==='heading'&&b.depth===2&&!navigation.test(b.plainText)&&!referenceHeading.test(b.plainText)&&!auxiliary.test(b.plainText));
  const depth=hasH2?2:3;
  for(const block of model.blocks){
    if(block.type==='heading'){
      if(block.depth<=depth){
        chapter=undefined;skip=navigation.test(block.plainText);references=referenceHeading.test(block.plainText);
        if(block.depth===depth&&!skip&&!references&&!auxiliary.test(block.plainText)&&normalize(block.plainText)!==normalize(product.title)){
          chapter={title:block.plainText,words:0};chapters.push(chapter);
        }
      }
      if(!skip&&!references&&/\b(latihan|worksheet|lembar kerja|studi kasus|contoh|langkah|action plan|exercise|practice|checklist)\b/i.test(block.plainText))practical++;
      continue;
    }
    const text=blockText(block).trim();
    if(!text||skip)continue;
    if(references){if(count(text)>=3)referenceSignals++;continue;}
    const w=count(text);words+=w;if(chapter)chapter.words+=w;
    if(block.type==='answer_space'||block.type==='table'||block.type==='list')practical++;
    if(block.type!=='code'){
      if(text.match(placeholders))findings.push({severity:'FAIL',code:'PLACEHOLDER',detail:'Ada penanda konten yang belum diisi.',chapter:chapter?.title,excerpt:text.slice(0,180)});
      if(block.type==='paragraph'&&w>=25){
        const key=normalize(text);const previous=paragraphs.get(key);
        if(previous!==undefined)findings.push({severity:'REVIEW',code:'REPEATED_PARAGRAPH',detail:'Paragraf identik dengan bagian '+previous+'.',chapter:chapter?.title,excerpt:text.slice(0,180)});
        else paragraphs.set(key,chapter?.title||'pembuka');
      }
      for(const sentence of text.split(/(?<=[.!?])\s+|\n/)){
        if(!claimCue.test(sentence))continue;
        claimSignals++;
        findings.push({severity:'REVIEW',code:'EVIDENCE_CHECK',detail:'Kandidat klaim faktual/berisiko; verifikasi sumber, konteks dan akurasi.',chapter:chapter?.title,excerpt:sentence.slice(0,240)});
      }
    }
  }
  if(words<40)findings.push({severity:'FAIL',code:'INSUFFICIENT_CONTENT',detail:'Materi terbaca kurang dari 40 kata.'});
  if(chapters.length<2)findings.push({severity:'REVIEW',code:'CHAPTER_STRUCTURE',detail:'Kurang dari dua bab teridentifikasi; periksa hierarki dan kelengkapan.'});
  for(const c of chapters){
    if(c.words===0)findings.push({severity:'FAIL',code:'EMPTY_CHAPTER',chapter:c.title,detail:'Bab tidak memiliki materi terbaca.'});
    else if(c.words<60)findings.push({severity:'REVIEW',code:'THIN_CHAPTER',chapter:c.title,detail:'Bab sangat singkat; periksa kedalaman materi.'});
  }
  if(claimSignals>0&&referenceSignals===0)findings.push({severity:'REVIEW',code:'NO_REFERENCE_SIGNAL',detail:'Tidak ditemukan sinyal rujukan. Klaim yang membutuhkan sumber harus diberi bukti sebelum persetujuan.'});
  if(!practical)findings.push({severity:'REVIEW',code:'PRACTICAL_VALUE',detail:'Tidak terdeteksi latihan, contoh, langkah praktis, atau tabel; periksa manfaat penerapan.'});
  findings.push({severity:'REVIEW',code:'OFFER_ALIGNMENT',detail:'Bandingkan cakupan, manfaat, bonus yang menjadi tanggung jawab item, serta janji penawaran dengan materi aktual.'});
  return {version:CONTENT_QC_VERSION,key:await contentQCKey(product,brand,scope),productId:product.id,checkedAt:Date.now(),status:findings.some(x=>x.severity==='FAIL')?'FAIL':'REVIEW',words,chapters,findings,referenceSignals,claimSignals,scope:{title:scope.title,description:scope.description}};
}
export function approveContentReport(report:ContentQCReport,approval?:ContentApproval):ContentQCReport{
  if(report.status==='FAIL'||report.findings.some(f=>f.severity==='FAIL'))throw Error('Content QC gagal: '+report.findings.filter(f=>f.severity==='FAIL').map(f=>f.detail+(f.chapter?' ('+f.chapter+')':'')).join('; '));
  if(!approval||approval.key!==report.key||approval.accuracy!==true||approval.alignment!==true||approval.usefulness!==true)throw Error('Jalankan Content QC dan selesaikan seluruh verifikasi materi terlebih dahulu.');
  const note=approval.evidenceNote?.trim()||'';
  if(report.claimSignals>0&&(note.length<20||note.length>3000))throw Error('Catat sumber dan hasil verifikasi klaim (20–3000 karakter).');
  return {...report,status:'PASS',approval:{...approval,evidenceNote:note.slice(0,3000)}};
}
export async function isContentReportCurrent(report:ContentQCReport|undefined,product:Product,brand:BrandIntelligence,scope:ContentScope={}){
  if(!report||report.version!==CONTENT_QC_VERSION||report.productId!==product.id||report.status!=='PASS'||!Array.isArray(report.findings)||report.findings.some(f=>!f||f.severity==='FAIL')||report.key!==await contentQCKey(product,brand,scope))return false;
  try{return approveContentReport(report,report.approval).status==='PASS';}catch{return false;}
}

