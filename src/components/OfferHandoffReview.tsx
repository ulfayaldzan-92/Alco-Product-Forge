/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Layers, Sparkles, X } from 'lucide-react';
import type { ProductType, Project } from '../types';
import { offerProductTypes, type OfferPreview } from '../lib/offerHandoff';
import { PRODUCT_TYPE_LABELS, formatProvenanceLabel, formatProvenanceStatus } from '../lib/productionUi';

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
  const [showDetails, setShowDetails] = useState(false);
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
    <dialog
      ref={dialog}
      onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
      className="m-auto max-h-[88vh] w-[min(44rem,92vw)] rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-0 text-[var(--text)] shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm overflow-hidden"
    >
      <div className="flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent3)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[var(--text)] truncate">
                Review Offer dari Creative System
              </h2>
              <p className="text-xs text-[var(--text3)] truncate mt-0.5">
                {preview.project.name} · {bi.brand_name} ({bi.niche})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="p-2 rounded-xl text-[var(--text3)] hover:text-[var(--text)] hover:bg-[var(--surface2)] transition-colors cursor-pointer disabled:opacity-50"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Produk</p>
              <p className="font-semibold text-[var(--text)] mt-0.5">{offer?.product_title || preview.project.name}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Harga</p>
              <p className="font-semibold text-[var(--text)] mt-0.5">{offer?.price || 'Belum tersedia'}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Penawaran Utama</p>
              <p className="text-[var(--text2)] mt-0.5">{bi.offer}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Audiens</p>
              <p className="text-[var(--text2)] mt-0.5">{bi.target_audience}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Janji Produk</p>
              <p className="text-[var(--text2)] mt-0.5">{offer?.product_promise || 'Belum tersedia'}</p>
            </div>
            {!!offer?.mechanism_or_solution && (
              <div className="sm:col-span-2">
                <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Mekanisme</p>
                <p className="text-[var(--text2)] mt-0.5">{offer.mechanism_or_solution}</p>
              </div>
            )}
            {!!offer?.bonuses.length && (
              <div className="sm:col-span-2">
                <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Bonus</p>
                <p className="text-[var(--text2)] mt-0.5">{offer.bonuses.join(', ')}</p>
              </div>
            )}
            {!!offer?.guarantee && (
              <div>
                <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Garansi</p>
                <p className="text-[var(--text2)] mt-0.5">{offer.guarantee}</p>
              </div>
            )}
            {!!bi.usp.length && (
              <div>
                <p className="text-[10px] font-bold uppercase text-[var(--text3)]">USP</p>
                <p className="text-[var(--text2)] mt-0.5">{bi.usp.join(', ')}</p>
              </div>
            )}
          </div>

          {!!preview.warnings.length && (
            <div className="rounded-xl border border-[#F59E0B]/30 bg-[#F59E0B]/10 p-3 space-y-1">
              {preview.warnings.map(item => (
                <p key={item} className="text-xs text-[#D97706] dark:text-[#FBBF24]">
                  • {item}
                </p>
              ))}
            </div>
          )}

          {(!!preview.provenance.length || !!preview.context.length) && (
            <div>
              <button
                type="button"
                onClick={() => setShowDetails(prev => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                {showDetails ? 'Sembunyikan detail asal data & konteks' : 'Lihat asal data & konteks tambahan'}
              </button>
              {showDetails && (
                <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 space-y-2 text-[11px] text-[var(--text2)]">
                  {preview.provenance.map(item => (
                    <p key={item.field}>{formatProvenanceLabel(item.field)} · {formatProvenanceStatus(item.status)}</p>
                  ))}
                  {preview.context.map((item, index) => (
                    <p key={index}>• {item}</p>
                  ))}
                </div>
              )}
            </div>
          )}

          {uuidConflict && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error)]/10 p-3 text-xs text-[var(--error)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>UUID handoff sudah digunakan untuk isi yang berbeda. Penerimaan dibatalkan.</span>
            </div>
          )}

          {!uuidConflict && projects.length > 0 && (
            <div className="space-y-2 text-xs">
              <p className="text-[var(--text2)]">
                {identical
                  ? 'Snapshot identik sudah tersimpan di workspace.'
                  : 'Snapshot berubah atau proyek sumber memiliki beberapa kandidat. Periksa strategi aktif sebelum membuka proyek.'}
              </p>
              {projects.map(project => {
                const current = project.brandIntelligence;
                return (
                  <div key={project.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-3 space-y-2">
                    {!identical && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[var(--text2)]">
                        <div>
                          <span className="font-semibold text-[var(--text)]">Brand &amp; Audiens:</span> {current.brand_name} · {current.target_audience}
                        </div>
                        <div>
                          <span className="font-semibold text-[var(--text)]">Penawaran:</span> {current.offer} · {current.offer_blueprint?.price || 'Belum tersedia'}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onOpen(project.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                    >
                      Buka {project.name}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {!uuidConflict && projects.length === 0 && (
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                Format Produk Utama
              </label>
              <select
                value={type}
                disabled={busy}
                onChange={event => setType(event.target.value as ProductType | '')}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2.5 text-xs font-semibold text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
              >
                <option value="">Pilih format produk</option>
                {offerProductTypes.map(value => (
                  <option key={value} value={value}>
                    {PRODUCT_TYPE_LABELS[value] ?? value}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error)]/10 p-3 text-xs text-[var(--error)]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface2)]/40 px-6 py-4">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface2)] text-xs font-semibold text-[var(--text2)] transition-all cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          {!uuidConflict && projects.length === 0 && (
            <button
              type="button"
              disabled={busy || !type}
              onClick={confirm}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busy ? 'Menyimpan...' : 'Terima dan Buat Proyek'}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
