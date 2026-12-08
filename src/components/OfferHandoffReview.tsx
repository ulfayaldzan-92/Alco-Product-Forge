import { useEffect, useRef, useState } from 'react';
import type { ProductType, Project } from '../types';
import { offerProductTypes, type OfferPreview } from '../lib/offerHandoff';

export function OfferHandoffReview({ preview, projects, uuidConflict, identical, onOpen, onAccept, onCancel }: {
  preview: OfferPreview;
  projects: Project[];
  uuidConflict: boolean;
  identical: boolean;
  onOpen: (id: string) => void;
  onAccept: (type: ProductType) => Promise<void>;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<ProductType | ''>(preview.productType || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const bi = preview.project.brandIntelligence;
  const offer = bi.offer_blueprint;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function confirm() {
    if (busy || !type) return;
    setBusy(true);
    setError('');
    try {
      await onAccept(type);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
      className="max-h-[85vh] w-[min(40rem,90vw)] space-y-4 overflow-auto rounded-xl bg-[var(--surface)] p-6 text-[var(--text)] backdrop:bg-black/60">
      <h2 className="text-lg font-bold">Review Offer dari Creative System</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 break-words text-sm">
        <dt>Proyek ACS</dt><dd>{preview.project.name} ({preview.project.sourceCreativeProjectId})</dd>
        <dt>Brand</dt><dd>{bi.brand_name}</dd>
        <dt>Produk</dt><dd>{offer?.product_title}</dd>
        <dt>Niche</dt><dd>{bi.niche}</dd>
        <dt>Audiens</dt><dd>{bi.target_audience}</dd>
        <dt>Penawaran</dt><dd>{bi.offer}</dd>
        <dt>Harga</dt><dd>{offer?.price || 'Belum tersedia'}</dd>
        <dt>Janji</dt><dd>{offer?.product_promise || 'Belum tersedia'}</dd>
        {!!offer?.mechanism_or_solution && <><dt>Mekanisme</dt><dd>{offer.mechanism_or_solution}</dd></>}
        {!!offer?.bonuses.length && <><dt>Bonus</dt><dd>{offer.bonuses.join(', ')}</dd></>}
        {!!offer?.guarantee && <><dt>Garansi</dt><dd>{offer.guarantee}</dd></>}
        {!!bi.usp.length && <><dt>USP</dt><dd>{bi.usp.join(', ')}</dd></>}
      </dl>
      {!!preview.warnings.length && <ul className="list-disc pl-5 text-sm">{preview.warnings.map(item => <li key={item}>{item}</li>)}</ul>}
      {!!preview.provenance.length && <details className="text-sm"><summary>Asal data</summary>
        <ul>{preview.provenance.map(item => <li key={item.field}>{item.field} · {item.sourcePath} · {item.status}</li>)}</ul>
      </details>}
      {!!preview.context.length && <details className="text-sm"><summary>Konteks tambahan</summary>
        <ul>{preview.context.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
      {uuidConflict && <p role="alert">UUID handoff sudah digunakan untuk isi yang berbeda. Penerimaan dibatalkan.</p>}
      {!uuidConflict && projects.length > 0 && <div className="space-y-2 text-sm">
        <p>{identical ? 'Snapshot identik sudah tersimpan.' :
          'Snapshot berubah atau proyek sumber memiliki beberapa kandidat. Periksa strategi aktif sebelum membuka proyek.'}</p>
        {projects.map(project => {
          const current = project.brandIntelligence;
          return <div key={project.id} className="rounded border border-[var(--border)] p-2">
            {!identical && <dl>
              <dt>Brand dan audiens aktif</dt><dd>{current.brand_name} · {current.target_audience}</dd>
              <dt>Positioning aktif</dt><dd>{current.positioning || 'Belum tersedia'}</dd>
              <dt>Penawaran dan harga aktif</dt><dd>{current.offer} · {current.offer_blueprint?.price || 'Belum tersedia'}</dd>
              <dt>Janji aktif</dt><dd>{current.offer_blueprint?.product_promise || 'Belum tersedia'}</dd>
            </dl>}
            <button disabled={busy} className="block underline" onClick={() => onOpen(project.id)}>
              Buka {project.name} ({project.id})
            </button>
          </div>;
        })}
      </div>}
      {!uuidConflict && projects.length === 0 && <label className="block text-sm">Tipe produk
        <select value={type} disabled={busy} onChange={event => setType(event.target.value as ProductType | '')}
          className="ml-2 rounded border border-[var(--border)] bg-[var(--surface2)] p-1">
          <option value="">Pilih tipe</option>
          {offerProductTypes.map(value => <option key={value}>{value}</option>)}
        </select>
      </label>}
      {error && <p role="alert" className="text-sm text-[var(--error)]">{error}</p>}
      <div className="flex justify-end gap-3 text-sm">
        <button disabled={busy} onClick={onCancel}>Batal</button>
        {!uuidConflict && projects.length === 0 && <button className="rounded bg-[var(--accent)] px-3 py-2 text-white disabled:opacity-50"
          disabled={busy || !type} onClick={confirm}>Terima dan Buat Proyek</button>}
      </div>
    </dialog>
  );
}
