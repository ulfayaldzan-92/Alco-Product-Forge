import { editorialKitKey } from '../lib/editorialBrandKit';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Sparkles, Trash2 } from 'lucide-react';
import type { BrandIntelligence, EditorialIllustration, Product } from '../types';
import { generateImage } from '../lib/gemini';
import { buildCoverArtPrompt, buildIllustrationPrompt, getIllustrationTargets, matchingIllustration, prepareEditorialImage, withEditorialIllustration } from '../lib/editorialIllustration';

export type SaveEditorialIllustrations = (before: Product, next: Product) => Promise<Product>;
interface Props {
  product: Product;
  brand: BrandIntelligence;
  disabled?: boolean;
  onSave: SaveEditorialIllustrations;
  onSaved: (product: Product) => void;
  notify: (message: string, type: 'success'|'error'|'info') => void;
}
// Both Generator and Library use the same reviewed, persisted artwork.
function EditorialCoverPanel({product,brand,disabled,onSave,onSaved,notify}:Props) {
  const [busy,setBusy]=useState(false);
  const [draft,setDraft]=useState<{url:string; context:string}|null>(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const context=JSON.stringify([product.title,product.content,product.coverImage,editorialKitKey(brand.brand_name,brand.editorialKit),brand.niche,brand.target_audience,brand.tone_of_voice]);
  const currentDraft=draft?.context===context?draft.url:null;
  const unavailable=disabled||busy;
  async function generate(){
    if(unavailable)return;
    setBusy(true);setDraft(null);
    try {
      const url=await generateImage(buildCoverArtPrompt(product,brand),'4:3');
      if(!url)throw Error('Tidak ada artwork yang dihasilkan.');
      const prepared=await prepareEditorialImage(url);
      if(alive.current)setDraft({url:prepared,context});
    }catch(error){if(alive.current)notify(error instanceof Error?error.message:'Gagal membuat cover.','error');}
    finally{if(alive.current)setBusy(false);}
  }
  async function save(url:string|null){
    if(unavailable)return;
    setBusy(true);
    try{
      const persisted=await onSave(product,{...product,coverImage:url});
      if(alive.current){onSaved(persisted);setDraft(null);notify('Artwork cover berhasil disimpan.','success');}
    }catch(error){if(alive.current)notify(error instanceof Error?error.message:'Gagal menyimpan cover.','error');}
    finally{if(alive.current)setBusy(false);}
  }
  const button='px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--border)] disabled:opacity-50 cursor-pointer';
  return <section className="border border-[var(--border)] rounded-xl p-4 bg-[var(--surface2)] space-y-3">
    <h4 className="text-sm font-bold text-[var(--text)] flex items-center gap-2"><ImageIcon className="w-4 h-4 text-[var(--accent)]"/>Artwork Cover Ebook</h4>
    <p className="text-xs text-[var(--text3)]">Satu artwork untuk cover A4 dan HP. Judul dan brand disusun otomatis oleh PDF.</p>
    {(currentDraft||product.coverImage)&&<img src={(currentDraft||product.coverImage)!} alt="Artwork cover ebook" className="w-full max-w-sm rounded-lg border border-[var(--border)] object-contain"/>}
    {currentDraft&&<p className="text-xs text-[var(--text3)]">Pratinjau artwork — periksa sebelum menyimpan.</p>}
    <div className="flex flex-wrap gap-2">
      <button disabled={unavailable} onClick={()=>void generate()} className={button+' bg-[var(--accent)] text-white'}>{busy?'Memproses…':product.coverImage||currentDraft?'Buat ulang artwork':'Buat artwork'}</button>
      {currentDraft&&<button disabled={unavailable} onClick={()=>void save(currentDraft)} className={button+' text-[var(--text)]'}>Simpan artwork</button>}
      {product.coverImage&&<button disabled={unavailable} onClick={()=>void save(null)} className={button+' text-[var(--text)]'}>Hapus artwork</button>}
    </div>
  </section>;
}

export function EditorialIllustrationPanel(props:Props) {
  return <div className="space-y-4"><EditorialCoverPanel {...props}/><ChapterIllustrationPanel {...props}/></div>;
}
function ChapterIllustrationPanel({product, brand, disabled, onSave, onSaved, notify}: Props) {
  const targets = useMemo(() => getIllustrationTargets(product), [product.content, product.title, product.type]);
  const [anchor, setAnchor] = useState('');
  const target = targets.find(item => item.anchorId === anchor) ?? targets[0];
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<EditorialIllustration | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  if (!target) return null;
  const assets = product.editorialIllustrations ?? [];
  const saved = assets.find(item => matchingIllustration(item, target));
  const visualKey = editorialKitKey(brand.brand_name, brand.editorialKit);
  const currentDraft = draft && matchingIllustration(draft, target) && draft.visualKey === visualKey ? draft : null;
  const stale = assets.filter(asset => !targets.some(item => matchingIllustration(asset, item)));
  const unavailable = disabled || busy;
  async function generate() {
    if (!target || unavailable) return;
    setBusy(true); setDraft(null);
    try {
      const url = await generateImage(buildIllustrationPrompt(product, brand, target), '4:3');
      if (!url) throw new Error('Tidak ada gambar yang dihasilkan.');
      const dataUrl = await prepareEditorialImage(url);
      if (alive.current) setDraft({anchorId: target.anchorId, contextKey: target.contextKey, caption: 'Ilustrasi: ' + target.title, dataUrl, visualKey});
    } catch (error) {
      if (alive.current) notify(error instanceof Error ? error.message : 'Gagal membuat ilustrasi.', 'error');
    } finally { if (alive.current) setBusy(false); }
  }
  async function save(next: Product) {
    setBusy(true);
    try {
      const persisted = await onSave(product, next);
      if (alive.current) { onSaved(persisted); setDraft(null); notify('Ilustrasi ebook berhasil disimpan.', 'success'); }
    } catch (error) {
      if (alive.current) notify(error instanceof Error ? error.message : 'Gagal menyimpan ilustrasi.', 'error');
    } finally { if (alive.current) setBusy(false); }
  }
  const button = 'px-3 py-2 rounded-lg text-xs font-semibold border border-[var(--border)] disabled:opacity-50 cursor-pointer';
  return <section className="border border-[var(--border)] rounded-xl p-4 bg-[var(--surface2)] space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h4 className="text-sm font-bold flex items-center gap-2 text-[var(--text)]"><ImageIcon className="w-4 h-4 text-[var(--accent)]"/> Ilustrasi Bab</h4>
      <span className="text-xs text-[var(--text3)]">{assets.length} tersimpan</span>
    </div>
    <label className="block text-xs font-semibold text-[var(--text2)]" htmlFor={'editorial-anchor-'+product.id}>Pilih bab</label>
    <select id={'editorial-anchor-'+product.id} value={target.anchorId} disabled={unavailable} onChange={event => {setAnchor(event.target.value);setDraft(null);}} className="w-full bg-[var(--surface)] border border-[var(--border)] rounded-lg p-2 text-xs text-[var(--text)]">
      {targets.map(item => <option key={item.anchorId} value={item.anchorId}>{item.title}</option>)}
    </select>
    <p className="text-xs text-[var(--text3)]">Ilustrasi dibuat dari konteks bab, lalu ditempatkan setelah paragraf pembuka pada PDF A4 dan HP.</p>
    {(currentDraft || saved) && <div className="space-y-2">
      <img className="w-full max-w-sm rounded-lg border border-[var(--border)] object-contain" src={(currentDraft || saved)!.dataUrl} alt={(currentDraft || saved)!.caption}/>
      <p className="text-xs text-[var(--text3)]">{currentDraft ? 'Pratinjau — periksa kesesuaian sebelum menyimpan.' : 'Ilustrasi tersimpan.'}</p>
    </div>}
    {saved && saved.visualKey !== visualKey && <p className="text-xs text-amber-600">Identitas visual ilustrasi lama belum terverifikasi terhadap Brand Kit aktif. Tinjau sebelum ekspor final.</p>}
    <div className="flex flex-wrap gap-2">
      <button disabled={unavailable || (!saved && assets.length >= 12)} onClick={() => void generate()} className={button+' bg-[var(--accent)] text-white inline-flex gap-1 items-center'}><Sparkles className="w-3.5 h-3.5"/>{busy ? 'Memproses…' : currentDraft || saved ? 'Buat ulang' : 'Buat ilustrasi'}</button>
      {currentDraft && <button disabled={unavailable} className={button+' bg-[var(--surface)] text-[var(--text)]'} onClick={() => {try {void save(withEditorialIllustration(product,currentDraft));} catch(error) {notify(String(error),'error');}}}>Simpan ilustrasi</button>}
      {saved && <button disabled={unavailable} className={button+' text-[var(--text)] inline-flex gap-1 items-center'} onClick={() => void save({...product,editorialIllustrations:assets.filter(item => item.anchorId!==target.anchorId)})}><Trash2 className="w-3.5 h-3.5"/>Hapus</button>}
    </div>
    {stale.length > 0 && <div className="text-xs text-[var(--text3)]">{stale.length} ilustrasi tidak cocok dengan versi materi dan tidak disertakan di PDF. <button disabled={unavailable} className="underline" onClick={() => void save({...product,editorialIllustrations:assets.filter(asset => !stale.includes(asset))})}>Hapus ilustrasi lama</button></div>}
  </section>;
}
