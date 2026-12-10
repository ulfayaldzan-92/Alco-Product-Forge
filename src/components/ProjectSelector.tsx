/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  Upload,
  Download,
  Trash2,
  FolderOpen,
  Sparkles,
  Check,
  AlertCircle,
  Layers,
  Copy,
  Settings
} from 'lucide-react';
import { Project, Product, BrandIntelligence } from '../types';
import { desktopDatabase, makeBackup, parseBackup } from '../lib/forgeBackup';
import type { OfferPreview } from '../lib/offerHandoff';
import type { PlanPreview } from '../lib/productionWorkspace';
import { readImportJson } from '../lib/jsonImport';

function normalizeLegacyBrand(parsed: any, biSource: any): BrandIntelligence {
  // Complex ALCO Brand Intelligence mapping
  const brandId = biSource.brandIdentity || {};
  const audience = biSource.audience || {};
  const firstOffer = Array.isArray(biSource.offers) && biSource.offers.length > 0 ? biSource.offers[0] : null;
  const toneVoice = biSource.messaging?.toneOfVoice || {};

  const projName = parsed.name || biSource.projectInfo?.projectName || brandId.brandName || 'IMPORT PROJECT';
  const brandName = brandId.brandName || biSource.brand_name || projName;
  const nicheStr = brandId.niche || brandId.industry || biSource.niche || '';
  const targetAudStr = audience.primaryAudience || audience.secondaryAudience || parsed.audienceData?.selectedOption?.persona_name || biSource.target_audience || '';

  let pps: string[] = [];
  if (Array.isArray(audience.painPoints) && audience.painPoints.length > 0) {
    pps = audience.painPoints;
  } else if (Array.isArray(audience.frustrations) && audience.frustrations.length > 0) {
    pps = audience.frustrations;
  } else if (Array.isArray(biSource.pain_points) && biSource.pain_points.length > 0) {
    pps = biSource.pain_points;
  } else if (typeof audience.painPoints === 'string' && audience.painPoints) {
    pps = [audience.painPoints];
  } else {
    pps = [];
  }

  let goalsList: string[] = [];
  const optDesires = parsed.audienceData?.selectedOption?.emotional_triggers || [];
  if (Array.isArray(audience.desires) && audience.desires.length > 0) {
    goalsList = audience.desires;
  } else if (Array.isArray(biSource.goals) && biSource.goals.length > 0) {
    goalsList = biSource.goals;
  } else if (optDesires.length > 0) {
    goalsList = optDesires;
  } else if (brandId.mission) {
    goalsList = [brandId.mission];
  } else {
    goalsList = [];
  }

  let uspList: string[] = [];
  if (brandId.usp) {
    uspList = [brandId.usp];
  } else if (Array.isArray(biSource.usp) && biSource.usp.length > 0) {
    uspList = biSource.usp;
  } else if (Array.isArray(brandId.brandValues)) {
    uspList = brandId.brandValues;
  }

  let offerStr = '';
  if (firstOffer) {
    const mainOf = firstOffer.main_offer || '';
    const pricing = firstOffer.pricing_strategy || '';
    const bonuses = Array.isArray(firstOffer.bonuses) ? firstOffer.bonuses.join(', ') : '';
    offerStr = `${mainOf} (${pricing})${bonuses ? ' + Bonus: ' + bonuses : ''}`;
  } else {
    offerStr = biSource.offer || '';
  }

  const bi: BrandIntelligence = {
    project_name: projName,
    brand_name: brandName,
    niche: nicheStr,
    target_audience: targetAudStr,
    pain_points: pps.length > 0 ? pps : ['Mengalami hambatan operasional', 'Biaya agensi yang mahal'],
    goals: goalsList.length > 0 ? goalsList : ['Menyederhanakan alur kerja brand', 'Mencapai kemakmuran finansial'],
    usp: uspList.length > 0 ? uspList : ['Pengintegrasian sistem satu atap otomatis'],
    positioning: brandId.positioning || brandId.subNiche || biSource.positioning || '',
    tone_of_voice: toneVoice.tone ? (`${toneVoice.tone}${toneVoice.style ? ' - ' + toneVoice.style : ''}`) : (biSource.tone_of_voice || 'Direct & professional'),
    offer: offerStr || 'Akses instan produk Forge Ecosystem'
  };
  return bi;
}

