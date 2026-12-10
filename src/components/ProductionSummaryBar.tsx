/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  FolderOpen,
  Layers,
} from "lucide-react";
import type { Product, Project } from "../types";
import {
  getPackageReadiness,
  getProductionProgress,
} from "../lib/productionUi";

interface ProductionSummaryBarProps {
  project: Project;
  products: Product[];
  isBusy: boolean;
  onOpenReportModal: () => void;
  onOpenFolder?: () => void;
}

export const ProductionSummaryBar: React.FC<ProductionSummaryBarProps> = ({
  project,
  products,
  isBusy,
  onOpenReportModal,
  onOpenFolder,
}) => {
  const workspace = project.productionWorkspace;
  const active = workspace?.revisions[workspace.active];
  if (!active) return null;

  const plan = active.envelope.payload;
  const progress = getProductionProgress(plan, active.items);
  const packageSummaries = plan.packages.map(pkg =>
    getPackageReadiness(pkg, active, project.id, products),
  );
  const readyPackagesCount = packageSummaries.filter(item => item.ready).length;

  return (
    <section
      aria-label="Ringkasan Produksi Proyek"
      className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl px-5 py-4 shadow-[var(--shadow)] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent3)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold font-display text-[var(--text)]">
                Ringkasan Produksi
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[var(--surface2)] border border-[var(--border)] text-[var(--text2)]">
                {progress.ready}/{progress.total} Item Siap
              </span>
            </div>
            <p className="text-[11px] text-[var(--text3)] truncate">
              {plan.sourceProject.name} · {readyPackagesCount}/{packageSummaries.length} paket siap dilaporkan
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:pl-2">
          {packageSummaries.map(({ pkg, ready, readyRequiredCount, totalRequiredCount }) => (
            <div
              key={pkg.packageId}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                ready
                  ? "border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981]"
                  : "border-[var(--border)] bg-[var(--surface2)] text-[var(--text2)]"
              }`}
              title={
                ready
                  ? `${pkg.title}: Semua item wajib siap`
                  : `${pkg.title}: ${readyRequiredCount} dari ${totalRequiredCount} item wajib siap`
              }
            >
              {ready ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 shrink-0 text-[#D97706] dark:text-[#FBBF24]" />
              )}
              <span className="truncate max-w-[160px]">{pkg.title}</span>
              <span className="text-[10px] opacity-80">
                {ready ? "Siap" : `${readyRequiredCount}/${totalRequiredCount}`}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {onOpenFolder && (
          <button
            type="button"
            disabled={isBusy}
            onClick={onOpenFolder}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] hover:bg-[var(--surface3)] disabled:opacity-50 text-xs font-semibold text-[var(--text)] transition-all cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Folder Proyek</span>
          </button>
        )}

        <button
          type="button"
          disabled={isBusy}
          onClick={onOpenReportModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-xs font-bold text-white shadow-sm transition-all cursor-pointer"
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          <span>Laporan Produksi ACS</span>
        </button>
      </div>
    </section>
  );
};
