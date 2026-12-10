/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  Package as PackageIcon,
  X,
} from "lucide-react";
import type { Product, Project } from "../types";
import { invariant } from "../lib/productionWire";
import { prepareReport } from "../lib/productionReport";
import { productForItem } from "../lib/productionWorkspace";
import {
  FULFILLMENT_LABELS,
  PRODUCT_TYPE_LABELS,
  STATUS_LABELS,
  getPackageReadiness,
  getProductionProgress,
} from "../lib/productionUi";
import type { CommitProduction } from "../lib/productionWorkspace";

interface ProductionReportModalProps {
  project: Project;
  products: Product[];
  commit: CommitProduction;
  onClose: () => void;
  onDownloaded: () => void;
}

export const ProductionReportModal: React.FC<ProductionReportModalProps> = ({
  project,
  products,
  commit,
  onClose,
  onDownloaded,
}) => {
  const workspace = project.productionWorkspace;
  const active = workspace?.revisions[workspace.active];
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!active) return;
    const readyDefaults = active.envelope.payload.packages
      .filter(pkg => getPackageReadiness(pkg, active, project.id, products).ready)
      .map(pkg => pkg.packageId);
    setSelectedIds(readyDefaults);
  }, [active?.envelope.handoffId, project.id]);

  if (!workspace || !active) return null;

  const plan = active.envelope.payload;
  const progress = getProductionProgress(plan, active.items);
  const packageSummaries = plan.packages.map(pkg =>
    getPackageReadiness(pkg, active, project.id, products),
  );

  const togglePackage = (packageId: string) => {
    setSelectedIds(prev =>
      prev.includes(packageId)
        ? prev.filter(id => id !== packageId)
        : [...prev, packageId],
    );
  };

  const handleDownload = async () => {
    if (busy || !selectedIds.length) return;
    setBusy(true);
    setError("");
    try {
      let raw = "";
      await commit(async snapshot => {
        const current = snapshot.projects.find(row => row.id === project.id);
        invariant(
          current && current.productionWorkspace?.active === workspace.active,
          "Revisi produksi sudah berubah.",
        );
        const result = await prepareReport(current, snapshot.products, selectedIds);
        raw = result.raw;
        return {
          ...snapshot,
          projects: snapshot.projects.map(row =>
            row.id === project.id ? result.project : row,
          ),
        };
      });
      const href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = href;
      link.download = "alco-production-report.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
      onDownloaded();
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Gagal menyiapkan Production Report.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[350] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent3)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-[var(--text)] truncate">
                Laporan Produksi ACS
              </h2>
              <p className="text-xs text-[var(--text3)] truncate">
                {plan.sourceProject.name} · {progress.ready} dari {progress.total} produk siap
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

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Packages Readiness */}
          <div className="space-y-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
                Kesiapan Paket Penawaran
              </h3>
              <p className="text-xs text-[var(--text3)] mt-0.5">
                Pilih paket yang siap dilaporkan kembali ke ALCO Creative System.
              </p>
            </div>

            <div className="space-y-2.5">
              {packageSummaries.map(summary => {
                const checked = selectedIds.includes(summary.pkg.packageId);
                return (
                  <label
                    key={summary.pkg.packageId}
                    className={`block rounded-2xl border p-4 transition-all cursor-pointer ${
                      checked
                        ? "border-[var(--accent)] bg-[var(--accent3)]/60"
                        : "border-[var(--border)] bg-[var(--surface2)]/50 hover:border-[var(--text3)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={busy}
                          onChange={() => togglePackage(summary.pkg.packageId)}
                          className="mt-1 h-4 w-4 accent-[#2563EB] rounded cursor-pointer"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <PackageIcon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                            <span className="text-sm font-bold text-[var(--text)]">
                              {summary.pkg.title}
                            </span>
                            {summary.pkg.priceText && (
                              <span className="text-[11px] text-[var(--text3)]">
                                · {summary.pkg.priceText}
                              </span>
                            )}
                          </div>

                          {summary.ready ? (
                            <p className="text-xs text-[#10B981] font-medium">
                              Seluruh {summary.totalRequiredCount} item wajib telah terverifikasi siap.
                            </p>
                          ) : (
                            <div className="space-y-1">
                              <p className="text-xs text-[#D97706] dark:text-[#FBBF24] font-medium">
                                {summary.readyRequiredCount} dari {summary.totalRequiredCount} item wajib siap. Item belum siap:
                              </p>
                              <ul className="text-[11px] text-[var(--text2)] space-y-0.5 pl-1">
                                {summary.missingItems.map(missing => (
                                  <li key={missing.itemId}>
                                    • {missing.title} ({STATUS_LABELS[missing.status]})
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 ${
                          summary.ready
                            ? "bg-[#10B981]/15 text-[#10B981]"
                            : "bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]"
                        }`}
                      >
                        {summary.ready ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {summary.ready ? "Siap" : "Belum Siap"}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Item Readiness Overview */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text3)]">
              Status Kesiapan Item ({plan.items.length})
            </h3>
            <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface2)]/40 overflow-hidden">
              {plan.items.map(item => {
                const work = active.items[item.itemId];
                const saved = work ? productForItem(project.id, work, products) : undefined;
                const status = work?.status ?? "pending";

                return (
                  <div
                    key={item.itemId}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text)] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[var(--text3)] truncate">
                        {work ? FULFILLMENT_LABELS[work.fulfillment] : "-"}
                        {work?.productType
                          ? ` · ${PRODUCT_TYPE_LABELS[work.productType]}`
                          : ""}
                        {saved
                          ? ` · Konten${saved.coverImage ? ", Cover" : ""}${saved.marketingKit ? ", Marketing Copy" : ""}${saved.audioUrl ? ", Audio" : ""}`
                          : work?.fulfillment === "external" && work.externalNote
                          ? ` · ${work.externalNote}`
                          : ""}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-bold shrink-0 w-fit ${
                        status === "ready"
                          ? "bg-[#10B981]/15 text-[#10B981]"
                          : status === "needs_review"
                          ? "bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]"
                          : status === "in_progress"
                          ? "bg-[#2563EB]/15 text-[#2563EB]"
                          : "bg-[var(--surface3)] text-[var(--text2)]"
                      }`}
                    >
                      {STATUS_LABELS[status]}
                    </span>
                  </div>
                );
              })}
            </div>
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
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--surface2)]/40 px-6 py-4">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface2)] text-xs font-semibold text-[var(--text2)] transition-all cursor-pointer disabled:opacity-50"
          >
            Tutup
          </button>
          <button
            type="button"
            disabled={busy || !selectedIds.length}
            onClick={() => void handleDownload()}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {busy ? "Menyiapkan Laporan..." : "Unduh Production Report"}
          </button>
        </div>
      </div>
    </div>
  );
};
