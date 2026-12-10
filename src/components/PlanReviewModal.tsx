/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Package as PackageIcon,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type { Product } from "../types";
import { productTypes, type Fulfillment } from "../lib/productionWire";
import type { Decision, PlanPreview } from "../lib/productionWorkspace";
import {
  FULFILLMENT_LABELS,
  PRODUCT_TYPE_LABELS,
  PROVENANCE_STATUS_LABELS,
  ROLE_LABELS,
  formatProvenanceLabel,
  groupProductionItems,
} from "../lib/productionUi";
import { acceptPlan, type CommitProduction } from "../lib/productionWorkspace";

interface PlanReviewModalProps {
  preview: PlanPreview;
  choices: Record<string, Decision>;
  existingItemIds: Set<string>;
  products: Product[];
  commit: CommitProduction;
  onChoose: (itemId: string, choice: Decision) => void;
  onClose: () => void;
  onAccepted: (projectId: string, firstItemId?: string) => void;
}

export const PlanReviewModal: React.FC<PlanReviewModalProps> = ({
  preview,
  choices,
  existingItemIds,
  products,
  commit,
  onChoose,
  onClose,
  onAccepted,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showOfferDetails, setShowOfferDetails] = useState(false);
  const [expandedAdvanced, setExpandedAdvanced] = useState<Record<string, boolean>>({});

  const plan = preview.envelope.payload;
  const groups = groupProductionItems(plan);
  const isRevision = existingItemIds.size > 0;
  const nonSourceProvenance = Object.entries(plan.provenance).filter(
    ([, entry]) => entry.status !== "source",
  );

  const toggleAdvanced = (itemId: string) => {
    setExpandedAdvanced(prev => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let selectedProjectId = "";
      let firstItemId: string | undefined;
      await commit(snapshot => {
        const accepted = acceptPlan(preview, snapshot.projects, snapshot.products, choices);
        selectedProjectId = accepted.id;
        const ws = accepted.productionWorkspace;
        const activeRev = ws ? ws.revisions[ws.active] : undefined;
        if (activeRev) {
          const ordered = groupProductionItems(activeRev.envelope.payload).flatMap(g => g.items);
          const firstUnready = ordered.find(entry => activeRev.items[entry.item.itemId]?.status !== "ready");
          firstItemId = (firstUnready ?? ordered[0])?.item.itemId;
        }
        return {
          ...snapshot,
          projects: [accepted, ...snapshot.projects.filter(row => row.id !== selectedProjectId)],
        };
      });
      onClose();
      onAccepted(selectedProjectId, firstItemId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Gagal menyimpan Production Plan.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[350] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent3)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-lg font-bold text-[var(--text)] truncate">
                  Review Production Plan ACS
                </h2>
                {isRevision && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]">
                    Revisi Rencana
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text3)] truncate mt-0.5">
                {plan.sourceProject.name} · {plan.brand.name} ({plan.brand.niche})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-2 rounded-xl text-[var(--text3)] hover:text-[var(--text)] hover:bg-[var(--surface2)] transition-colors cursor-pointer disabled:opacity-50"
            title="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Concise Offer Summary */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface2)] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">
                  Ringkasan Penawaran
                </p>
                <h3 className="font-display text-sm font-bold text-[var(--text)] mt-0.5">
                  {plan.offer.title}
                </h3>
                <p className="text-xs text-[var(--text2)] mt-0.5">
                  {plan.offer.mainOffer}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                <span className="text-xs font-bold px-3 py-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]">
                  {plan.offer.priceText || "Harga belum tersedia"}
                </span>
                <span className="text-xs font-semibold px-3 py-1 rounded-xl bg-[var(--surface)] border border-[var(--border)] text-[var(--text2)]">
                  {plan.packages.length} Paket · {plan.items.length} Produk
                </span>
              </div>
            </div>

            {plan.offer.promise && (
              <p className="text-xs text-[var(--text2)] border-t border-[var(--border)] pt-2.5 leading-relaxed">
                <span className="font-semibold text-[var(--text)]">Janji Produk:</span>{" "}
                {plan.offer.promise}
              </p>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              {plan.packages.map(pkg => (
                <div
                  key={pkg.packageId}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text2)]"
                >
                  <PackageIcon className="w-3 h-3 text-[var(--accent)]" />
                  <span>{pkg.title}</span>
                  {pkg.priceText && (
                    <span className="text-[var(--text3)]">· {pkg.priceText}</span>
                  )}
                </div>
              ))}
            </div>

            <div>
              <button
                type="button"
                onClick={() => setShowOfferDetails(prev => !prev)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
              >
                {showOfferDetails ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    Sembunyikan rincian penawaran
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    Lihat rincian strategi &amp; sumber data
                  </>
                )}
              </button>

              {showOfferDetails && (
                <div className="mt-3 pt-3 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Target Audiens</p>
                    <p className="text-[var(--text)] mt-0.5">{plan.audience.primary}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)]">
                    <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Struktur Offer</p>
                    <p className="text-[var(--text)] mt-0.5">
                      {plan.offerDetails.structureType === "tiered"
                        ? "Paket Bertingkat"
                        : plan.offerDetails.structureType === "upsell"
                        ? "Penawaran + Upsell"
                        : "Penawaran Tunggal"}
                      {plan.offer.guarantee ? ` · Garansi: ${plan.offer.guarantee}` : ""}
                    </p>
                  </div>
                  {plan.offer.mechanism && (
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] sm:col-span-2">
                      <p className="text-[10px] font-bold uppercase text-[var(--text3)]">Mekanisme Solusi</p>
                      <p className="text-[var(--text)] mt-0.5">{plan.offer.mechanism}</p>
                    </div>
                  )}
                  {nonSourceProvenance.length > 0 && (
                    <div className="p-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] sm:col-span-2">
                      <p className="text-[10px] font-bold uppercase text-[#D97706] dark:text-[#FBBF24]">
                        Catatan Sumber Data ({nonSourceProvenance.length})
                      </p>
                      <p className="text-[11px] text-[var(--text2)] mt-0.5">
                        {nonSourceProvenance
                          .map(
                            ([field, entry]) =>
                              `${formatProvenanceLabel(field, plan)} (${PROVENANCE_STATUS_LABELS[entry.status]})`,
                          )
                          .join(" · ")}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Product Items Grouped by Role */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--text)]">
                  Daftar Produk dalam Rencana
                </h3>
                <p className="text-xs text-[var(--text3)]">
                  Item baru otomatis disiapkan untuk diproduksi di APF. Format yang belum tersedia dapat dipilih di Product Configurator sebelum generate.
                </p>
              </div>
            </div>

            {groups.map(group => (
              <div key={group.role} className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                    {group.label}
                  </span>
                  <div className="h-[1px] flex-1 bg-[var(--border)]" />
                </div>

                <div className="space-y-2.5">
                  {group.items.map(({ item, placements }) => {
                    const choice: Decision = choices[item.itemId] ?? {
                      fulfillment: "produce_apf",
                      ...(item.suggestedType ? { productType: item.suggestedType } : {}),
                    };
                    const isExistingInProject = existingItemIds.has(item.itemId);
                    const isAdvancedOpen =
                      expandedAdvanced[item.itemId] ??
                      choice.fulfillment !== "produce_apf";

                    const setChoice = (next: Decision) => onChoose(item.itemId, next);

                    return (
                      <div
                        key={item.itemId}
                        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="text-sm font-bold text-[var(--text)]">
                                {item.title}
                              </h4>
                              {isExistingInProject && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--surface2)] border border-[var(--border)] text-[var(--text2)]">
                                  Keputusan sebelumnya dipertahankan
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {placements.map(entry => (
                                <span
                                  key={`${entry.packageId}-${entry.role}`}
                                  className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[var(--surface2)] text-[var(--text2)] border border-[var(--border)]"
                                >
                                  {ROLE_LABELS[entry.role]} · {entry.packageTitle}
                                  {entry.required ? " (Wajib)" : " (Opsional)"}
                                </span>
                              ))}
                            </div>
                            <p className="text-xs text-[var(--text3)] leading-relaxed pt-0.5">
                              {item.description || "Brief belum tersedia. Periksa sebelum produksi."}
                            </p>
                          </div>

                          <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-xl bg-[var(--accent3)] text-[var(--accent2)] border border-[var(--accent)]/20">
                              <Sparkles className="w-3 h-3 text-[var(--accent)]" />
                              {FULFILLMENT_LABELS[choice.fulfillment]}
                            </span>
                            {choice.fulfillment !== "external" && (
                              <span className="text-[11px] text-[var(--text2)]">
                                {choice.productType ? (
                                  <>
                                    Format:{" "}
                                    <strong className="text-[var(--text)]">
                                      {PRODUCT_TYPE_LABELS[choice.productType]}
                                    </strong>
                                  </>
                                ) : (
                                  <span className="text-[var(--text3)] italic">
                                    Format dipilih di Configurator
                                  </span>
                                )}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleAdvanced(item.itemId)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text3)] hover:text-[var(--accent)] transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                              {isAdvancedOpen ? "Tutup opsi lanjutan" : "Opsi lanjutan"}
                            </button>
                          </div>
                        </div>

                        {isAdvancedOpen && (
                          <div className="pt-3 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[var(--surface2)]/60 -mx-4 -mb-4 p-4 rounded-b-2xl">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
                                Metode Pemenuhan
                              </label>
                              <select
                                value={choice.fulfillment}
                                disabled={busy}
                                onChange={e => {
                                  const fulfillment = e.target.value as Fulfillment;
                                  if (fulfillment === "external") {
                                    setChoice({
                                      fulfillment,
                                      externalNote: choice.externalNote ?? "",
                                    });
                                  } else {
                                    setChoice({
                                      fulfillment,
                                      ...(choice.productType || item.suggestedType
                                        ? { productType: choice.productType ?? item.suggestedType }
                                        : {}),
                                    });
                                  }
                                }}
                                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                              >
                                <option value="produce_apf">Produksi di APF (Default)</option>
                                <option value="existing_apf">Produk APF Existing</option>
                                <option value="external">Eksternal (Di luar APF)</option>
                              </select>
                            </div>

                            {choice.fulfillment === "external" ? (
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
                                  Catatan Pemenuhan Eksternal
                                </label>
                                <input
                                  type="text"
                                  disabled={busy}
                                  value={choice.externalNote ?? ""}
                                  onChange={e =>
                                    setChoice({ ...choice, externalNote: e.target.value })
                                  }
                                  placeholder="Misal: Disiapkan tim desain atau link akses eksternal"
                                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                                />
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
                                  {choice.fulfillment === "produce_apf"
                                    ? "Format Produk (Opsional saat impor)"
                                    : "Format Produk Wajib"}
                                </label>
                                <select
                                  value={choice.productType ?? ""}
                                  disabled={busy}
                                  onChange={e => {
                                    const nextType = e.target.value as Decision["productType"] | "";
                                    setChoice({
                                      ...choice,
                                      productType: nextType || undefined,
                                      productId: undefined,
                                    });
                                  }}
                                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                                >
                                  <option value="">
                                    {choice.fulfillment === "produce_apf"
                                      ? "Tentukan di Product Configurator"
                                      : "Pilih format produk"}
                                  </option>
                                  {productTypes.map(type => (
                                    <option key={type} value={type}>
                                      {PRODUCT_TYPE_LABELS[type]}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            {choice.fulfillment === "existing_apf" && (
                              <div className="space-y-1 sm:col-span-2">
                                <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
                                  Pilih Produk dari Library
                                </label>
                                <select
                                  value={choice.productId ?? ""}
                                  disabled={busy || !choice.productType}
                                  onChange={e =>
                                    setChoice({ ...choice, productId: e.target.value || undefined })
                                  }
                                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer disabled:opacity-50"
                                >
                                  <option value="">
                                    {choice.productType
                                      ? "Pilih produk yang sudah tersedia"
                                      : "Pilih format produk terlebih dahulu"}
                                  </option>
                                  {products
                                    .filter(p => p.type === choice.productType && p.content.trim())
                                    .map(p => (
                                      <option key={p.id} value={p.id}>
                                        {p.title}
                                      </option>
                                    ))}
                                </select>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[var(--error)]/30 bg-[var(--error)]/10 p-3 text-xs text-[var(--error)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface2)]/40 px-6 py-4">
          <p className="text-[11px] text-[var(--text3)] hidden sm:block">
            Tidak ada proses AI otomatis saat impor. Produksi dijalankan per item sesuai pilihan Anda.
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface2)] text-xs font-semibold text-[var(--text2)] transition-all cursor-pointer disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? "Menyimpan Rencana..." : "Konfirmasi Production Plan"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
