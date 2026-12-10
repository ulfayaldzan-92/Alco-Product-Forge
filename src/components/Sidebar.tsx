/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * 
 * ALCO UI/UX Standard v1.0 Compliant Sidebar
 * Section 7 & 8: App Shell & Sidebar Standard
 */

import React from 'react';
import { 
  Sparkles, 
  Layers, 
  GitBranch, 
  BookOpen, 
  ShieldCheck, 
  Key, 
  Cpu, 
  Settings, 
  PanelLeftClose, 
  PanelLeftOpen, 
  Share2, 
  FolderPlus,
  ChevronRight,
  ExternalLink,
  Flame,
  CheckCircle2,
  Clock,
  AlertCircle,
  CircleDot
} from 'lucide-react';
import { Project } from '../types';
import { LicensePayload, ALCO_APP_ID, ALCO_APP_NAME } from '../lib/alcoLicense';
import {
  STATUS_LABELS,
  getProductionProgress,
  groupProductionItems,
} from '../lib/productionUi';

interface SidebarProps {
  activeTab: 'brand-intelligence' | 'product-generator' | 'product-family' | 'product-library';
  setActiveTab: (tab: 'brand-intelligence' | 'product-generator' | 'product-family' | 'product-library') => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  activeProject?: Project | null;
  projects: Project[];
  onSelectProject: (id: string) => void;
  onOpenNewProject: () => void;
  activeLicense: LicensePayload | null;
  onOpenLicenseModal: () => void;
  onOpenApiSetup: () => void;
  hasApiKey: boolean;
  onOpenImportModal: () => void;
  activeProductionItemId?: string | null;
  onSelectProductionItem?: (itemId: string) => void;
  isProductionBusy?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isCollapsed,
  onToggleCollapse,
  activeProject,
  projects,
  onSelectProject,
  onOpenNewProject,
  activeLicense,
  onOpenLicenseModal,
  onOpenApiSetup,
  hasApiKey,
  onOpenImportModal,
  activeProductionItemId,
  onSelectProductionItem,
  isProductionBusy = false,
}) => {
  const activeWorkspace = activeProject?.productionWorkspace;
  const activeRevision = activeWorkspace?.revisions[activeWorkspace.active];
  const productionGroups = activeRevision
    ? groupProductionItems(activeRevision.envelope.payload)
    : [];
  const productionProgress = activeRevision
    ? getProductionProgress(activeRevision.envelope.payload, activeRevision.items)
    : null;
  return (
    <aside
      className={`relative flex flex-col shrink-0 border-r border-[var(--border)] bg-[var(--surface)] transition-all duration-200 ease-in-out z-40 select-none ${
        isCollapsed ? 'w-16' : 'w-64'
      }`}
    >
      {/* 1. App Identity (Header) */}
      <div className="h-16 flex items-center justify-between px-3 border-b border-[var(--border)]">
        {!isCollapsed ? (
          <div className="flex items-center gap-2.5 overflow-hidden">
            {/* ALCO Product Forge Icon: ALCO Blue container with Product Forge Amber flame */}
            <div className="w-8 h-8 rounded-xl bg-[#2563EB] flex items-center justify-center text-white shrink-0 shadow-sm">
              <Flame className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 leading-none">
                <span className="font-display font-bold text-sm tracking-tight text-[var(--text)] truncate">
                  ALCO Product Forge
                </span>
                <span className="text-[9px] font-bold px-1 py-0.2 rounded bg-[#FEF3C7] dark:bg-[#F59E0B]/20 text-[#D97706] dark:text-[#FBBF24] uppercase tracking-wider">
                  v1.0
                </span>
              </div>
              <span className="text-[10px] text-[var(--text3)] uppercase tracking-wider font-semibold mt-0.5 truncate">
                Aladzan Corpora
              </span>
            </div>
          </div>
        ) : (
          <div className="mx-auto">
            <div 
              className="w-9 h-9 rounded-xl bg-[#2563EB] flex items-center justify-center text-white cursor-pointer shadow-sm"
              onClick={onToggleCollapse}
              title="ALCO Product Forge (Klik untuk perluas sidebar)"
            >
              <Flame className="w-5 h-5 text-[#F59E0B]" />
            </div>
          </div>
        )}

        {!isCollapsed && (
          <button
            onClick={onToggleCollapse}
            className="p-1.5 rounded-lg text-[var(--text3)] hover:text-[var(--text)] hover:bg-[var(--surface2)] transition-colors"
            title="Ciutkan Sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Navigation & Sections Container */}
      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-5 no-scrollbar">
        
        {/* Collapse toggle when collapsed */}
        {isCollapsed && (
          <div className="flex justify-center pb-2 border-b border-[var(--border)]">
            <button
              onClick={onToggleCollapse}
              className="p-2 rounded-lg text-[var(--text3)] hover:text-[var(--text)] hover:bg-[var(--surface2)] transition-colors"
              title="Perluas Sidebar"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 2. MAIN / WORKSPACE */}
        <div>
          {!isCollapsed && (
            <div className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
              Main / Workspace
            </div>
          )}
          <nav className="space-y-1">
            {/* Brand Intelligence */}
            <button
              onClick={() => setActiveTab('brand-intelligence')}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all group ${
                activeTab === 'brand-intelligence'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)]'
              }`}
              title="Brand Intelligence"
            >
              <Sparkles className={`w-4 h-4 shrink-0 ${activeTab === 'brand-intelligence' ? 'text-white' : 'text-[#2563EB]'}`} />
              {!isCollapsed && <span className="truncate">Brand Intelligence</span>}
            </button>

            {/* Product Generator */}
            <button
              onClick={() => setActiveTab('product-generator')}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all group ${
                activeTab === 'product-generator'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)]'
              }`}
              title="Product Generator"
            >
              <Layers className={`w-4 h-4 shrink-0 ${activeTab === 'product-generator' ? 'text-white' : 'text-[#2563EB]'}`} />
              {!isCollapsed && <span className="truncate">Product Generator</span>}
            </button>

            {/* Product Family */}
            <button
              onClick={() => setActiveTab('product-family')}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all group ${
                activeTab === 'product-family'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)]'
              }`}
              title="Product Family"
            >
              <GitBranch className={`w-4 h-4 shrink-0 ${activeTab === 'product-family' ? 'text-white' : 'text-[#2563EB]'}`} />
              {!isCollapsed && <span className="truncate">Product Family</span>}
            </button>

            {/* Product Library */}
            <button
              onClick={() => setActiveTab('product-library')}
              className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold transition-all group ${
                activeTab === 'product-library'
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)]'
              }`}
              title="Product Library"
            >
              <BookOpen className={`w-4 h-4 shrink-0 ${activeTab === 'product-library' ? 'text-white' : 'text-[#2563EB]'}`} />
              {!isCollapsed && (
                <div className="flex items-center justify-between w-full overflow-hidden">
                  <span className="truncate">Product Library</span>
                </div>
              )}
            </button>
          </nav>
        </div>

        {/* 3. WORKFLOW / CONTEXT */}
        <div>
          {!isCollapsed ? (
            <div className="px-2 mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
                Workflow / Project
              </span>
              <button
                onClick={onOpenNewProject}
                className="p-1 rounded hover:bg-[var(--surface2)] text-[var(--text3)] hover:text-[var(--text)]"
                title="Project Baru"
              >
                <FolderPlus className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="h-[1px] bg-[var(--border)] mx-2" />
          )}

          {!isCollapsed ? (
            <div className="space-y-3">
              <div className="p-2 rounded-xl bg-[var(--surface2)] border border-[var(--border)] space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text3)] font-medium truncate">Project Aktif:</span>
                  <span className="text-[9px] font-bold text-[#10B981] bg-[#10B981]/10 px-1.5 py-0.5 rounded">Aktif</span>
                </div>
                
                <select
                  value={activeProject?.id || ''}
                  disabled={isProductionBusy}
                  onChange={(e) => onSelectProject(e.target.value)}
                  className="w-full bg-[var(--surface)] text-[var(--text)] text-xs font-semibold rounded-lg px-2 py-1.5 border border-[var(--border)] focus:outline-none focus:ring-1 focus:ring-[#2563EB] truncate cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {activeRevision && productionProgress && (
                <div className="p-2.5 rounded-xl bg-[var(--surface2)] border border-[var(--border)] space-y-3">
                  {/* Overall Production Progress */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text2)] truncate">
                        Rencana Produksi
                      </span>
                      <span className="text-[10px] font-bold text-[#2563EB] shrink-0">
                        {productionProgress.ready}/{productionProgress.total} Siap
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--surface3)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#10B981] transition-all duration-300"
                        style={{ width: `${productionProgress.percent}%` }}
                      />
                    </div>
                  </div>

                  {/* Grouped Production Items (Produk Utama, Bonus, Order Bump, Upsell) */}
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-0.5">
                    {productionGroups.map(group => (
                      <div key={group.role} className="space-y-1">
                        <div className="px-1 text-[9px] font-bold uppercase tracking-wider text-[var(--text3)]">
                          {group.label}
                        </div>
                        <div className="space-y-1">
                          {group.items.map(({ item }) => {
                            const work = activeRevision.items[item.itemId];
                            const status = work?.status ?? 'pending';
                            const isActive =
                              activeTab === 'product-generator' &&
                              activeProductionItemId === item.itemId;
                            const statusColor =
                              status === 'ready'
                                ? 'text-[#10B981]'
                                : status === 'needs_review'
                                ? 'text-[#D97706] dark:text-[#FBBF24]'
                                : status === 'in_progress'
                                ? 'text-[#2563EB]'
                                : 'text-[var(--text3)]';

                            return (
                              <button
                                key={item.itemId}
                                type="button"
                                disabled={isProductionBusy}
                                onClick={() => onSelectProductionItem?.(item.itemId)}
                                title={`${item.title} — ${STATUS_LABELS[status]}`}
                                className={`w-full text-left px-2 py-1.5 rounded-lg border transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                  isActive
                                    ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-xs'
                                    : 'bg-[var(--surface)] border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]'
                                }`}
                              >
                                <div className="flex items-start gap-1.5">
                                  <span className={`mt-0.5 shrink-0 ${isActive ? 'text-white' : statusColor}`}>
                                    {status === 'ready' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : status === 'needs_review' ? (
                                      <AlertCircle className="w-3.5 h-3.5" />
                                    ) : status === 'in_progress' ? (
                                      <CircleDot className="w-3.5 h-3.5" />
                                    ) : (
                                      <Clock className="w-3.5 h-3.5" />
                                    )}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className={`text-[11px] font-semibold leading-snug truncate ${
                                      isActive ? 'text-white' : 'text-[var(--text)]'
                                    }`}>
                                      {item.title}
                                    </p>
                                    <p className={`text-[9px] font-medium truncate ${
                                      isActive ? 'text-white/85' : statusColor
                                    }`}>
                                      {STATUS_LABELS[status]}
                                      {work?.fulfillment === 'external'
                                        ? ' · Eksternal'
                                        : work?.fulfillment === 'existing_apf'
                                        ? ' · Produk Existing'
                                        : ''}
                                    </p>
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <div 
                className="w-8 h-8 rounded-lg bg-[var(--surface2)] border border-[var(--border)] flex items-center justify-center text-[var(--text2)] cursor-pointer"
                title={`Project Aktif: ${activeProject?.name || 'Pilih Project'}`}
              >
                <span className="text-[10px] font-bold">
                  {activeProject?.name ? activeProject.name.slice(0, 2).toUpperCase() : 'PR'}
                </span>
              </div>
              {productionProgress && (
                <span
                  className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent3)] text-[var(--accent)]"
                  title={`Rencana Produksi: ${productionProgress.ready}/${productionProgress.total} Siap`}
                >
                  {productionProgress.ready}/{productionProgress.total}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 4. ALCO ECOSYSTEM */}
        <div>
          {!isCollapsed && (
            <div className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text3)]">
              ALCO Ecosystem
            </div>
          )}
          <nav className="space-y-1">
            {/* Creative System Blueprint Handoff */}
            <button
              onClick={onOpenImportModal}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)] transition-all"
              title="Impor JSON"
            >
              <Share2 className="w-4 h-4 shrink-0 text-[#2563EB]" />
              {!isCollapsed && <span className="truncate">Impor JSON</span>}
            </button>

            {/* Lisensi ALCO */}
            <button
              onClick={onOpenLicenseModal}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)] transition-all"
              title="Lisensi ALCO Standard v2.4"
            >
              {activeLicense ? (
                <ShieldCheck className="w-4 h-4 shrink-0 text-[#10B981]" />
              ) : (
                <Key className="w-4 h-4 shrink-0 text-[#D4A017]" />
              )}
              {!isCollapsed && (
                <div className="flex items-center justify-between w-full overflow-hidden">
                  <span className="truncate">Lisensi ALCO</span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full uppercase ${
                    activeLicense 
                      ? 'bg-[#10B981]/15 text-[#10B981]' 
                      : 'bg-[#D4A017]/15 text-[#D4A017]'
                  }`}>
                    {activeLicense ? activeLicense.plan : 'Aktivasi'}
                  </span>
                </div>
              )}
            </button>
            
            {/* AI & Settings */}
            <button
              onClick={onOpenApiSetup}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-xs font-semibold text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)] transition-all"
              title="Konfigurasi AI Gemini"
            >
              <Cpu className={`w-4 h-4 shrink-0 ${hasApiKey ? 'text-[#10B981]' : 'text-[var(--text3)]'}`} />
              {!isCollapsed && (
                <div className="flex items-center justify-between w-full overflow-hidden">
                  <span className="truncate">Pengaturan AI</span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded-full ${
                    hasApiKey 
                      ? 'bg-[#10B981]/15 text-[#10B981]' 
                      : 'bg-[var(--surface2)] text-[var(--text3)]'
                  }`}>
                    {hasApiKey ? 'Aktif' : 'Setup'}
                  </span>
                </div>
              )}
            </button>
          </nav>
        </div>

      </div>

      {/* Footer / System Status */}
      <div className="p-3 border-t border-[var(--border)] bg-[var(--surface2)]/50">
        {!isCollapsed ? (
          <div className="flex items-center justify-between text-[11px] text-[var(--text3)]">
            <span className="font-mono text-[10px]">App ID: {ALCO_APP_ID}</span>
            <span className="text-[10px] font-semibold text-[#2563EB]">Ecosystem v2.4</span>
          </div>
        ) : (
          <div className="flex justify-center" title="Aladzan Corpora Ecosystem">
            <span className="text-[10px] font-bold text-[#2563EB]">AC</span>
          </div>
        )}
      </div>
    </aside>
  );
};
