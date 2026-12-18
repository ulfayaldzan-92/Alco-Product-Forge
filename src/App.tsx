import type { ContentApproval } from './lib/contentQuality';
import { editorialKitKey } from './lib/editorialBrandKit';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  Layers, 
  Palette, 
  Moon, 
  Sun, 
  FileText, 
  Lightbulb, 
  Zap, 
  FolderOpen, 
  GitBranch,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  BookOpen,
  Settings,
  Key,
  PanelLeftClose,
  PanelLeftOpen,
  Plus
} from 'lucide-react';

import { Project, BrandIntelligence, Product, AppState, ProductType } from './types';
import { INITIAL_PROJECTS } from './data/initialData';
import { Sidebar } from './components/Sidebar';
import { desktopDatabase, makeBackup, mergeDatabase, restoreWebDatabase, type ForgeBackup } from './lib/forgeBackup';
import { executeDesktopProductSave, type DesktopProductOutputSaver } from './lib/desktopProductExport';
import { OfferHandoffReview } from './components/OfferHandoffReview';
import { readOfferHandoff, matchOffer, type OfferPreview } from './lib/offerHandoff';
import { ProjectSelector } from './components/ProjectSelector';
import { LocalBackupPanel } from './components/LocalBackupPanel';
import { BrandIntelligencePanel } from './components/BrandIntelligencePanel';
import { ProductGenerator } from './components/ProductGenerator';
import { PlanReviewModal } from './components/PlanReviewModal';
import { ProductionSummaryBar } from './components/ProductionSummaryBar';
import { ProductionReportModal } from './components/ProductionReportModal';
import {
  assignProductionFormat,
  confirmResult,
  fulfillmentDecision,
  matchPlan,
  productForItem,
  startProduction,
  startReplacement,
  updateWorkItem,
  type CommitProduction,
  type Decision,
  type PlanPreview,
} from './lib/productionWorkspace';
import { findNextProductionItem, groupProductionItems } from './lib/productionUi';
import { invariant, canonical } from './lib/productionWire';
import { ProductFamilyGenerator } from './components/ProductFamilyGenerator';
import { ProductLibrary } from './components/ProductLibrary';
import { applyEditorialIllustrationUpdate } from './lib/editorialIllustration';
import { AlcoLicenseModal } from './components/AlcoLicenseModal';
import { 
  getDeviceId, 
  loadPersistentLicense, 
  verifyLicenseCode, 
  LicensePayload 
} from './lib/alcoLicense';

const TAB_METAS: Record<string, { title: string; subtitle: string }> = {
  'brand-intelligence': {
    title: 'Brand Intelligence',
    subtitle: 'Formulasi Pondasi & Strategi Brand'
  },
  'product-generator': {
    title: 'Product Generator',
    subtitle: 'Manufaktur Produk Digital & E-book'
  },
  'product-family': {
    title: 'Product Family',
    subtitle: 'Pemetaan Ekosistem 6 Produk Turunan'
  },
  'product-library': {
    title: 'Product Library',
    subtitle: 'Katalog & Arsip Produk Digital Siap Rilis'
  }
};

// ============================================================
// CALMING RATE-LIMIT SENSOR & DELAY SYSTEM
// Keeps queries paced perfectly on high-density AI generation
// ============================================================

const CALMING_MESSAGES = [
  "✨ ALCO AI sedang berpikir mendalam... tunggu sebentar ya~",
  "🌿 Sedang menyempurnakan setiap kata untuk brand Anda...",
  "💡 Meracik formulasi ide-ide terbaik, hampir selesai!",
  "📚 Menyusun konten berbobot tinggi dengan penuh cinta...",
  "🎨 Sistem sedang memoles detail akhir produk digital Anda...",
  "🌸 Sabar ya, hasil cetakan terbaik butuh waktu~",
  "⚡ Proses berjalan lancar, tinggal selangkah lagi!",
  "🔮 AI bekerja keras untuk hasil yang sempurna...",
  "🏆 Konten premium butuh proses premium, hampir siap!",
  "🌟 Setiap detik menciptakan kualitas yang lebih baik...",
];

interface CountdownOverlayProps {
  seconds: number;
  message: string;
  onComplete: () => void;
}

