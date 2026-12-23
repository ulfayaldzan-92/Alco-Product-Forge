import type { Product, BrandIntelligence } from '../types';
import { generateProductPdf, type PdfBuildResult, type PdfArtifact } from './documentPdf';
import { MOBILE_PAGE_MM, type PdfEditorialFormat } from './documentLayout';
import { editorialKitKey } from './editorialBrandKit';
import { fingerprint } from './productionWire';

export const EDITORIAL_QC_VERSION = 10;
export type EditorialFinding = { severity: 'FAIL'|'REVIEW'; code:string; detail:string; page?:number };
export interface EditorialFormatReport { format: PdfEditorialFormat; status:'PASS'|'REVIEW'|'FAIL'; pages:number; bytes:number; findings:EditorialFinding[] }
export interface EditorialQCReport { version:number; key:string; productId:string; checkedAt:number; formats:EditorialFormatReport[]; status:'FAIL'|'REVIEW'|'PASS'; visualReviewed:boolean }
export const editorialQCKey = (product:Product, brand:BrandIntelligence) => fingerprint({
  version:EDITORIAL_QC_VERSION, id:product.id, type:product.type,title:product.title,content:product.content,
  cover:product.coverImage,illustrations:product.illustrations??[],editorialIllustrations:product.editorialIllustrations??[],
  brand:brand.brand_name,niche:brand.niche,kit:editorialKitKey(brand.brand_name,brand.editorialKit),watermark:'',
});
export function inspectPdfResult(format:PdfEditorialFormat,result:PdfBuildResult):EditorialFormatReport {
  const findings:EditorialFinding[]=[];
  const fail=(code:string,detail:string,page?:number)=>findings.push({severity:'FAIL',code,detail,page});
  const bytes=result.bytes;
  const decoder=new TextDecoder('latin1');
  const start=decoder.decode(bytes.slice(0,8));
  const tail=decoder.decode(bytes.slice(-1024));
  const xref=/startxref\s+(\d+)\s+%%EOF\s*$/.exec(tail);
  if (!start.startsWith('%PDF-') || !xref || decoder.decode(bytes.slice(Number(xref?.[1]),Number(xref?.[1])+4))!=='xref') fail('PDF_CONTAINER','Header, EOF atau referensi silang PDF tidak valid.');
  if (!Number.isInteger(result.pageCount)||result.pageCount<2||result.pdf.getNumberOfPages()!==result.pageCount) fail('PAGE_COUNT','Jumlah halaman PDF tidak valid.');
  const telemetry=result.editorialDiagnostics;
  if (!telemetry || telemetry.pages.length!==result.pageCount) fail('MISSING_DIAGNOSTICS','Bukti halaman tidak lengkap.');
  else {
    const [width,height]=format==='mobile'?MOBILE_PAGE_MM:[210,297];
    for(const page of telemetry.pages){
      if (Math.abs(page.width-width)>.5||Math.abs(page.height-height)>.5) fail('PAGE_SIZE','Ukuran halaman tidak sesuai format portrait.',page.page);
      if (!page.hasBody) fail('EMPTY_PAGE','Halaman tidak memiliki materi selain running header/footer.',page.page);
    }
    if (!telemetry.bodyFontReady || !telemetry.headingFontReady) findings.push({severity:'REVIEW',code:'FONT_FALLBACK',detail:'Font editorial tidak lengkap; periksa hasil fallback.'});
    if (telemetry.brokenDiagramFallbacks) fail('DIAGRAM_REFLOW',telemetry.brokenDiagramFallbacks+' diagram tidak dapat dipertahankan dalam satu layout yang utuh.');
    if ((telemetry.diagramFallbacks??0)>(telemetry.brokenDiagramFallbacks??0)) findings.push({severity:'REVIEW',code:'DIAGRAM_FALLBACK',detail:'Diagram asli belum dikenali; periksa hubungan visual sebelum menyetujui.'});
    if (telemetry.semanticReviewCount) findings.push({severity:'REVIEW',code:'VISUAL_SEMANTIC_REVIEW',detail:telemetry.semanticReviewCount+' perbandingan SALAH/BENAR memerlukan validasi kategori terhadap narasi sumber.'});
    if (telemetry.imageFallbacks) findings.push({severity:'REVIEW',code:'IMAGE_FALLBACK',detail:telemetry.imageFallbacks+' gambar tidak dapat dirender dan memakai fallback.'});
  }
  return {format,status:findings.some(f=>f.severity==='FAIL')?'FAIL':findings.length?'REVIEW':'PASS',pages:result.pageCount,bytes:bytes.length,findings};
}
export async function runEditorialQC(product:Product,brand:BrandIntelligence){
  if(product.type!=='ebook') throw Error('Editorial QC hanya untuk ebook.');
  const key=await editorialQCKey(product,brand);
  const formats:EditorialFormatReport[]=[];
  const artifacts:Partial<Record<PdfEditorialFormat,PdfArtifact>>={};
  for(const format of ['a4','mobile'] as const){
    try{
      const result=await generateProductPdf({product,brandName:brand.brand_name,brandKit:brand.editorialKit,niche:brand.niche,watermark:'',format});
      formats.push(inspectPdfResult(format,result));
      artifacts[format]={bytes:result.bytes,filename:result.filename,pageCount:result.pageCount,mimeType:'application/pdf'};
    }catch(error){
      formats.push({format,status:'FAIL',pages:0,bytes:0,findings:[{severity:'FAIL',code:'RENDER_FAILED',detail:error instanceof Error?error.message:'Renderer gagal.'}]});
    }
  }
  const report:EditorialQCReport={version:EDITORIAL_QC_VERSION,key,productId:product.id,checkedAt:Date.now(),formats,status:formats.some(f=>f.status==='FAIL')?'FAIL':'REVIEW',visualReviewed:false};
  return {report,artifacts};
}
export function approveEditorialReport(report:EditorialQCReport,reviewKey:string|undefined):EditorialQCReport {
  if (report.status==='FAIL'||report.formats.some(f=>f.status==='FAIL')) throw Error('PDF gagal QC: '+report.formats.flatMap(f=>f.findings.filter(x=>x.severity==='FAIL').map(x=>(f.format==='a4'?'A4':'HP')+': '+x.detail+(x.page?' (halaman '+x.page+')':''))).join('; '));
  if (reviewKey!==report.key) throw Error('Jalankan Editorial QC dan konfirmasi pemeriksaan visual kedua PDF terlebih dahulu.');
  return {...report,status:'PASS',visualReviewed:true};
}
export async function isEditorialReportCurrent(report:EditorialQCReport|undefined,product:Product,brand:BrandIntelligence){
  return !!report && report.version===EDITORIAL_QC_VERSION && report.productId===product.id && report.status==='PASS' && report.visualReviewed===true &&
    Array.isArray(report.formats) && report.formats.length===2 && ['a4','mobile'].every(fmt=>report.formats.some(f=>f && f.format===fmt && (f.status==='PASS'||f.status==='REVIEW') && f.pages>=2 && f.bytes>0 && Array.isArray(f.findings) && !f.findings.some(x=>!x||x.severity==='FAIL'))) &&
    report.key===await editorialQCKey(product,brand);
}
