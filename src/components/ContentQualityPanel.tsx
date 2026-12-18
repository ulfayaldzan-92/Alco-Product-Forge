import {useState,useEffect,useRef} from 'react';
import type {Product,BrandIntelligence} from '../types';
import {runContentQC,approveContentReport,type ContentQCReport,type ContentApproval,type ContentScope} from '../lib/contentQuality';
export function ContentQualityPanel({product,brand,scope,onReview,disabled}: {product:Product;brand:BrandIntelligence;scope?:ContentScope;onReview?:(approval:ContentApproval|undefined)=>void;disabled?:boolean}){
 const [report,setReport]=useState<ContentQCReport|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [accuracy,setAccuracy]=useState(false),[alignment,setAlignment]=useState(false),[usefulness,setUsefulness]=useState(false),[note,setNote]=useState('');
 const generation=useRef(0);
 useEffect(()=>{generation.current++;setBusy(false);setReport(null);setAccuracy(false);setAlignment(false);setUsefulness(false);setNote('');setError('');onReview?.(undefined);return()=>{generation.current++;};},[product,brand,scope?.title,scope?.description]);
 function clearApproval(){onReview?.(undefined);}
 async function run(){const token=++generation.current;setBusy(true);setError('');setReport(null);setAccuracy(false);setAlignment(false);setUsefulness(false);setNote('');clearApproval();try{const next=await runContentQC(product,brand,scope);if(token===generation.current)setReport(next);}catch(e){if(token===generation.current)setError(String(e));}finally{if(token===generation.current)setBusy(false);}}
 function confirm(){if(!report)return;try{const approved=approveContentReport(report,{key:report.key,accuracy,alignment,usefulness,evidenceNote:note});setReport(approved);onReview?.(approved.approval);setError('');}catch(e){setError(e instanceof Error?e.message:String(e));}}
 function change(){clearApproval();if(report?.status==='PASS')setReport({...report,status:'REVIEW',approval:undefined});}
 function download(){if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='Content_QC_'+product.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 return <section className="p-3 rounded-xl border border-[var(--border)] space-y-3 bg-[var(--surface2)]">
 <div className="flex justify-between items-center gap-2"><h4 className="text-xs font-bold">Content Quality</h4><button type="button" disabled={busy||disabled} onClick={()=>void run()} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-50">{busy?'Memeriksa materi…':'Periksa Materi'}</button></div>
 <p className="text-xs text-[var(--text3)]">Analisis struktur dan sinyal klaim tanpa mengubah materi. Sumber tidak diverifikasi otomatis.</p>
 {error&&<p className="text-xs text-red-500">{error}</p>}
 {report&&<><strong className="text-xs">{report.status} · {report.words} kata · {report.chapters.length} bab · {report.claimSignals} kandidat klaim</strong>
 <details className="text-xs"><summary>Rincian bab dan temuan ({report.findings.length})</summary><div className="space-y-2 mt-2">{report.chapters.map((c,i)=><p key={i}>{c.title}: {c.words} kata</p>)}{report.findings.map((f,i)=><div key={i} className="border-t border-[var(--border)] pt-2"><p className={f.severity==='FAIL'?'text-red-500':'text-amber-600'}>{f.severity}: {f.detail} {f.chapter&&'— '+f.chapter}</p>{f.excerpt&&<p className="text-[var(--text3)] break-words">{f.excerpt}</p>}</div>)}</div></details>
 <p className="text-xs">Sinyal rujukan: {report.referenceSignals} (bukan bukti validitas).</p>
 {scope?.title&&<p className="text-xs">Item: {scope.title} — {scope.description}</p>}
 {brand.offer_blueprint?.product_promise&&<p className="text-xs">Janji penawaran: {brand.offer_blueprint.product_promise}</p>}
 {report.status!=='FAIL'&&<div className="space-y-2 text-xs">
 <label className="flex gap-2"><input type="checkbox" checked={accuracy} onChange={e=>{setAccuracy(e.target.checked);change();}} disabled={disabled}/>Klaim dan sumber telah diperiksa, tidak ada klaim penting tanpa dukungan.</label>
 <label className="flex gap-2"><input type="checkbox" checked={alignment} onChange={e=>{setAlignment(e.target.checked);change();}} disabled={disabled}/>Materi sesuai janji, cakupan, dan audiens item.</label>
 <label className="flex gap-2"><input type="checkbox" checked={usefulness} onChange={e=>{setUsefulness(e.target.checked);change();}} disabled={disabled}/>Kedalaman, contoh, latihan, worksheet dan bonus yang dijanjikan telah ditinjau.</label>
 <label className="block">Catatan sumber dan hasil verifikasi {report.claimSignals>0?'(wajib)':'(opsional)'}<textarea maxLength={3000} value={note} onChange={e=>{setNote(e.target.value);change();}} className="block w-full rounded-lg border border-[var(--border)] p-2 bg-[var(--surface)]" placeholder="Judul sumber, tautan/DOI, klaim yang diperiksa, hasil verifikasi"/></label>
 <button type="button" disabled={disabled||!accuracy||!alignment||!usefulness} onClick={confirm} className="rounded-lg border px-3 py-2 text-xs disabled:opacity-50">Setujui materi</button></div>}
 <button type="button" onClick={download} className="underline text-xs">Unduh laporan Content QC (JSON)</button></>}
 </section>;
}