interface ProjectSelectorProps {
  projects: Project[];
  products: Product[];
  onImportDatabase: (backup: ReturnType<typeof parseBackup>) => Promise<boolean>;
  selectedProjectId: string | null;
  onSelectProject: (id: string) => void;
  onCreateProject: (name: string, bi?: Partial<BrandIntelligence>) => void;
  onDeleteProject: (id: string) => void;
  onImportProjects: (imported: Project[]) => void;
  onPreviewOffer: (preview: OfferPreview) => void;
  onPreviewPlan: (preview: PlanPreview) => void;
  showImportModal: boolean;
  setShowImportModal: (open: boolean) => void;
  isProductionBusy?: boolean;
}

export const ProjectSelector: React.FC<ProjectSelectorProps> = ({
  projects,
  products,
  onImportDatabase,
  selectedProjectId,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onImportProjects,
  onPreviewOffer,
  onPreviewPlan,
  showImportModal,
  setShowImportModal,
  isProductionBusy = false,
}) => {
  const [newProjectName, setNewProjectName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importError, setImportError] = useState('');
  const [isRestoring, setIsRestoring] = useState(false);
  const [copiedNotification, setCopiedNotification] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const activeProject = projects.find(p => p.id === selectedProjectId);

  const handleFileImport = (file: File) => {
    if (file.size > 128 * 1024 * 1024) {
      setImportError('File backup melebihi batas 128 MiB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      setImportJson(text);
      setImportError('');
    };
    reader.onerror = () => {
      setImportError('Gagal membaca file tersebut.');
    };
    reader.readAsText(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileImport(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) handleFileImport(file);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    onCreateProject(newProjectName.trim());
    setNewProjectName('');
    setIsCreating(false);
  };

  const handleExportAll = () => {
    const dataStr = URL.createObjectURL(new Blob([JSON.stringify(makeBackup(projects, products))], { type: "application/json" }));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `ALCO_Product_Forge_Database_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(dataStr), 1000);
  };

  const handleJsonImport = async () => {
    if (isRestoring) return;
    try {
      setIsRestoring(true);
      setImportError('');
      const input = await readImportJson(importJson);
      if (input.kind !== 'local') {
        if (input.kind === 'plan') onPreviewPlan(input.preview);
        else onPreviewOffer(input.preview);
        setShowImportModal(false);
        setImportJson('');
        setImportError('');
        return;
      }
      const parsed = input.value;
      if (!parsed || typeof parsed !== 'object') throw new Error('JSON harus berisi objek atau daftar proyek.');
      if (('schemaVersion' in parsed || 'appId' in parsed) &&
          ('projects' in parsed || 'products' in parsed)) {
        if (!await onImportDatabase(parseBackup(parsed))) return;
        setShowImportModal(false);
        setImportJson('');
        setImportError('');
        return;
      }
      
      // Resolve BI data container
      const biSource = parsed.brandIntelligence ? parsed.brandIntelligence : (parsed.brandIdentity ? parsed : null);
      
      // Check if it is a single Brand Intelligence JSON or Projects Array
      if (Array.isArray(parsed)) {
        // Validate array of projects
        const validated: Project[] = parsed.map(project => {
          if (!project || typeof project.id !== 'string' || !project.id.trim() ||
              typeof project.name !== 'string' || !project.name.trim() ||
              !project.brandIntelligence || typeof project.brandIntelligence !== 'object' ||
              Array.isArray(project.brandIntelligence)) {
            throw new Error('Array mengandung proyek dengan format tidak valid.');
          }
          const source = project.brandIntelligence;
          return {
            ...project,
            createdAt: Number.isFinite(project.createdAt) ? project.createdAt : Date.now(),
            updatedAt: Number.isFinite(project.updatedAt) ? project.updatedAt : Date.now(),
            brandIntelligence: typeof source.brand_name === 'string' ? source : normalizeLegacyBrand(project, source),
          };
        });
        if (validated.length === 0) {
          throw new Error("JSON array tidak memiliki data format Project yang valid.");
        }
        onImportProjects(validated);
        setShowImportModal(false);
        setImportJson('');
        setImportError('');
      } else if (biSource) {
        const bi = normalizeLegacyBrand(parsed, biSource);
        onCreateProject(bi.project_name, bi);
        setShowImportModal(false);
        setImportJson('');
        setImportError('');
      } else if (parsed.brand_name || parsed.project_name || parsed.niche) {
        // Single Brand Intelligence JSON
        const bi: BrandIntelligence = {
          project_name: parsed.project_name || parsed.brand_name || 'Imported Project',
          brand_name: parsed.brand_name || 'Imported Brand',
          niche: parsed.niche || '',
          target_audience: parsed.target_audience || '',
          pain_points: Array.isArray(parsed.pain_points) ? parsed.pain_points : [],
          goals: Array.isArray(parsed.goals) ? parsed.goals : [],
          usp: Array.isArray(parsed.usp) ? parsed.usp : [],
          positioning: parsed.positioning || '',
          tone_of_voice: parsed.tone_of_voice || '',
          offer: parsed.offer || ''
        };
        onCreateProject(bi.project_name, bi);
        setShowImportModal(false);
        setImportJson('');
        setImportError('');
      } else {
        throw new Error("Format JSON tidak dikenali. Pastikan memiliki field brandIntelligence, brandIdentity, brand_name, atau berupa Projects Array.");
      }
    } catch (err: any) {
      setImportError(err.message || 'Gagal membaca JSON. Pastikan format valid.');
    } finally {
      setIsRestoring(false);
    }
  };

  const sampleJson = {
    project_name: "ALADZAN CORPORA",
    brand_name: "ALCO Corporate System",
    niche: "AI-Powered Enterprise Solutions",
    target_audience: "Modern Entrepreneurs & Scale-Up Founders",
    pain_points: [
      "Overwhelming complexity in manual operations.",
      "High cost of custom agency software."
    ],
    goals: [
      "Achieve seamless workflow automation."
    ],
    usp: [
      "No translate layer maps directly from Brand Intelligence to SaaS."
    ],
    positioning: "The Automated Command Center for Sovereign Business Architectures.",
    tone_of_voice: "Direct, visionary, authoritative.",
    offer: "Synergistic Membership and Continuous Forge pipeline access."
  };

  const handleCopySample = () => {
    navigator.clipboard.writeText(JSON.stringify(sampleJson, null, 2));
    setCopiedNotification(true);
    setTimeout(() => setCopiedNotification(false), 2000);
  };

  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] mb-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        
        {/* Left: Project Selector dropdown & Active display */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 bg-[var(--accent3)] rounded-lg flex items-center justify-center text-[var(--accent)] border border-[var(--border)]">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-[var(--text3)] font-bold">Active Project Ecosystem</p>
              <h2 className="text-lg font-bold font-display tracking-tight text-[var(--text)]">
                {activeProject?.name || 'Pilih Project Anda'}
              </h2>
            </div>
          </div>

          <div className="relative mt-1 sm:mt-0">
            <select
              value={selectedProjectId || ''}
              disabled={isProductionBusy}
              onChange={(e) => onSelectProject(e.target.value)}
              className="bg-[var(--surface2)] text-[var(--text)] text-sm font-medium border border-[var(--border)] rounded-xl py-2 px-3 pr-8 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <option value="" disabled>-- Pilih Project --</option>
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  📁 {proj.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsCreating(true)}
            disabled={isProductionBusy}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#2563EB] text-white hover:bg-[#1D4ED8] disabled:opacity-50 rounded-xl transition-all shadow-sm cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5" />
            Project Baru
          </button>

          <button
            onClick={() => setShowImportModal(true)}
            disabled={isProductionBusy}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] disabled:opacity-50 border border-[var(--border)] rounded-xl transition-all cursor-pointer disabled:cursor-not-allowed"
          >
            <Upload className="w-3.5 h-3.5 text-[var(--accent)]" />
            Impor JSON
          </button>

          {!desktopDatabase && <button
            onClick={handleExportAll}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-xl transition-all"
            title="Export semua data project saat ini"
          >
            <Download className="w-3.5 h-3.5 text-[var(--success)]" />
            Backup Database
          </button>}

          {activeProject && projects.length > 1 && (
            <button
              disabled={isProductionBusy}
              onClick={() => {
                if (confirm(`Yakin ingin menghapus seluruh data project "${activeProject.name}"?`)) {
                  onDeleteProject(activeProject.id);
                }
              }}
              className="p-2 text-[var(--error)] hover:bg-[var(--surface2)] disabled:opacity-50 rounded-xl transition-all border border-transparent hover:border-[var(--border)] cursor-pointer disabled:cursor-not-allowed"
              title="Hapus project saat ini"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive Project Creator Modal / Inline Form */}
      <AnimatePresence>
        {isCreating && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden mt-4 pt-4 border-t border-[var(--border)]"
          >
            <form onSubmit={handleCreate} className="flex gap-2 max-w-md">
              <input
                type="text"
                placeholder="Nama Project Baru (misal: RUMAFIX)"
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value.toUpperCase())}
                className="flex-1 bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                autoFocus
              />
              <button
                type="submit"
                className="px-4 py-2 bg-[var(--accent)] text-white text-xs font-bold rounded-xl hover:opacity-90 transition-all"
              >
                Buat
              </button>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 py-2 bg-[var(--surface2)] text-[var(--text2)] text-xs font-semibold rounded-xl hover:bg-[var(--surface3)] transition-all"
              >
                Batal
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* JSON Import Modal */}
      <AnimatePresence>
        {showImportModal && (
          <div className="fixed inset-0 z-[250] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] rounded-2xl max-w-lg w-full p-6 shadow-2xl flex flex-col max-h-[85vh]"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5 text-lg font-bold font-display">
                  <Upload className="w-5 h-5 text-[var(--accent)]" />
                  <span>Impor JSON</span>
                </div>
                <button
                  disabled={isRestoring}
                  onClick={() => {
                    setShowImportModal(false);
                    setImportJson('');
                    setImportError('');
                  }}
                  className="text-sm font-semibold text-[var(--text3)] hover:text-[var(--text)]"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-[var(--text2)] leading-relaxed mb-4">
                Pilih Production Plan, Offer atau Brand Intelligence dari ACS, atau backup APF. Anda juga dapat menempelkan JSON.
              </p>

              <div className="flex-1 flex flex-col gap-3 min-h-0 mb-4 overflow-y-auto pr-1">
                
                {/* Drag and Drop Zone */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-xl p-6 text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-2 relative ${
                    isDragging
                      ? 'border-[var(--accent)] bg-[var(--accent3)]'
                      : 'border-[var(--border)] bg-[var(--surface2)] hover:border-[var(--accent)]'
                  }`}
                >
                  <input
                    type="file"
                    id="bi-file-input"
                    accept=".json,application/json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <Upload className="w-8 h-8 text-[var(--accent)] mb-1" />
                  <button type="button" disabled={isRestoring}
                    onClick={() => document.getElementById('bi-file-input')?.click()}
                    className="cursor-pointer rounded-lg px-2 py-1 text-xs font-bold text-[var(--text)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
                    {isDragging ? "Lepaskan file di sini..." : "Pilih File JSON / Seret & Lepas Di Sini"}
                  </button>
                </div>

                <div className="text-center text-[10px] uppercase font-bold tracking-widest text-[var(--text3)] my-1">
                  — ATAU TEMPEL MANUAL —
                </div>

                <textarea
                  placeholder='Tempel format JSON di sini... (Contoh: { "brand_name": "My Brand", "niche": "Psychology" })'
                  value={importJson}
                  onChange={(e) => setImportJson(e.target.value)}
                  className="w-full h-32 max-h-48 bg-[var(--surface2)] border border-[var(--border)] rounded-xl p-3 text-xs font-mono text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)] resize-none"
                />

                {importError && (
                  <div className="flex items-start gap-1 p-2 border border-[var(--error)]/30 bg-[var(--error)]/5 text-[var(--error)] text-xs rounded-lg">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{importError}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={handleCopySample}
                  className="flex items-center gap-1 text-[11px] font-bold text-[var(--accent)] hover:underline"
                >
                  <Copy className="w-3 h-3" />
                  {copiedNotification ? "Tersalin!" : "Salin Contoh Format JSON"}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    disabled={isRestoring}
                    onClick={() => {
                      setShowImportModal(false);
                      setImportJson('');
                      setImportError('');
                    }}
                    className="px-4 py-2 bg-[var(--surface2)] text-[var(--text2)] text-xs font-semibold rounded-xl hover:bg-[var(--surface3)] transition-all"
                  >
                    Batal
                  </button>
                  <button
                    onClick={handleJsonImport}
                    disabled={isRestoring || !importJson.trim()}
                    className="px-4 py-2 bg-[var(--accent)] disabled:bg-[var(--border)] text-white text-xs font-bold rounded-xl hover:opacity-90 transition-all flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Proses Import
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
