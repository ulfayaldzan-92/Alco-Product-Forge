import {useState,useEffect,useRef} from 'react';
import type {Product,BrandIntelligence} from '../types';
import {runEditorialQC} from '../lib/editorialQuality';
import {ProductPdfPreview} from './ProductPdfPreview';
import type {PdfArtifact} from '../lib/documentPdf';
type Result=Awaited<ReturnType<typeof runEditorialQC>>;
export function EditorialQualityPanel({product,brand,onReview,disabled}: {product:Product;brand:BrandIntelligence;onReview?:(key:string|undefined)=>void;disabled?:boolean}){
  const [result,setResult]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState<PdfArtifact|null>(null);
  const [reviewed,setReviewed]=useState(false);
  const generation=useRef(0);
  useEffect(()=>{generation.current++;setBusy(false);setResult(null);setReviewed(false);setPreview(null);onReview?.(undefined); return ()=>{generation.current++;};},[product,brand]);
  async function run(){
    const token=++generation.current;
    setBusy(true);setError('');setResult(null);setReviewed(false);onReview?.(undefined);
    try{const next=await runEditorialQC(product,brand);if(token===generation.current)setResult(next);}catch(err){if(token===generation.current)setError(err instanceof Error?err.message:'Pemeriksaan gagal.');}finally{if(token===generation.current)setBusy(false);}
  }
  function download(){
    if(!result)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(result.report,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='Editorial_QC_'+product.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="p-3 rounded-xl border border-[var(--border)] space-y-2 bg-[var(--surface2)]">
    <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-bold">Editorial Quality Gate</h4><button type="button" disabled={busy||disabled} onClick={()=>void run()} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-50">{busy?'Memeriksa A4 & HP…':'Periksa A4 & HP'}</button></div>
    <p className="text-xs text-[var(--text3)]">QC teknis menggunakan PDF aktual tanpa watermark tambahan. Akurasi isi, keseimbangan layout, dan keterbacaan perlu ditinjau manusia.</p>
    {error&&<p className="text-xs text-red-500">{error}</p>}
    {result&&<><p className="text-xs font-semibold">{result.report.status==='FAIL'?'FAIL — perbaiki sebelum konfirmasi':'REVIEW — tinjau kedua PDF'}</p>
      {result.report.formats.map(f=><div key={f.format} className="rounded-lg border border-[var(--border)] p-2 text-xs space-y-1">
        <div className="flex items-center justify-between"><strong>{f.format==='a4'?'A4':'HP'} · {f.status} · {f.pages} halaman</strong>{result.artifacts[f.format]&&<button type="button" className="underline" onClick={()=>setPreview(result.artifacts[f.format]!)}>Buka PDF</button>}</div>
        {f.findings.map((x,i)=><p key={i} className={x.severity==='FAIL'?'text-red-500':'text-amber-600'}>{x.severity}: {x.detail}{x.page?' (halaman '+x.page+')':''}</p>)}
      </div>)}
      {onReview&&result.report.status!=='FAIL'&&<label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={reviewed} disabled={disabled} onChange={e=>{setReviewed(e.target.checked);onReview(e.target.checked?result.report.key:undefined);}}/>Saya sudah meninjau kedua PDF dan menyetujui hasil visual serta temuan REVIEW.</label>}
      <button type="button" onClick={download} className="text-xs underline">Unduh laporan QC (JSON)</button>
    </>}
    {preview&&<ProductPdfPreview artifact={preview} onClose={()=>setPreview(null)}/>}
  </section>;
}
