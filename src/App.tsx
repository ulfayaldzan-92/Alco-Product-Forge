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
  Key
} from 'lucide-react';

import { Project, BrandIntelligence, Product, AppState, ProductType } from './types';
import { INITIAL_PROJECTS } from './data/initialData';
import { ProjectSelector } from './components/ProjectSelector';
import { BrandIntelligencePanel } from './components/BrandIntelligencePanel';
import { ProductGenerator } from './components/ProductGenerator';
import { ProductFamilyGenerator } from './components/ProductFamilyGenerator';
import { ProductLibrary } from './components/ProductLibrary';
import { AlcoLicenseModal } from './components/AlcoLicenseModal';
import { 
  getDeviceId, 
  loadPersistentLicense, 
  verifyLicenseCode, 
  LicensePayload 
} from './lib/alcoLicense';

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

const decodeProductForgeHandoff = () => {
  const handoff = new URLSearchParams(window.location.search).get('handoff');
  if (!handoff) return null;

  try {
    const binary = atob(handoff);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (payload?.blueprint_type !== 'product_forge_offer_blueprint') return null;
    return payload;
  } catch (error) {
    console.error('Gagal membaca Offer Blueprint dari Creative System:', error);
    return null;
  }
};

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
  const [prefilledTitle, setPrefilledTitle] = useState('');
  const [prefilledType, setPrefilledType] = useState<ProductType | undefined>(undefined);

  // Load from database (localStorage)
  useEffect(() => {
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

    setIsHydrated(true);
  }, []);

  // Persist DB Projects
  useEffect(() => {
    if (!isHydrated) return;
    localStorage.setItem('alco_forge_projects_v2', JSON.stringify(projects));
  }, [projects, isHydrated]);

  // Persist DB Products
  useEffect(() => {
    if (!isHydrated) return;
    localStorage.setItem('alco_forge_products_v2', JSON.stringify(products));
  }, [products, isHydrated]);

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

  // Creative System may open Product Forge with a compact Offer Blueprint.
  // The user sees a ready-to-build product project, not a technical JSON import flow.
  useEffect(() => {
    if (!isHydrated) return;
    const handoff = decodeProductForgeHandoff();
    if (!handoff) return;

    const brief = handoff.product_creation_brief || {};
    const sourceBrand = handoff.brand_intelligence || {};
    const baseId = String(handoff.source_project?.id || brief.product_title || 'creative-project')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const projectId = `creative-${baseId || 'project'}-${Date.now()}`;
    const productTitle = String(brief.product_title || handoff.source_project?.name || 'Produk Digital Baru');

    const project: Project = {
      id: projectId,
      name: productTitle,
      sourceCreativeProjectId: typeof handoff.source_project?.id === 'string' ? handoff.source_project.id : undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      brandIntelligence: {
        project_name: productTitle,
        brand_name: String(sourceBrand.brand_name || handoff.source_project?.name || 'Brand Baru'),
        niche: String(sourceBrand.niche || 'Produk digital'),
        target_audience: String(brief.target_audience || sourceBrand.target_audience || 'Target pembeli'),
        pain_points: Array.isArray(sourceBrand.pain_points) ? sourceBrand.pain_points : [],
        goals: Array.isArray(sourceBrand.goals) ? sourceBrand.goals : [],
        usp: Array.isArray(sourceBrand.usp) ? sourceBrand.usp : [],
        positioning: String(sourceBrand.positioning || brief.product_promise || ''),
        tone_of_voice: String(sourceBrand.tone_of_voice || 'Jelas, membantu, dan profesional'),
        offer: String(brief.main_offer || productTitle),
        offer_blueprint: {
          product_title: productTitle,
          product_promise: String(brief.product_promise || ''),
          mechanism_or_solution: String(brief.mechanism_or_solution || ''),
          price: String(brief.price || ''),
          bonuses: Array.isArray(brief.bonuses) ? brief.bonuses : [],
          upsell: String(brief.upsell || ''),
          guarantee: String(brief.guarantee || ''),
          constraints: Array.isArray(brief.constraints) ? brief.constraints : [],
        },
      },
    };

    setProjects(previous => [project, ...previous]);
    setSelectedProjectId(projectId);
    setPrefilledTitle(productTitle);
    setPrefilledType('ebook');
    setAppState(previous => ({ ...previous, selectedProjectId: projectId, activeTab: 'product-generator' }));
    window.history.replaceState({}, document.title, window.location.pathname);
    showNotification('Offer Blueprint diterima. Review produk lalu mulai buat isi produknya.', 'success');
  }, [isHydrated]);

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
  const handleSelectProject = (id: string) => {
    setSelectedProjectId(id);
    showNotification(`Masuk ke area project: ${id.replace(/-/g, ' ').toUpperCase()}`, 'info');
  };

  const handleCreateProject = (name: string, bi?: Partial<BrandIntelligence>) => {
    const formattedId = name.toLowerCase().replace(/\s+/g, '-');
    const existing = projects.find(p => p.id === formattedId);
    if (existing) {
      showNotification('Project dengan nama ini sudah ada.', 'error');
      return;
    }

    const defaultBi: BrandIntelligence = {
      project_name: name,
      brand_name: name,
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
      brandIntelligence: defaultBi,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    setProjects(prev => [newProj, ...prev]);
    setSelectedProjectId(formattedId);
    showNotification(`Sukses membuat Project baru: ${name}`, 'success');
  };

  const handleDeleteProject = (id: string) => {
    const nextList = projects.filter(p => p.id !== id);
    setProjects(nextList);
    // Delete all linked products as well cascade
    setProducts(prev => prev.filter(p => p.projectId !== id));
    
    if (selectedProjectId === id) {
      setSelectedProjectId(nextList[0]?.id || null);
    }
    showNotification('Project beserta seluruh produk arsippnya berhasil dihapus.', 'info');
  };

  const handleImportProjects = (imported: Project[]) => {
    setProjects(prev => {
      const merged = [...prev];
      imported.forEach(imp => {
        const idx = merged.findIndex(m => m.id === imp.id);
        if (idx >= 0) {
          merged[idx] = imp; // Overwrite
        } else {
          merged.unshift(imp); // Append
        }
      });
      return merged;
    });

    if (imported[0]) {
      setSelectedProjectId(imported[0].id);
    }
    showNotification('Database Berhasil Diimport!', 'success');
  };

  const handleUpdateBrandIntelligence = (bi: BrandIntelligence) => {
    setProjects(prev => prev.map(p => {
      if (p.id === selectedProjectId) {
        return {
          ...p,
          brandIntelligence: bi,
          updatedAt: Date.now()
        };
      }
      return p;
    }));
  };

  // CRUD Products operations
  const handleSaveProduct = (product: Product) => {
    setProducts(prev => {
      const filtered = prev.filter(p => p.id !== product.id);
      return [product, ...filtered];
    });
  };

  const handleDeleteProduct = (id: string) => {
    setProducts(prev => prev.filter(p => p.id !== id));
    showNotification('Produk berhasil dihapus dari arsip.', 'success');
  };

  // Triggering visual switch transitions from and between tabs
  const handleTriggerParentTab = (tab: 'brand-intelligence' | 'product-generator' | 'product-family' | 'product-library', title?: string, type?: ProductType) => {
    setAppState(prev => ({ ...prev, activeTab: tab }));
    if (title) {
      setPrefilledTitle(title);
    }
    if (type) {
      setPrefilledType(type);
    }
  };

  const activeProject = projects.find(p => p.id === selectedProjectId);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] selection:bg-[var(--accent)] selection:text-white transition-colors flex flex-col">
      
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

      {showApiSetup && (
        <div className="fixed inset-0 z-[360] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-2xl space-y-5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">Aktivasi AI</p>
              <h2 className="mt-1 font-display text-xl font-bold text-[var(--text)]">Hubungkan Gemini API Key</h2>
              <p className="mt-2 text-xs leading-relaxed text-[var(--text3)]">Kunci disimpan lokal di perangkat ini dan dipakai hanya saat Anda menjalankan fitur AI Product Forge.</p>
            </div>
            <input
              type="password"
              autoFocus
              value={apiKeyInput}
              onChange={(event) => setApiKeyInput(event.target.value)}
              placeholder="Tempel Gemini API Key Anda"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-3 text-xs text-[var(--text)] outline-none focus:ring-1 focus:ring-[var(--accent)]"
            />
            <div className="flex gap-3">
              <button onClick={() => setShowApiSetup(false)} className="flex-1 rounded-xl border border-[var(--border)] px-4 py-3 text-xs font-bold text-[var(--text2)]">Batal</button>
              <button onClick={saveApiKey} className="flex-1 rounded-xl bg-[var(--accent)] px-4 py-3 text-xs font-bold text-black">Aktifkan AI</button>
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

      {/* Primary Header Command bar */}
      <header className="border-b border-[var(--border)] bg-[var(--surface)] shrink-0 sticky top-0 z-[150] backdrop-blur-md bg-opacity-95">
        <div className="w-full max-w-7xl mx-auto px-4 h-18 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[var(--text)] rounded-xl flex items-center justify-center text-[var(--accent)] border border-[var(--border)]">
              <Cpu className="w-5 h-5 text-[var(--gold)]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 leading-none">
                <span className="font-display font-bold text-base tracking-tight">ALCO Product Forge</span>
                <span className="text-[8px] bg-[var(--accent)] text-black font-mono font-bold uppercase py-0.5 px-1.5 rounded">V1.0</span>
              </div>
              <p className="text-[10px] text-[var(--text3)] uppercase tracking-wider font-semibold mt-1">Aladzan Corpora Ecosystem</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* ALCO License Status Badge */}
            {activeLicense ? (
              <button
                onClick={() => setShowLicenseModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--success)]/40 bg-[var(--success)]/10 text-[var(--success)] text-[10px] font-bold hover:bg-[var(--success)]/20 transition-all cursor-pointer"
                title="Lisensi ALCO Aktif - Klik untuk melihat detail lisensi"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--success)]" />
                <span className="uppercase tracking-wider">LISENSI {activeLicense.plan}</span>
              </button>
            ) : (
              <button
                onClick={() => setShowLicenseModal(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold)]/10 text-[var(--text)] text-[10px] font-bold hover:bg-[var(--gold)]/20 transition-all cursor-pointer"
                title="Aplikasi Belum Teraktivasi - Klik untuk aktivasi atau buat Request Code v2"
              >
                <Key className="w-3.5 h-3.5 text-[var(--gold)]" />
                <span className="text-[var(--gold)] uppercase tracking-wider">AKTIVASI LISENSI</span>
              </button>
            )}

            {/* Quick connection state indicators */}
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-[var(--text2)] bg-[var(--surface2)] px-3 py-1.5 rounded-xl border border-[var(--border)]">
              <ShieldCheck className="w-4 h-4 text-[var(--success)]" />
              <span>{hasApiKey ? 'AI TERHUBUNG' : 'AI BELUM AKTIF'}</span>
            </div>

            <button
              onClick={() => setShowApiSetup(true)}
              className="px-3 py-2.5 bg-[var(--surface2)] hover:bg-[var(--surface3)] rounded-xl text-[var(--text2)] border border-[var(--border)] transition-colors text-[10px] font-bold"
              title="Hubungkan atau ganti Gemini API Key"
            >
              {hasApiKey ? 'Atur AI' : 'Aktifkan AI'}
            </button>

            <button
              onClick={toggleTheme}
              className="p-2.5 bg-[var(--surface2)] hover:bg-[var(--surface3)] rounded-xl text-[var(--text2)] border border-[var(--border)] transition-colors"
              title="Ganti Tema Visual"
            >
              {appState.theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4 text-[var(--gold)]" />}
            </button>
          </div>
        </div>
      </header>

      {/* Operational Body layout */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 py-8 flex flex-col gap-6">
        
        {/* Project Selector Component always exposed as dashboard anchor */}
        <ProjectSelector
          projects={projects}
          selectedProjectId={selectedProjectId}
          onSelectProject={handleSelectProject}
          onCreateProject={handleCreateProject}
          onDeleteProject={handleDeleteProject}
          onImportProjects={handleImportProjects}
        />

        {activeProject ? (
          <div className="space-y-6">
            
            {/* Primary Navigation tab control bars */}
            <div className="border-b border-[var(--border)] flex gap-4 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setAppState(prev => ({ ...prev, activeTab: 'brand-intelligence' }))}
                className={`py-3 px-2 text-xs font-bold border-b-2 tracking-wider uppercase transition-all flex items-center gap-1.5 ${
                  appState.activeTab === 'brand-intelligence' 
                    ? 'border-[var(--accent)] text-[var(--accent)]' 
                    : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
                }`}
              >
                <Layers className="w-4 h-4" />
                Brand Intelligence
              </button>

              <button
                onClick={() => setAppState(prev => ({ ...prev, activeTab: 'product-generator' }))}
                className={`py-3 px-2 text-xs font-bold border-b-2 tracking-wider uppercase transition-all flex items-center gap-1.5 ${
                  appState.activeTab === 'product-generator' 
                    ? 'border-[var(--accent)] text-[var(--accent)]' 
                    : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                Product Generator
              </button>

              <button
                onClick={() => setAppState(prev => ({ ...prev, activeTab: 'product-family' }))}
                className={`py-3 px-2 text-xs font-bold border-b-2 tracking-wider uppercase transition-all flex items-center gap-1.5 ${
                  appState.activeTab === 'product-family' 
                    ? 'border-[var(--accent)] text-[var(--accent)]' 
                    : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
                }`}
              >
                <GitBranch className="w-4 h-4" />
                Product Family
              </button>

              <button
                onClick={() => setAppState(prev => ({ ...prev, activeTab: 'product-library' }))}
                className={`py-3 px-2 text-xs font-bold border-b-2 tracking-wider uppercase transition-all flex items-center gap-1.5 ${
                  appState.activeTab === 'product-library' 
                    ? 'border-[var(--accent)] text-[var(--accent)]' 
                    : 'border-transparent text-[var(--text3)] hover:text-[var(--text2)]'
                }`}
              >
                <FolderOpen className="w-4 h-4" />
                Product Library
              </button>
            </div>

            {/* Rendered workspace content area based on activeTab */}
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
                      activeProject={activeProject}
                      appState={appState}
                      setAppState={setAppState}
                      onSaveNewProduct={handleSaveProduct}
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
                      showNotification={showNotification}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

          </div>
        ) : (
          <div className="h-96 border border-dashed border-[var(--border)] rounded-2xl bg-[var(--surface)] text-center flex flex-col items-center justify-center p-10 space-y-2">
            <Cpu className="w-10 h-10 text-[var(--text3)] animate-pulse" />
            <h4 className="text-sm font-bold">Harap Pilih atau Buat Project Baru</h4>
            <p className="text-xs text-[var(--text3)]">Database membutuhkan root project aktif untuk menyimpan Brand Intelligence.</p>
          </div>
        )}

      </main>

      {/* Global quiet footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface2)] shrink-0 py-6 mt-16 text-center text-xs text-[var(--text3)]">
        <p>© 2026 Aladzan Corpora Synergistic Node Network. All Sovereign Assets Protected.</p>
      </footer>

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