const CountdownOverlay: React.FC<CountdownOverlayProps> = ({ seconds, message, onComplete }) => {
  const [remaining, setRemaining] = useState(seconds);
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    if (remaining <= 0) {
      onComplete();
      return;
    }
    const timer = setTimeout(() => {
      setRemaining(r => r - 1);
      if (remaining % 4 === 0) {
        setMsgIndex(m => (m + 1) % CALMING_MESSAGES.length);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [remaining, onComplete]);

  const progress = ((seconds - remaining) / seconds) * 100;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-3xl p-10 max-w-sm w-full mx-4 shadow-2xl text-center">
        <div className="relative w-28 h-28 mx-auto mb-6">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="42" fill="none" stroke="var(--surface3)" strokeWidth="8" />
            <circle
              cx="50" cy="50" r="42" fill="none"
              stroke="var(--accent)" strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${2 * Math.PI * 42}`}
              strokeDashoffset={`${2 * Math.PI * 42 * (1 - progress / 100)}`}
              style={{ transition: 'stroke-dashoffset 1s linear' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold text-[var(--accent)]">{remaining}</span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--text3)]">detik</span>
          </div>
        </div>
        <p className="text-sm font-semibold text-[var(--text)] leading-relaxed mb-3">{message}</p>
        <p className="text-[11px] text-[var(--text3)] italic">{CALMING_MESSAGES[msgIndex]}</p>
        <div className="mt-6 h-1.5 bg-[var(--surface3)] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[var(--accent)] to-[var(--gold)] rounded-full"
            style={{ width: `${progress}%`, transition: 'width 1s linear' }}
          />
        </div>
      </div>
    </div>
  );
};

export default function App() {
  // DB States
  const [projects, setProjects] = useState<Project[]>(INITIAL_PROJECTS);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>('aladzan-corpora');
  const [products, setProducts] = useState<Product[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [retryStorage, setRetryStorage] = useState(0);
  const savedDesktopState = React.useRef('');
  const pendingDesktopWrites = React.useRef(0);
  const pendingDesktopSavePromise = React.useRef<Promise<void>>(Promise.resolve());
  const projectOutputBusy = React.useRef(false);
  const [lastVerifiedDesktopState, setLastVerifiedDesktopState] = useState('');
  const [restoringDesktop, setRestoringDesktop] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<{ projectId: string; revisionId: string; itemId: string } | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const productionBusy = React.useRef(false);
  const latestProductionState = React.useRef({ projects, products, restoringDesktop });
  latestProductionState.current = { projects, products, restoringDesktop };
  const commitProduction: CommitProduction = async prepare => {
    const state = latestProductionState.current;
    invariant(!state.restoringDesktop && !productionBusy.current && !pendingDesktopWrites.current,
      "Tunggu penyimpanan workspace selesai.");
    productionBusy.current = true;
    setRestoringDesktop(true);
    try {
      const before = makeBackup(state.projects, state.products);
      if (desktopDatabase) invariant(savedDesktopState.current === JSON.stringify(before), "Workspace belum tersimpan.");
      const next = await prepare(before);
      invariant(latestProductionState.current.projects === state.projects && latestProductionState.current.products === state.products,
        "Workspace berubah selama operasi. Coba kembali.");
      let saved = next;
      if (desktopDatabase) {
        saved = await desktopDatabase.saveDatabase(next);
        invariant(canonical(saved) === canonical(next), "Readback workspace produksi tidak cocok.");
        savedDesktopState.current = JSON.stringify(saved);
        setLastVerifiedDesktopState(savedDesktopState.current);
      } else {
        restoreWebDatabase(localStorage, next);
        invariant(localStorage.getItem("alco_forge_projects_v2") === JSON.stringify(next.projects) &&
          localStorage.getItem("alco_forge_products_v2") === JSON.stringify(next.products), "Readback workspace produksi tidak cocok.");
      }
      setProjects(saved.projects);
      setProducts(saved.products);
      return saved;
    } finally {
      productionBusy.current = false;
      setRestoringDesktop(false);
    }
  };
  const desktopState = React.useMemo(() => desktopDatabase ? JSON.stringify(makeBackup(projects, products)) : '',
    [projects, products]);
  const [showApiSetup, setShowApiSetup] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);

  // ALCO APP STANDARD v2.2 License States
  const [deviceId, setDeviceId] = useState('');
  const [activeLicense, setActiveLicense] = useState<LicensePayload | null>(null);
  const [showLicenseModal, setShowLicenseModal] = useState(false);

  // Operational state
  const [appState, setAppState] = useState<AppState>({
    theme: 'light',
    selectedProjectId: 'aladzan-corpora',
    activeTab: 'brand-intelligence',
    isGeneratingProduct: false,
    isBuildingEbookIterative: false,
    currentBuildingChapterCount: 0,
    totalChaptersToBuild: 0,
    buildingProgressMessage: '',
    isGeneratingAudio: false,
    isGeneratingVideo: false,
    isGeneratingImages: false,
    isGeneratingMarketingKit: false,
    isDownloadingPDF: false,
    lastApiCallTime: 0,
    notification: null,
    countdownData: null
  });

  // Prefilling configurations for triggering transitions between tabs
  const [offerPreview, setOfferPreview] = useState<OfferPreview | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);
  const [planReview, setPlanReview] = useState<{ preview: PlanPreview; choices: Record<string, Decision>; existingItemIds: string[] } | null>(null);
  const [prefilledTitle, setPrefilledTitle] = useState('');
  const [prefilledType, setPrefilledType] = useState<ProductType | undefined>(undefined);

  // ALCO Desktop Standard Sidebar State
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    return localStorage.getItem('alco_sidebar_collapsed') === 'true';
  });

  const handleToggleSidebar = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('alco_sidebar_collapsed', String(next));
      return next;
    });
  };

  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [newProjectNameInput, setNewProjectNameInput] = useState('');

  const handleQuickCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectNameInput.trim()) return;
    handleCreateProject(newProjectNameInput.trim());
    setNewProjectNameInput('');
    setShowNewProjectModal(false);
  };

  // Load from database (localStorage)
  useEffect(() => {
    let cancelled = false;
    if (desktopDatabase) {
      desktopDatabase.loadDatabase().then(data => {
        if (cancelled) return;
        const initial = data ?? makeBackup(INITIAL_PROJECTS, []);
        savedDesktopState.current = data ? JSON.stringify(data) : '';
        setLastVerifiedDesktopState(savedDesktopState.current);
        setProjects(initial.projects);
        setProducts(initial.products);
        setIsHydrated(true);
      }).catch(error => {
        if (!cancelled) setStorageError(String(error.message || error));
      });
    } else {
      const savedProjects = localStorage.getItem('alco_forge_projects_v2');
      if (savedProjects) {
        try {
          setProjects(JSON.parse(savedProjects));
        } catch (e) {
          console.error('Failed to load projects from DB', e);
        }
      }

      const savedProducts = localStorage.getItem('alco_forge_products_v2');
      if (savedProducts) {
        try {
          setProducts(JSON.parse(savedProducts));
        } catch (e) {
          console.error('Failed to load products from DB', e);
        }
      }
      setIsHydrated(true);
    }

    const savedTheme = localStorage.getItem('alco_theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      setAppState(prev => ({ ...prev, theme: savedTheme }));
    }
    const savedApiKey = localStorage.getItem('alco_forge_gemini_api_key') || localStorage.getItem('alco_gemini_api_key');
    setHasApiKey(Boolean(savedApiKey?.trim()));

    // Initialize ALCO Device ID & Persistent License Verification
    const initLicense = async () => {
      try {
        const id = await getDeviceId();
        setDeviceId(id);
        const storedCode = await loadPersistentLicense();
        if (storedCode) {
          const verification = await verifyLicenseCode(storedCode, id);
          if (verification.valid && verification.payload) {
            setActiveLicense(verification.payload);
            console.log('[ALCO License] Valid license activated:', verification.payload.plan);
          } else {
            console.warn('[ALCO License] Stored license invalid or expired:', verification.error);
          }
        }
      } catch (err) {
        console.error('[ALCO License] Error initializing license subsystem:', err);
      }
    };
    initLicense();

    return () => { cancelled = true; };
  }, []);

  // Persist DB Projects
  useEffect(() => {
    if (!isHydrated || desktopDatabase) return;
    localStorage.setItem('alco_forge_projects_v2', JSON.stringify(projects));
  }, [projects, isHydrated]);

  // Persist DB Products
  useEffect(() => {
    if (!isHydrated || desktopDatabase) return;
    localStorage.setItem('alco_forge_products_v2', JSON.stringify(products));
  }, [products, isHydrated]);

  useEffect(() => {
    if (!isHydrated || !desktopDatabase || restoringDesktop) return;
    const data = makeBackup(projects, products);
    const raw = JSON.stringify(data);
    if (pendingDesktopWrites.current === 0 && savedDesktopState.current === raw) {
      setStorageError('');
      return;
    }
    let current = true;
    pendingDesktopWrites.current += 1;
    const writePromise = desktopDatabase.saveDatabase(data).then(() => {
      savedDesktopState.current = raw;
      setLastVerifiedDesktopState(raw);
      if (current) setStorageError('');
    }).catch(error => {
      if (current) setStorageError(String(error.message || error));
    }).finally(() => { pendingDesktopWrites.current -= 1; });
    pendingDesktopSavePromise.current = writePromise;
    return () => { current = false; };
  }, [projects, products, isHydrated, retryStorage, restoringDesktop]);

  const restoreDatabase = async (backup: ForgeBackup) => {
    if (productionBusy.current) throw new Error("Tunggu penyimpanan workspace produksi selesai.");
    if (desktopDatabase) throw new Error('Gunakan Restore di panel Backup Lokal untuk file backup.');
    if (!window.confirm('Gabungkan ' + backup.projects.length + ' proyek dan ' +
      backup.products.length + ' produk dari backup?')) return false;
    const merged = mergeDatabase(makeBackup(projects, products), backup);
    restoreWebDatabase(localStorage, merged);
    setProjects(merged.projects);
    setProducts(merged.products);
    return true;
  };

  const restoreLocalBackup = async () => {
    if (!desktopDatabase || productionBusy.current) return false;
    const before = makeBackup(projects, products);
    setRestoringDesktop(true);
    try {
      const restored = await desktopDatabase.restoreBackup(before);
      if (!restored) return false;
      savedDesktopState.current = JSON.stringify(restored);
      setLastVerifiedDesktopState(savedDesktopState.current);
      function addRestoredRows<T extends { id: string }>(current: T[], previous: T[], verified: T[]) {
        const ids = new Set([...previous, ...current].map(row => row.id));
        return [...current, ...verified.filter(row => !ids.has(row.id))];
      }
      setProjects(current => addRestoredRows(current, before.projects, restored.projects));
      setProducts(current => addRestoredRows(current, before.products, restored.products));
      return true;
    } finally {
      setRestoringDesktop(false);
    }
  };

  // Handle active theme changes
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', appState.theme);
    localStorage.setItem('alco_theme', appState.theme);
  }, [appState.theme]);

  const toggleTheme = () => {
    setAppState(prev => ({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' }));
  };

  const showNotification = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setAppState(prev => ({ ...prev, notification: { message, type } }));
    setTimeout(() => {
      setAppState(prev => ({ ...prev, notification: null }));
    }, 4000);
  };

  const saveApiKey = () => {
    const apiKey = apiKeyInput.trim();
    if (!apiKey) {
      showNotification('Tempel API Key Gemini terlebih dahulu.', 'error');
      return;
    }
    localStorage.setItem('alco_forge_gemini_api_key', apiKey);
    setHasApiKey(true);
    setApiKeyInput('');
    setShowApiSetup(false);
    showNotification('AI Product Forge sudah aktif pada perangkat ini.', 'success');
  };

  useEffect(() => {
    if (!isHydrated) return;
    const url = new URL(window.location.href);
    const handoff = url.searchParams.get('handoff');
    if (!handoff) return;
    url.searchParams.delete('handoff');
    url.searchParams.delete('source');
    window.history.replaceState(window.history.state, '', url);
    Promise.resolve().then(() => {
      if (handoff.length > 14 * 1024 * 1024) throw new Error('Handoff melebihi batas 10 MiB.');
      const bytes = Uint8Array.from(atob(handoff), char => char.charCodeAt(0));
      return readOfferHandoff(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    }).then(setOfferPreview).catch(error => showNotification(error.message, 'error'));
  }, [isHydrated]);

  const offerMatch = offerPreview && matchOffer(offerPreview, projects);

  const openOfferProject = (id: string, tab: 'brand-intelligence' | 'product-generator' = 'product-generator') => {
    setSelectedProjectId(id);
    setAppState(previous => ({ ...previous, selectedProjectId: id, activeTab: tab }));
    setOfferPreview(null);
  };

  const reviewImportedPlan = (preview: PlanPreview) => {
    const match = matchPlan(preview, projects);
    setOfferPreview(null);
    if (match.identical && match.project) {
      setPlanReview(null);
      const ws = match.project.productionWorkspace;
      const rev = ws?.revisions[ws.active];
      const firstItem = rev ? groupProductionItems(rev.envelope.payload)[0]?.items[0]?.item : undefined;
      setSelectedItemId(ws && firstItem ? { projectId: match.project.id, revisionId: ws.active, itemId: firstItem.itemId } : null);
      openOfferProject(match.project.id);
      return;
    }
    const previous = match.project?.productionWorkspace;
    const workMap = previous?.revisions[previous.active].items;
    const existingItemIds = preview.envelope.payload.items
      .filter(item => Boolean(workMap?.[item.itemId]))
      .map(item => item.itemId);
    const choices = Object.fromEntries(
      preview.envelope.payload.items.map(item => [
        item.itemId,
        workMap?.[item.itemId]
          ? fulfillmentDecision(workMap[item.itemId])
          : {
              fulfillment: 'produce_apf' as const,
              ...(item.suggestedType ? { productType: item.suggestedType } : {}),
            },
      ]),
    );
    setPlanReview({ preview, choices, existingItemIds });
  };

  const acceptOffer = async (type: ProductType) => {
    if (!offerPreview || !offerMatch) return;
    if (offerMatch.uuidConflict || offerMatch.candidates.length) throw new Error('Proyek sumber atau UUID handoff sudah terhubung.');
    if (restoringDesktop || productionBusy.current || (desktopDatabase && pendingDesktopWrites.current > 0)) {
      throw new Error('Penyimpanan masih berlangsung. Tunggu sebentar lalu coba lagi.');
    }
    const project: Project = {
      ...offerPreview.project,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      offerHandoff: {
        ...(offerPreview.handoffId ? { id: offerPreview.handoffId } : {}),
        ...(offerPreview.checksum ? { checksum: offerPreview.checksum } : {}),
        fingerprint: offerPreview.fingerprint, productType: type,
      },
    };
    const next = makeBackup([project, ...projects], products);
    const expected = JSON.stringify(project);
    if (desktopDatabase) {
      setRestoringDesktop(true);
      try {
        // The existing desktop save reads back the written bytes before resolving.
        const saved = await desktopDatabase.saveDatabase(next);
        if (JSON.stringify(saved.projects.find(candidate => candidate.id === project.id)) !== expected) {
          throw new Error('Metadata handoff belum terverifikasi. Buka ulang aplikasi sebelum mencoba lagi.');
        }
        const raw = JSON.stringify(saved);
        savedDesktopState.current = raw;
        setLastVerifiedDesktopState(raw);
      } finally {
        setRestoringDesktop(false);
      }
    } else {
      const key = 'alco_forge_projects_v2';
      const before = localStorage.getItem(key);
      const raw = JSON.stringify(next.projects);
      localStorage.setItem(key, raw);
      if (localStorage.getItem(key) !== raw) {
        if (before === null) localStorage.removeItem(key);
        else localStorage.setItem(key, before);
        throw new Error('Metadata handoff tidak dapat diverifikasi.');
      }
    }
    setProjects(previous => [project, ...previous]);
    openOfferProject(project.id, 'brand-intelligence');
    showNotification('Offer ACS tersimpan dan terverifikasi.', 'success');
  };

  const waitWithCountdown = (seconds: number, message: string): Promise<void> => {
    return new Promise(resolve => {
      setAppState(prev => ({
        ...prev,
        countdownData: { seconds, message, onComplete: resolve }
      }));
    });
  };

  const updateApiTimestamp = () => {
    setAppState(prev => ({ ...prev, lastApiCallTime: Date.now() }));
  };

  const checkAndApplySmartDelay = async (message = "Sedang menjaga alur kerja...") => {
    const now = Date.now();
    const diff = (now - appState.lastApiCallTime) / 1000;
    // Rate limit cooldown of 20 seconds for stable operations
    if (diff < 20 && appState.lastApiCallTime !== 0) {
      await waitWithCountdown(6, message);
      setAppState(prev => ({ ...prev, countdownData: null }));
    }
  };

  // CRUD Projects operations
  const isProductionBusy =
    appState.isGeneratingProduct ||
    appState.isBuildingEbookIterative ||
    appState.isGeneratingImages ||
    appState.isGeneratingMarketingKit ||
    appState.isGeneratingAudio ||
    appState.isDownloadingPDF ||
    restoringDesktop ||
    productionBusy.current;

  const productionWriteBlocked = () => {
    if (!isProductionBusy) return false;
    showNotification("Tunggu proses generate dan penyimpanan workspace produksi selesai.", "info");
    return true;
  };

  const handleSelectProject = (id: string) => {
    if (productionWriteBlocked()) return;
    setSelectedItemId(null);
    setShowReportModal(false);
    setSelectedProjectId(id);
    showNotification(`Masuk ke area project: ${id.replace(/-/g, ' ').toUpperCase()}`, 'info');
  };

  const handleCreateProject = (name: string, bi?: Partial<BrandIntelligence>) => {
    if (productionWriteBlocked()) return;
    const formattedId = name.toLowerCase().replace(/\s+/g, '-');
    const existing = projects.find(p => p.id === formattedId);
    if (existing) {
      showNotification('Project dengan nama ini sudah ada.', 'error');
      return;
    }

    const defaultBi: BrandIntelligence = {
      project_name: name,
      brand_name: bi?.brand_name || name,
      niche: bi?.niche || '',
      target_audience: bi?.target_audience || '',
      pain_points: bi?.pain_points || [],
      goals: bi?.goals || [],
      usp: bi?.usp || [],
      positioning: bi?.positioning || '',
      tone_of_voice: bi?.tone_of_voice || 'Direct & professional',
      offer: bi?.offer || ''
    };

    const newProj: Project = {
      id: formattedId,
      name: name,
      ecosystemProjectId: crypto.randomUUID(),
      brandIntelligence: defaultBi,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    setProjects(prev => [newProj, ...prev]);
    setSelectedProjectId(formattedId);
    showNotification(`Sukses membuat Project baru: ${name}`, 'success');
  };

  const handleDeleteProject = (id: string) => {
    if (productionWriteBlocked()) return;
    const nextList = projects.filter(p => p.id !== id);
    setProjects(nextList);
    // Delete all linked products as well cascade
    setProducts(prev => prev.filter(p => p.projectId !== id));
    
    if (selectedProjectId === id) {
      setSelectedItemId(null);
      setShowReportModal(false);
      setSelectedProjectId(nextList[0]?.id || null);
    }
    showNotification('Project beserta seluruh produk arsippnya berhasil dihapus.', 'info');
  };

  const handleImportProjects = (imported: Project[]) => {
    if (productionBusy.current) throw new Error("Tunggu penyimpanan workspace produksi selesai.");
    const ids = new Set(projects.map(project => project.id));
    for (const row of imported) {
      if (ids.has(row.id)) throw new Error('ID proyek konflik. Impor dibatalkan tanpa menimpa data.');
      ids.add(row.id);
    }
    setProjects(prev => [...imported, ...prev]);

    if (imported[0]) {
      setSelectedProjectId(imported[0].id);
    }
    showNotification('Database Berhasil Diimport!', 'success');
  };

  const handleUpdateBrandIntelligence = (bi: BrandIntelligence) => {
    if (productionWriteBlocked()) return;
    setProjects(prev => prev.map(p => {
      if (p.id === selectedProjectId) {
        let updated = { ...p, brandIntelligence: bi, updatedAt: Date.now() };
        const ws = p.productionWorkspace;
        if (ws && editorialKitKey(p.brandIntelligence.brand_name,p.brandIntelligence.editorialKit) !== editorialKitKey(bi.brand_name,bi.editorialKit)) {
          for (const [itemId,item] of Object.entries(ws.revisions[ws.active].items)) {
            if (item.status === 'ready' && products.some(product => product.type === 'ebook' && (item.productId === product.id || item.reservedProductId === product.id))) {
              updated = updateWorkItem(updated, ws.active, itemId, current => ({...current,status:'needs_review'}));
            }
          }
        }
        return updated;
      }
      return p;
    }));
  };

  // CRUD Products operations
  const saveEditorialIllustrations = async (before: Product, next: Product): Promise<Product> => {
    const saved = await commitProduction(snapshot => {
      const existing = snapshot.products.find(product => product.id === before.id);
      invariant(existing, 'Produk tidak ditemukan.');
      const updated = applyEditorialIllustrationUpdate(existing, before, next);
      const projects = snapshot.projects.map(project => {
        const ws = project.productionWorkspace;
        if (!ws) return project;
        let result = project;
        for (const [itemId, item] of Object.entries(ws.revisions[ws.active].items)) {
          if (item.status === 'ready' && (item.productId === updated.id || item.reservedProductId === updated.id)) {
            result = updateWorkItem(result, ws.active, itemId, current => ({ ...current, status: 'needs_review' }));
          }
        }
        return result;
      });
      return {...snapshot, projects, products:snapshot.products.map(product => product.id === updated.id ? updated : product)};
    });
    const product = saved.products.find(item => item.id === before.id);
    invariant(product, 'Produk tidak ditemukan setelah penyimpanan.');
    return product;
  };

  const handleSaveProduct = (product: Product) => {
    if (productionBusy.current) throw new Error("Tunggu penyimpanan workspace produksi selesai.");
    setProducts(prev => {
      const filtered = prev.filter(p => p.id !== product.id);
      return [product, ...filtered];
    });
  };

  const handleDeleteProduct = (id: string) => {
    if (productionWriteBlocked()) return;
    setProducts(prev => prev.filter(p => p.id !== id));
    showNotification('Produk berhasil dihapus dari arsip.', 'success');
  };

  // Triggering visual switch transitions from and between tabs
  const handleTriggerParentTab = (tab: 'brand-intelligence' | 'product-generator' | 'product-family' | 'product-library', title?: string, type?: ProductType) => {
    if (productionWriteBlocked()) return;
    setAppState(prev => ({ ...prev, activeTab: tab }));
    if (title) {
      setPrefilledTitle(title);
    }
    if (type) {
      setPrefilledType(type);
    }
  };

  const activeProject = projects.find(p => p.id === selectedProjectId);
  const activeWorkspace = activeProject?.productionWorkspace;
  const activeRevision = activeWorkspace ? activeWorkspace.revisions[activeWorkspace.active] : undefined;

  const selectedWork = (() => {
    if (!activeProject || !activeWorkspace || !activeRevision || !selectedItemId) return null;
    if (selectedItemId.projectId !== activeProject.id || selectedItemId.revisionId !== activeWorkspace.active) {
      return null;
    }
    const item = activeRevision.envelope.payload.items.find(entry => entry.itemId === selectedItemId.itemId);
    const work = activeRevision.items[selectedItemId.itemId];
    if (!item || !work) return null;
    const groups = groupProductionItems(activeRevision.envelope.payload);
    const placements = groups.flatMap(g => g.items).find(g => g.item.itemId === item.itemId)?.placements ?? [];
    const saved = productForItem(activeProject.id, work, products);
    const nextItem = findNextProductionItem(groups, item.itemId, activeRevision.items);
    return {
      projectId: activeProject.id,
      revisionId: activeWorkspace.active,
      item,
      work,
      saved,
      placements: placements.map(p => ({ role: p.role, packageTitle: p.packageTitle, required: p.required })),
      nextItem: nextItem
        ? {
            itemId: nextItem.itemId,
            title: nextItem.title,
            status: activeRevision.items[nextItem.itemId]?.status ?? 'pending',
          }
        : null,
    };
  })();

  const handleSelectProductionItem = (itemId: string) => {
    if (productionWriteBlocked()) return;
    if (!activeProject?.productionWorkspace) return;
    setSelectedItemId({
      projectId: activeProject.id,
      revisionId: activeProject.productionWorkspace.active,
      itemId,
    });
    setAppState(prev => ({ ...prev, activeTab: 'product-generator' }));
  };

  const prepareProductionItem = async (itemId: string, productType: ProductType) => {
    invariant(activeProject?.productionWorkspace, 'Workspace produksi tidak tersedia.');
    const projectId = activeProject.id;
    const revisionId = activeProject.productionWorkspace.active;
    const saved = await commitProduction(async snapshot => {
      const row = snapshot.projects.find(x => x.id === projectId);
      invariant(row?.productionWorkspace?.active === revisionId, 'Revisi produksi sudah berubah.');
      const currentWork = row.productionWorkspace.revisions[revisionId].items[itemId];
      invariant(currentWork, 'Item produksi tidak ditemukan.');
      const withFormat =
        currentWork.productType === productType
          ? currentWork
          : assignProductionFormat(currentWork, productType, snapshot.products, row.id);
      const started =
        withFormat.status === 'in_progress' && withFormat.reservedProductId
          ? withFormat
          : startProduction(withFormat);
      return {
        ...snapshot,
        projects: snapshot.projects.map(x =>
          x.id === row.id ? updateWorkItem(row, revisionId, itemId, () => started) : x
        ),
      };
    });
    const nextWork = saved.projects.find(p => p.id === projectId)!.productionWorkspace!.revisions[revisionId].items[itemId];
    invariant(nextWork.reservedProductId, 'ID produk produksi gagal dibuat.');
    return { productId: nextWork.reservedProductId };
  };

  const confirmProductionItemReady = async (itemId: string, reviewKey?: string, contentApproval?:ContentApproval) => {
    invariant(activeProject?.productionWorkspace, 'Workspace produksi tidak tersedia.');
    const projectId = activeProject.id;
    const revisionId = activeProject.productionWorkspace.active;
    await commitProduction(async snapshot => {
      const row = snapshot.projects.find(x => x.id === projectId);
      invariant(row?.productionWorkspace?.active === revisionId, 'Revisi produksi sudah berubah.');
      const revision = row.productionWorkspace.revisions[revisionId];
      const currentWork = revision.items[itemId];
      const itemMeta = revision.envelope.payload.items.find(item => item.itemId === itemId);
      const confirmed = await confirmResult(row, currentWork, snapshot.products, itemMeta, reviewKey, contentApproval);
      return {
        ...snapshot,
        projects: snapshot.projects.map(x =>
          x.id === row.id ? updateWorkItem(row, revisionId, itemId, () => confirmed) : x
        ),
      };
    });
    showNotification('Item produksi lolos Quality Control dan dikonfirmasi siap!', 'success');
  };

  const startProductionItemReplacement = async (itemId: string) => {
    invariant(activeProject?.productionWorkspace, 'Workspace produksi tidak tersedia.');
    const projectId = activeProject.id;
    const revisionId = activeProject.productionWorkspace.active;
    await commitProduction(async snapshot => {
      const row = snapshot.projects.find(x => x.id === projectId);
      invariant(row?.productionWorkspace?.active === revisionId, 'Revisi produksi sudah berubah.');
      const currentWork = row.productionWorkspace.revisions[revisionId].items[itemId];
      const replaced = startReplacement(currentWork);
      return {
        ...snapshot,
        projects: snapshot.projects.map(x =>
          x.id === row.id ? updateWorkItem(row, revisionId, itemId, () => replaced) : x
        ),
      };
    });
  };

  const saveProductionProduct = async (
    selection: { projectId: string; revisionId: string; item: { itemId: string } },
    product: Product,
  ) => {
    await commitProduction(snapshot => {
      const row = snapshot.projects.find(p => p.id === selection.projectId);
      const workspace = row?.productionWorkspace;
      const work = workspace?.revisions[selection.revisionId]?.items[selection.item.itemId];
      const existing = snapshot.products.find(p => p.id === product.id);
      if (existing) {
        const expectedId = work?.fulfillment === 'produce_apf' ? work.reservedProductId : work?.productId;
        invariant(
          workspace?.active === selection.revisionId &&
            work &&
            expectedId === product.id &&
            (work.fulfillment === 'existing_apf' || work.status === 'in_progress' || work.status === 'needs_review' || work.status === 'ready') &&
            (work.fulfillment !== 'produce_apf' || product.projectId === selection.projectId) &&
            product.type === work.productType &&
            existing.projectId === product.projectId &&
            existing.type === product.type &&
            existing.content === product.content,
          'Produk dengan ID ini sudah tersimpan. Buka hasil yang ada.',
        );
        const nextProjects =
          work.status === 'ready' && row
            ? snapshot.projects.map(p =>
                p.id === row.id
                  ? updateWorkItem(row, selection.revisionId, selection.item.itemId, current => ({
                      ...current,
                      status: 'needs_review',
                    }))
                  : p
              )
            : snapshot.projects;
        return {
          ...snapshot,
          projects: nextProjects,
          products: [product, ...snapshot.products.filter(p => p.id !== product.id)],
        };
      }
      invariant(
        workspace?.active === selection.revisionId &&
          work?.status === 'in_progress' &&
          work.reservedProductId === product.id &&
          product.projectId === selection.projectId &&
          product.type === work.productType,
        'Hasil tidak dapat dikaitkan ke revisi dan item aktif.',
      );
      return { ...snapshot, products: [product, ...snapshot.products.filter(p => p.id !== product.id)] };
    });
  };

  const handleOpenProjectOutput = async (project: Project) => {
    const output = desktopDatabase;
    if (!output?.resolveProjectOutput || projectOutputBusy.current || productionWriteBlocked()) return;
    if (restoringDesktop || pendingDesktopWrites.current || savedDesktopState.current !== JSON.stringify(makeBackup(projects, products))) {
      showNotification('Tunggu hingga penyimpanan proyek terverifikasi.', 'info');
      return;
    }
    projectOutputBusy.current = true;
    setRestoringDesktop(true);
    try {
      let working = makeBackup(projects, products);
      const saveMetadata = async (patch: Pick<Project, 'ecosystemProjectId' | 'projectOutputBinding'>) => {
        const next = makeBackup(working.projects.map(p => p.id === project.id ? { ...p, ...patch } : p), working.products);
        const saved = await output.saveDatabase(next);
        const expected = next.projects.find(p => p.id === project.id);
        if (JSON.stringify(saved.projects.find(p => p.id === project.id)) !== JSON.stringify(expected)) {
          throw new Error('Metadata folder proyek belum terverifikasi.');
        }
        working = saved;
        savedDesktopState.current = JSON.stringify(saved);
        setLastVerifiedDesktopState(savedDesktopState.current);
        setProjects(rows => rows.map(p => p.id === project.id ? { ...p, ...patch } : p));
      };
      if (project.ecosystemProjectId === undefined && project.projectOutputBinding === undefined) {
        if (project.sourceCreativeProjectId) throw new Error('HOLD: Proyek ACS legacy menunggu identitas ekosistem yang terverifikasi.');
        await saveMetadata({ ecosystemProjectId: crypto.randomUUID() });
      }
      const result = await output.resolveProjectOutput(project.id);
      if (result.binding !== project.projectOutputBinding) await saveMetadata({ projectOutputBinding: result.binding });
      showNotification((await output.openProjectOutput(project.id)).location, 'success');
    } catch (error) {
      showNotification(error instanceof Error ? error.message : 'Folder proyek gagal dibuka.', 'error');
    } finally {
      projectOutputBusy.current = false;
      setRestoringDesktop(false);
    }
  };

  const saveDesktopProductOutput: DesktopProductOutputSaver = async (snapshot, payload) => {
    const output = desktopDatabase;
    if (!output?.saveProjectOutputFile) {
      throw new Error('Mekanisme penyimpanan file desktop belum tersedia.');
    }
    if (projectOutputBusy.current || latestProductionState.current.restoringDesktop || productionWriteBlocked()) {
      throw new Error('Tunggu hingga proses penyimpanan atau produksi aktif selesai.');
    }
    projectOutputBusy.current = true;
    try {
      return await executeDesktopProductSave({
        snapshot,
        payload,
        output,
        awaitPendingWrites: async () => {
          if (pendingDesktopWrites.current > 0) {
            await pendingDesktopSavePromise.current;
          }
          const state = latestProductionState.current;
          return {
            projects: state.projects,
            products: state.products,
            restoringDesktop: state.restoringDesktop,
            pendingWritesCount: pendingDesktopWrites.current,
            savedDesktopState: savedDesktopState.current,
          };
        },
        onVerifiedDatabaseUpdate: (_saved, rawSerialized, actualProject) => {
          savedDesktopState.current = rawSerialized;
          setLastVerifiedDesktopState(rawSerialized);
          setProjects(rows => rows.map(p => (p.id === snapshot.projectId ? actualProject : p)));
        },
        generateUuid: () => crypto.randomUUID(),
      });
    } finally {
      projectOutputBusy.current = false;
    }
  };

  if (!isHydrated) return <main className="p-6" role="status">
    {storageError || 'Memuat database Product Forge…'}
    {storageError && <button className="ml-2 underline" onClick={() => window.location.reload()}>Coba lagi</button>}
  </main>;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--text)] font-sans antialiased selection:bg-[var(--accent)] selection:text-white">
      
      {/* ALCO Standard Collapsible Sidebar (Section 7 & 8) */}
      <Sidebar
        activeTab={appState.activeTab}
        setActiveTab={tab => {
          if (productionWriteBlocked()) return;
          setAppState(prev => ({ ...prev, activeTab: tab }));
        }}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
        activeProject={activeProject || null}
        projects={projects}
        onSelectProject={handleSelectProject}
        onOpenNewProject={() => {
          if (productionWriteBlocked()) return;
          setShowNewProjectModal(true);
        }}
        activeLicense={activeLicense}
        onOpenLicenseModal={() => setShowLicenseModal(true)}
        onOpenApiSetup={() => setShowApiSetup(true)}
        hasApiKey={hasApiKey}
        onOpenImportModal={() => {
          if (productionWriteBlocked()) return;
          setShowImportModal(true);
        }}
        activeProductionItemId={selectedWork?.item.itemId ?? null}
        onSelectProductionItem={handleSelectProductionItem}
        isProductionBusy={isProductionBusy}
      />

      {/* Main App Column: Top Header + Workspace (Section 7 & 9) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        
        {/* Top Header Standard (Section 9) */}
        <header className="border-b border-[var(--border)] bg-[var(--surface)] shrink-0 h-16 px-4 sm:px-6 flex items-center justify-between z-20 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={handleToggleSidebar}
              className="p-2 rounded-xl text-[var(--text2)] hover:bg-[var(--surface2)] hover:text-[var(--text)] transition-colors cursor-pointer"
              title={isSidebarCollapsed ? "Buka Sidebar" : "Tutup Sidebar"}
            >
              {isSidebarCollapsed ? <PanelLeftOpen className="w-5 h-5 text-[var(--accent)]" /> : <PanelLeftClose className="w-5 h-5" />}
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold font-display text-[var(--text)] tracking-tight truncate">
                  {TAB_METAS[appState.activeTab]?.title || 'ALCO Product Forge'}
                </h1>
                {activeProject && (
                  <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--surface2)] border border-[var(--border)] text-[var(--text2)] truncate max-w-[220px]">
                    📁 {activeProject.name}
                  </span>
                )}
              </div>
              <p className="hidden md:block text-[11px] text-[var(--text3)] leading-none mt-0.5 truncate">
                {TAB_METAS[appState.activeTab]?.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* ALCO License Status Badge (Section 10) */}
            {activeLicense ? (
              <button
                onClick={() => setShowLicenseModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981] text-[11px] font-bold hover:bg-[#10B981]/20 transition-all cursor-pointer shadow-sm"
                title="Lisensi ALCO Aktif - Klik untuk detail"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="tracking-wider">LISENSI {activeLicense.plan}</span>
              </button>
            ) : (
              <button
                onClick={() => setShowLicenseModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D4A017]/40 bg-[#D4A017]/10 text-[#D4A017] text-[11px] font-bold hover:bg-[#D4A017]/20 transition-all cursor-pointer shadow-sm"
                title="Aplikasi Belum Teraktivasi - Klik untuk aktivasi atau buat Request Code v2"
              >
                <Key className="w-3.5 h-3.5" />
                <span className="tracking-wider">AKTIVASI LISENSI</span>
              </button>
            )}

            {/* AI Status */}
            <button
              onClick={() => setShowApiSetup(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface2)] hover:bg-[var(--surface3)] text-xs font-semibold text-[var(--text2)] transition-colors cursor-pointer"
              title="Pengaturan Gemini AI"
            >
              <Cpu className={`w-3.5 h-3.5 ${hasApiKey ? 'text-[#10B981]' : 'text-[var(--text3)]'}`} />
              <span className="hidden sm:inline">{hasApiKey ? 'AI AKTIF' : 'SETUP AI'}</span>
            </button>

            {/* Theme Toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-xl bg-[var(--surface2)] hover:bg-[var(--surface3)] text-[var(--text2)] border border-[var(--border)] transition-colors cursor-pointer"
              title="Ganti Tema Visual"
            >
              {appState.theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[#D4A017]" />}
            </button>
          </div>
        </header>

        {/* Main Workspace Area (Scrollable Section 7) */}
        <main className="flex-1 overflow-y-auto px-4 sm:px-8 py-6 space-y-6">
          {/* Project Selector Component always exposed as dashboard anchor */}
          {storageError && <div role="alert" className="p-3 text-red-600">
            Perubahan belum tersimpan. {storageError}
            <button className="ml-2 underline" onClick={() => setRetryStorage(value => value + 1)}>Coba simpan lagi</button>
          </div>}
          <ProjectSelector
            products={products}
            onImportDatabase={restoreDatabase}
            projects={projects}
            selectedProjectId={selectedProjectId}
            onSelectProject={handleSelectProject}
            onCreateProject={handleCreateProject}
            onDeleteProject={handleDeleteProject}
            onImportProjects={handleImportProjects}
            onPreviewOffer={preview => { setPlanReview(null); setOfferPreview(preview); }}
            onPreviewPlan={reviewImportedPlan}
            showImportModal={showImportModal}
            setShowImportModal={setShowImportModal}
            isProductionBusy={isProductionBusy}
          />
          {offerPreview && offerMatch && <OfferHandoffReview preview={offerPreview} projects={offerMatch.candidates}
            uuidConflict={offerMatch.uuidConflict} identical={offerMatch.identical}
            onOpen={id => openOfferProject(id, 'brand-intelligence')} onAccept={acceptOffer} onCancel={() => setOfferPreview(null)} />}
          {planReview && (
            <PlanReviewModal
              preview={planReview.preview}
              choices={planReview.choices}
              existingItemIds={new Set(planReview.existingItemIds)}
              products={products}
              commit={commitProduction}
              onChoose={(itemId, choice) =>
                setPlanReview(current =>
                  current && {
                    ...current,
                    choices: { ...current.choices, [itemId]: choice },
                  },
                )
              }
              onClose={() => setPlanReview(null)}
              onAccepted={(id, firstItemId) => {
                openOfferProject(id, 'product-generator');
                setSelectedItemId(current => {
                  const target = firstItemId;
                  if (!target) return null;
                  return {
                    projectId: id,
                    revisionId: planReview.preview.envelope.payload.offerRevisionId,
                    itemId: target,
                  };
                });
                showNotification('Production Plan ACS berhasil diaktifkan.', 'success');
              }}
            />
          )}
          {activeProject?.productionWorkspace && (
            <ProductionSummaryBar
              project={activeProject}
              products={products}
              isBusy={isProductionBusy}
              onOpenReportModal={() => setShowReportModal(true)}
              onOpenFolder={
                desktopDatabase?.resolveProjectOutput
                  ? () => void handleOpenProjectOutput(activeProject)
                  : undefined
              }
            />
          )}
          {showReportModal && activeProject?.productionWorkspace && (
            <ProductionReportModal
              project={activeProject}
              products={products}
              commit={commitProduction}
              onClose={() => setShowReportModal(false)}
              onDownloaded={() =>
                showNotification('Production Report berhasil diunduh.', 'success')
              }
            />
          )}
          {desktopDatabase?.resolveProjectOutput && activeProject && !activeProject.productionWorkspace && (
            <button
              type="button"
              disabled={isProductionBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface2)] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-[var(--text)] transition-all cursor-pointer"
              onClick={() => void handleOpenProjectOutput(activeProject)}
            >
              <FolderOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
              <span>Buka Folder Proyek</span>
            </button>
          )}
          {desktopDatabase && <LocalBackupPanel projectId={selectedProjectId} onRestore={restoreLocalBackup}
            isSaved={!storageError && desktopState === lastVerifiedDesktopState} />}

          {activeProject ? (
            <div className="pt-2">
              <AnimatePresence mode="wait">
                {appState.activeTab === 'brand-intelligence' && (
                  <motion.div
                    key="bi"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                  >
                    <BrandIntelligencePanel
                      activeProject={activeProject}
                      onUpdateBrandIntelligence={handleUpdateBrandIntelligence}
                      showNotification={showNotification}
                    />
                  </motion.div>
                )}

                {appState.activeTab === 'product-generator' && (
                  <motion.div
                    key="gen"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                  >
                    <ProductGenerator
                      key={selectedWork ? `${activeProject.id}:${selectedWork.revisionId}:${selectedWork.item.itemId}` : activeProject.id}
                      activeProject={selectedWork ? {
                        ...activeProject,
                        brandIntelligence: activeProject.productionWorkspace!.revisions[selectedWork.revisionId].brandIntelligence,
                      } : activeProject}
                      appState={appState}
                      setAppState={setAppState}
                      productionItem={selectedWork ? {
                        itemId: selectedWork.item.itemId,
                        title: selectedWork.item.title,
                        description: selectedWork.item.description,
                        fulfillment: selectedWork.work.fulfillment,
                        status: selectedWork.work.status,
                        productType: selectedWork.work.productType,
                        productId: selectedWork.work.reservedProductId ?? selectedWork.work.productId,
                        externalNote: selectedWork.work.externalNote,
                        placements: selectedWork.placements,
                        saved: selectedWork.saved,
                        nextItem: selectedWork.nextItem,
                      } : undefined}
                      onPrepareProduction={selectedWork ? prepareProductionItem : undefined}
                      onConfirmReady={selectedWork ? confirmProductionItemReady : undefined}
                      onStartReplacement={selectedWork ? startProductionItemReplacement : undefined}
                      onSelectNextItem={selectedWork ? handleSelectProductionItem : undefined}
                      onExitProductionItem={selectedWork ? () => setSelectedItemId(null) : undefined}
                      onOpenReportModal={selectedWork ? () => setShowReportModal(true) : undefined}
                      isProductionBusy={isProductionBusy}
                      onSaveNewProduct={selectedWork ? product => saveProductionProduct(selectedWork, product) : handleSaveProduct}
                      onSaveEditorialIllustrations={saveEditorialIllustrations}
                      onSaveDesktopOutput={desktopDatabase ? saveDesktopProductOutput : undefined}
                      showNotification={showNotification}
                      waitWithCountdown={waitWithCountdown}
                      updateApiTimestamp={updateApiTimestamp}
                      checkAndApplySmartDelay={checkAndApplySmartDelay}
                    />
                  </motion.div>
                )}

                {appState.activeTab === 'product-family' && (
                  <motion.div
                    key="fam"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                  >
                    <ProductFamilyGenerator
                      activeProject={activeProject}
                      appState={appState}
                      setAppState={setAppState}
                      onSaveNewProduct={handleSaveProduct}
                      showNotification={showNotification}
                      updateApiTimestamp={updateApiTimestamp}
                      checkAndApplySmartDelay={checkAndApplySmartDelay}
                      onTriggerParentTab={handleTriggerParentTab}
                    />
                  </motion.div>
                )}

                {appState.activeTab === 'product-library' && (
                  <motion.div
                    key="lib"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                  >
                    <ProductLibrary
                      activeProject={activeProject}
                      products={products}
                      onDeleteProduct={handleDeleteProduct}
                      onSaveEditorialIllustrations={saveEditorialIllustrations}
                      onSaveDesktopOutput={desktopDatabase ? saveDesktopProductOutput : undefined}
                      showNotification={showNotification}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <div className="h-96 border border-dashed border-[var(--border)] rounded-2xl bg-[var(--surface)] text-center flex flex-col items-center justify-center p-10 space-y-2">
              <Cpu className="w-10 h-10 text-[var(--text3)] animate-pulse" />
              <h4 className="text-sm font-bold">Harap Pilih atau Buat Project Baru</h4>
              <p className="text-xs text-[var(--text3)]">Database membutuhkan root project aktif untuk menyimpan Brand Intelligence.</p>
            </div>
          )}

          {/* Global quiet footer */}
          <footer className="border-t border-[var(--border)] pt-6 pb-4 text-center text-xs text-[var(--text3)]">
            <p>© 2026 Aladzan Corpora Synergistic Node Network. All Sovereign Assets Protected.</p>
          </footer>
        </main>
      </div>

      {/* Quick New Project Modal */}
      {showNewProjectModal && (
        <div className="fixed inset-0 z-[360] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#2563EB]">Project Baru</p>
              <h2 className="mt-1 font-display text-xl font-bold text-[var(--text)]">Buat Project Workspace</h2>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text3)]">Project ini akan menjadi wadah Brand Intelligence dan seluruh produk turunan.</p>
            </div>
            <form onSubmit={handleQuickCreateProject} className="space-y-4">
              <input
                type="text"
                autoFocus
                value={newProjectNameInput}
                onChange={(e) => setNewProjectNameInput(e.target.value)}
                placeholder="Nama Project (misal: RUMAFIX)"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3 text-xs text-[var(--text)] outline-none focus:ring-1 focus:ring-[#2563EB]"
              />
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowNewProjectModal(false)}
                  className="flex-1 rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-bold text-[var(--text2)] hover:bg-[var(--surface2)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!newProjectNameInput.trim()}
                  className="flex-1 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 px-4 py-2.5 text-xs font-bold text-white shadow-sm cursor-pointer"
                >
                  Buat Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dynamic Notifications Alerts popup */}
      <AnimatePresence>
        {appState.notification && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[350]"
          >
            <div className={`px-5 py-3 rounded-xl shadow-lg border text-sm font-semibold flex items-center gap-2 max-w-md ${
              appState.notification.type === 'success' 
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/20 dark:border-emerald-900/30 dark:text-emerald-300' 
                : appState.notification.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/20 dark:border-rose-900/30 dark:text-rose-300'
                : 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950/20 dark:border-amber-900/30 dark:text-amber-300'
            }`}>
              {appState.notification.message}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Gemini AI Setup modal */}
      {showApiSetup && (
        <div className="fixed inset-0 z-[360] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[#2563EB]">Aktivasi AI</p>
              <h2 className="mt-1 font-display text-xl font-bold text-[var(--text)]">Hubungkan Gemini API Key</h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text3)]">Kunci disimpan lokal di perangkat ini dan dipakai hanya saat Anda menjalankan fitur AI Product Forge.</p>
            </div>
            <input
              type="password"
              autoFocus
              value={apiKeyInput}
              onChange={(event) => setApiKeyInput(event.target.value)}
              placeholder="Tempel Gemini API Key Anda"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3 text-xs text-[var(--text)] outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
            <div className="flex gap-3">
              <button onClick={() => setShowApiSetup(false)} className="flex-1 rounded-xl border border-[var(--border)] px-4 py-3 text-xs font-bold text-[var(--text2)] cursor-pointer">Batal</button>
              <button onClick={saveApiKey} className="flex-1 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] px-4 py-3 text-xs font-bold text-white shadow-sm cursor-pointer">Aktifkan AI</button>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Pacing delay overlay */}
      {appState.countdownData && (
        <CountdownOverlay
          seconds={appState.countdownData.seconds}
          message={appState.countdownData.message}
          onComplete={appState.countdownData.onComplete}
        />
      )}

      {/* ALCO APP STANDARD v2.2 License Management Modal */}
      <AlcoLicenseModal
        isOpen={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        deviceId={deviceId}
        activeLicense={activeLicense}
        onLicenseUpdated={(lic) => setActiveLicense(lic)}
        showNotification={showNotification}
      />

    </div>
  );
}
