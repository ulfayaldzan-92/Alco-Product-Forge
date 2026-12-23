import { ContentQualityPanel } from './ContentQualityPanel';
import type { ContentApproval } from '../lib/contentQuality';
import { EditorialQualityPanel } from './EditorialQualityPanel';
import { editorialVisualPrompt } from '../lib/editorialBrandKit';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  BookOpen, 
  FileText, 
  GraduationCap, 
  Layers, 
  Settings, 
  HelpCircle, 
  Clipboard, 
  Copy, 
  Download, 
  Headphones, 
  Video, 
  Wand2, 
  Check, 
  Image as ImageIcon,
  Zap,
  Globe,
  Gauge,
  UserCheck,
  Award,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  RefreshCw,
  X,
  ExternalLink
} from 'lucide-react';
import { UnifiedDocumentPreview } from './UnifiedDocumentPreview';
import { Project, ProductType, Product, AppState } from '../types';
import { generateContent, generateAudioOverview, generateImage } from '../lib/gemini';
import { createCompletionHandoff, offerProductTypes } from '../lib/offerHandoff';
import type { Fulfillment, ItemStatus, Role } from '../lib/productionWire';
import { PRODUCT_TYPE_LABELS, ROLE_LABELS, ROLE_ORDER, STATUS_LABELS } from '../lib/productionUi';
import {
  DEFAULT_PRODUCT_PROFILE_CONFIG,
  PRODUCT_PROFILES,
  buildProductPrompts,
  type AnswerSpaceSize,
  type CourseEvaluationType,
  type DepthLevel,
  type ExerciseType,
  type LeadMagnetFocus,
  type LeadMagnetLength,
  type ProductProfileConfig,
  type PromptScenario,
  type SopRoleScope,
  type TemplateFormatStyle,
  type TemplatePeriod,
} from '../lib/productProfiles';
import { ProductPdfPreview, useProductPdfPreview } from './ProductPdfPreview';
import { EditorialIllustrationPanel, type SaveEditorialIllustrations } from './EditorialIllustrationPanel';
import {
  generateProductDocx,
  generatePromptPackText,
  generateTemplateXlsx,
  triggerFileDownload,
} from '../lib/documentExports';
import {
  captureProjectExportSnapshot,
  deliverProductExport,
  type DesktopProductOutputSaver,
} from '../lib/desktopProductExport';

// Helper to get printable product titles from Markdown
function getProductTitle(markdown: string, fallback: string): string {
  if (!markdown) return fallback;
  const lines = markdown.split('\n');
  for (const line of lines) {
    const trimmed = line.replace(/#|[*]/g, '').trim();
    if (trimmed && !trimmed.toLowerCase().includes('blueprint') && !trimmed.toLowerCase().includes('perancangan')) {
      return trimmed;
    }
  }
  return fallback;
}

export interface ProductionGeneratorItem {
  itemId: string;
  title: string;
  description: string;
  fulfillment: Fulfillment;
  status: ItemStatus;
  productType?: ProductType;
  productId?: string;
  externalNote?: string;
  placements: { role: Role; packageTitle: string; required: boolean }[];
  saved?: Product;
  nextItem?: { itemId: string; title: string; status: ItemStatus } | null;
}

interface ProductGeneratorProps {
  activeProject: Project;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onSaveNewProduct: (product: Product) => void | Promise<void>;
  onSaveEditorialIllustrations?: SaveEditorialIllustrations;
  onSaveDesktopOutput?: DesktopProductOutputSaver;
  productionItem?: ProductionGeneratorItem;
  onPrepareProduction?: (itemId: string, productType: ProductType) => Promise<{ productId: string }>;
  onConfirmReady?: (itemId: string, reviewKey?:string, contentApproval?:ContentApproval) => Promise<void>;
  onStartReplacement?: (itemId: string) => Promise<void>;
  onSelectNextItem?: (itemId: string) => void;
  onExitProductionItem?: () => void;
  onOpenReportModal?: () => void;
  isProductionBusy?: boolean;
  showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
  waitWithCountdown: (seconds: number, message: string) => Promise<void>;
  updateApiTimestamp: () => void;
  checkAndApplySmartDelay: (message?: string) => Promise<void>;
}

const PRODUCT_TYPES_METADATA: { type: ProductType; label: string; icon: any; desc: string }[] = [
  { type: 'ebook', label: 'Ebook Premium', icon: BookOpen, desc: 'Panduan lengkap premium siap rilis & jual.' },
  { type: 'workbook', label: 'Interactive Workbook', icon: FileText, desc: 'Lembar kerja praktis, latihan, dan refleksi.' },
  { type: 'checklist', label: 'Audit Checklist', icon: Check, desc: 'Langkah taktis runut penyelesaian masalah.' },
  { type: 'sop', label: 'Enterprise SOP', icon: Layers, desc: 'Standar Operasional Prosedur korporasi.' },
  { type: 'prompt-pack', label: 'Expert Prompt Pack', icon: Wand2, desc: 'Kumpulan instruksi AI spesifik siap guna.' },
  { type: 'template-pack', label: 'Operational Templates', icon: Zap, desc: 'Kamus kerangka kerja operasional instan.' },
  { type: 'mini-course', label: 'Mini Course Outline', icon: GraduationCap, desc: 'Rencana kurikulum video atau materi mengajar.' },
  { type: 'lead-magnet', label: 'Lead Magnet Product', icon: Settings, desc: 'Produk gratisan konversi traffic berkualitas tinggi.' }
];

export const ProductGenerator: React.FC<ProductGeneratorProps> = ({
  activeProject,
  appState,
  setAppState,
  onSaveNewProduct,
  onSaveEditorialIllustrations,
  onSaveDesktopOutput,
  productionItem,
  onPrepareProduction,
  onConfirmReady,
  onStartReplacement,
  onSelectNextItem,
  onExitProductionItem,
  onOpenReportModal,
  isProductionBusy = false,
  showNotification,
  waitWithCountdown,
  updateApiTimestamp,
  checkAndApplySmartDelay
}) => {
  // Generator UI Options (never guess format for productionItem when undefined)
  const [productType, setProductType] = useState<ProductType | undefined>(
    productionItem ? productionItem.productType : 'ebook'
  );
  const [titleIdea, setTitleIdea] = useState(productionItem?.title ?? '');
  const withProductionBrief = (prompt: string) => productionItem?.description
    ? `${prompt}\n\nBrief item produksi (fokuskan isi hanya pada item ini tanpa mencampurkan produk atau bonus lain):\n${productionItem.description}`
    : prompt;
  const [config, setConfig] = useState<ProductProfileConfig>(DEFAULT_PRODUCT_PROFILE_CONFIG);
  const [pdfWatermark, setPdfWatermark] = useState('');
  const [pdfFormat, setPdfFormat] = useState<'a4' | 'mobile'>('a4');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const updateConfig = <K extends keyof ProductProfileConfig>(key: K, value: ProductProfileConfig[K]) => {
    setConfig(prev => ({ ...prev, [key]: value }));
  };

  // Active Outputs for current session
  const [generatedProduct, setGeneratedProduct] = useState<Product | null>(productionItem?.saved ?? null);
  const [activeSubTab, setActiveSubTab] = useState<'content' | 'marketing' | 'assets'>('content');
  const [actionBusy, setActionBusy] = useState(false);
  const [contentApproval,setContentApproval]=useState<ContentApproval|undefined>();
  const [editorialReviewKey, setEditorialReviewKey] = useState<string|undefined>();
  const [qcErrorMessage, setQcErrorMessage] = useState<string | null>(null);

  const contentRef = useRef<HTMLDivElement>(null);

  const isGeneratingAny =
    appState.isGeneratingProduct ||
    appState.isBuildingEbookIterative ||
    appState.isGeneratingImages ||
    appState.isGeneratingMarketingKit ||
    appState.isGeneratingAudio ||
    appState.isDownloadingPDF ||
    isProductionBusy ||
    actionBusy;

  React.useEffect(() => {
    setQcErrorMessage(null);
    if (productionItem) {
      setTitleIdea(productionItem.title);
      if (productionItem.productType) {
        setProductType(productionItem.productType);
      }
      if (productionItem.saved) {
        setGeneratedProduct(productionItem.saved);
      } else if (!isGeneratingAny) {
        setGeneratedProduct(null);
      }
      return;
    }
    const suggestedTitle = activeProject.brandIntelligence.offer_blueprint?.product_title || "";
    if (suggestedTitle) setTitleIdea(suggestedTitle);
    const suggestedType = activeProject.offerHandoff?.productType;
    if (suggestedType && offerProductTypes.includes(suggestedType)) setProductType(suggestedType);
  }, [
    activeProject.id,
    productionItem?.itemId,
    productionItem?.title,
    productionItem?.productType,
    productionItem?.productId,
    productionItem?.saved,
  ]);

  const isFormatLocked = Boolean(
    productionItem &&
    (productionItem.fulfillment !== 'produce_apf' || generatedProduct || productionItem.saved)
  );

  const handleConfirmReadyClick = async () => {
    if (!productionItem || !onConfirmReady || isGeneratingAny) return;
    setActionBusy(true);
    setQcErrorMessage(null);
    try {
      await onConfirmReady(productionItem.itemId,editorialReviewKey,contentApproval);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal mengonfirmasi hasil siap.';
      setQcErrorMessage(message);
      showNotification(message.split('\n')[0] || message, 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleStartReplacementClick = async () => {
    if (!productionItem || !onStartReplacement || isGeneratingAny) return;
    setActionBusy(true);
    setQcErrorMessage(null);
    try {
      await onStartReplacement(productionItem.itemId);
      setGeneratedProduct(null);
      setActiveSubTab('content');
      showNotification('Mode produksi pengganti aktif. Hasil lama tetap tersimpan di Product Library.', 'info');
    } catch (err) {
      showNotification(err instanceof Error ? err.message : 'Gagal memulai produksi pengganti.', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (productionItem && (generatedProduct || productionItem.fulfillment !== 'produce_apf')) return;
    if (!productType) {
      showNotification('Pilih format produk di Product Configurator terlebih dahulu.', 'error');
      return;
    }
    const bi = activeProject.brandIntelligence;
    if (!bi.brand_name) {
      showNotification('Silakan isi Brand Intelligence minimal Brand Name terlebih dahulu.', 'error');
      return;
    }

    setAppState(prev => ({ ...prev, isGeneratingProduct: true }));
    setGeneratedProduct(null);

    let targetProductId = productionItem?.productId ?? `prod_${Date.now()}`;
    try {
      if (productionItem && onPrepareProduction) {
        const prepared = await onPrepareProduction(productionItem.itemId, productType);
        targetProductId = prepared.productId;
      }
      await checkAndApplySmartDelay("Mempersiapkan mesin pembuat produk digital...");

      const primaryRole = productionItem
        ? ROLE_ORDER.find(role => productionItem.placements.some(entry => entry.role === role))
        : undefined;

      const { systemInstruction, userPrompt } = buildProductPrompts({
        productType,
        brandIntelligence: bi,
        titleIdea,
        config,
        productionContext: productionItem
          ? {
              title: productionItem.title,
              description: productionItem.description,
              primaryRole,
            }
          : undefined,
      });

      const result = await generateContent(userPrompt, systemInstruction);
      updateApiTimestamp();

      if (result) {
        const titleOfProduct = productionItem?.title ?? getProductTitle(result, `${bi.brand_name} ${productType.toUpperCase()}`);
        
        const newProd: Product = {
          id: targetProductId,
          projectId: activeProject.id,
          title: titleOfProduct,
          type: productType,
          content: result,
          productionConfig: { ...config },
          createdAt: Date.now(),
          coverImage: null,
          audioUrl: null,
          videoUrl: null,
          marketingKit: null,
          illustrations: []
        };

        await onSaveNewProduct(newProd);
        setGeneratedProduct(newProd);
        setActiveSubTab('content');
        showNotification('Produk digital berhasil dicor manual oleh AI Product Forge!', 'success');
      } else {
        showNotification('Mesin AI gagal mencetak konten. Coba lagi.', 'error');
      }
    } catch (err) {
      console.error(err);
      showNotification(err instanceof Error ? err.message : 'Terjadi kegagalan koneksi AI.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isGeneratingProduct: false }));
    }
  };

  // Chapter-by-chapter Ebook Auto-builder (Deep generation using iterative writing)
  const handleAutoBuildDetailedBook = async () => {
    if (productionItem && (generatedProduct || productionItem.fulfillment !== 'produce_apf')) return;
    if (productType !== 'ebook') return;
    const bi = activeProject.brandIntelligence;
    if (!bi.brand_name) {
      showNotification('Silakan isi Brand Intelligence minimal Brand Name terlebih dahulu.', 'error');
      return;
    }

    setAppState(prev => ({
      ...prev,
      isBuildingEbookIterative: true,
      currentBuildingChapterCount: 0,
      totalChaptersToBuild: config.chapters,
      buildingProgressMessage: 'Menganalisis Blueprint & Merancang Judul Bab...'
    }));
    setGeneratedProduct(null);

    try {
      let targetProductId = productionItem?.productId ?? `prod_${Date.now()}`;
      if (productionItem && onPrepareProduction) {
        const prepared = await onPrepareProduction(productionItem.itemId, 'ebook');
        targetProductId = prepared.productId;
      }
      // Step 1: Request list of chapters (JSON format)
      const listInstruction = "Anda adalah desainer kurikulum buku. Berikan output berupa JSON array of strings yang berisi usulan judul-judul bab buku yang unik (tanpa nomor bab) berdasarkan Brand Intelligence dan topik item.";
      const listPrompt = `Buatkan kurikulum berisi judul-judul bab untuk buku bertema: ${titleIdea || 'Buku Edukasi Premium'} berbasis niche ${bi.niche}. 
      Jumlah bab yang diinginkan: ${config.chapters}.
      Pastikan setiap judul bab fokus pada topik buku ini saja (tanpa mencampurkan isi bonus atau produk lain).
      Berikan output JSON murni tanpa markdown blocks lain.`;

      const response = await generateContent(withProductionBrief(listPrompt), listInstruction);
      updateApiTimestamp();

      let chapterTitles: string[] = [];
      try {
        const cleaned = response.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) {
          chapterTitles = parsed.map(t => String(t).trim()).filter(Boolean);
        }
      } catch (e) {
        chapterTitles = response.split('\n').map(t => t.replace(/^\d+\.\s*|- \s*/, '').trim()).filter(t => t.length > 5);
      }

      // Prevent duplicate or empty chapter titles
      const uniqueTitles: string[] = [];
      const seenTitles = new Set<string>();
      for (const title of chapterTitles) {
        const normalized = title.toLowerCase();
        if (title && !seenTitles.has(normalized)) {
          seenTitles.add(normalized);
          uniqueTitles.push(title);
        }
      }
      while (uniqueTitles.length < config.chapters) {
        uniqueTitles.push(`Pembahasan Lanjutan ${uniqueTitles.length + 1}`);
      }

      // Safeguard chapter count limits
      const finalChapters = uniqueTitles.slice(0, config.chapters);
      setAppState(prev => ({ ...prev, totalChaptersToBuild: finalChapters.length }));

      let completeEbookMarkdown = `# ${titleIdea || `${bi.brand_name} Masterclass`}\n\n`;
      completeEbookMarkdown += `*Sebuah E-Book Premium Persembahan dari ${bi.brand_name}*\n\n---\n\n`;
      completeEbookMarkdown += `## Daftar Isi\n\n`;
      finalChapters.forEach((t, index) => {
        completeEbookMarkdown += `${index + 1}. **Bab ${index + 1}: ${t}**\n`;
      });
      completeEbookMarkdown += `\n---\n\n`;

      const intensityLabel =
        config.toneIntensity < 30
          ? 'Sangat kasual, mengalir, penuh metafora hangat'
          : config.toneIntensity > 70
          ? 'Sangat formal, akademis, menggunakan standar textbook korporasi'
          : 'Profesional, berwibawa, mudah dipahami (Keseimbangan sempurna)';

      const depthWordTarget =
        config.depthLevel === 'Fundamental'
          ? 'secara padat, terstruktur, dan mendalam (sekitar 900-1200 kata)'
          : config.depthLevel === 'Masterclass'
          ? 'secara EKSTENSIF, KOMPREHENSIF & MASTERCLASS (minimal 2000-2800 kata)'
          : 'secara SANGAT MENDALAM (minimal 1500-2000 kata)';

      // Iteratively write each chapter
      for (let i = 0; i < finalChapters.length; i++) {
        const titleOfChapter = finalChapters[i];

        // Rate limit pacing wait
        if (i > 0) {
          const delayTime = (i + 1) % 3 === 0 ? 10 : 6;
          await waitWithCountdown(delayTime, `Menjeda antrean API agar tertib untuk Bab ${i + 1} dari ${finalChapters.length}...`);
          setAppState(prev => ({ ...prev, countdownData: null }));
        }

        setAppState(prev => ({
          ...prev,
          currentBuildingChapterCount: i + 1,
          buildingProgressMessage: `Menulis detail pembahasan mendalam untuk: Bab ${i + 1}: ${titleOfChapter}...`
        }));

        const writerInstruction = `Anda adalah Penulis Best-Seller Dunia yang sangat detail dan bernaung di bawah ${bi.brand_name}. 
        Gaya penulisan: ${bi.tone_of_voice || 'Direct, professional, authoritative'} (${intensityLabel}).
        Kedalaman Materi: ${config.depthLevel}.
        Bahasa: ${config.language === 'id' ? 'Bahasa Indonesia yang kaya, menarik, dan informatif' : 'Engaging, clean English'}.
        Kata kunci target yang harus didistribusikan secara alami: ${config.targetKeywords.trim() || 'Tidak ada target khusus'}.
        JANGAN gunakan kata atau frasa terlarang berikut: ${config.excludedPhrases.trim() || 'Tidak ada frasa terlarang'}.
        Fokuskan pembahasan hanya pada judul dan brief buku ini tanpa mencampurkan isi produk atau bonus lain, jangan menyisipkan CTA penjualan maupun kelangkaan palsu, dan jangan mengarang referensi atau klaim faktual palsu.`;

        const writerPrompt = `Tulis Bab ${i + 1} dengan judul "${titleOfChapter}" ${depthWordTarget}.
        Konteks buku:
        - Tema Utama: ${titleIdea || 'Buku Edukasi Masterclass'}
        - Niche: ${bi.niche}
        - Sasaran Pembaca: ${bi.target_audience}
        - Masalah Pembaca (Pain Points): ${bi.pain_points.join(', ')}
        - Hasil Sukses (Goals): ${bi.goals.join(', ')}

        Gunakan subheading Markdown (###) yang rapi, taktik penjelasan teoritis, analogi pemicu imajinasi, contoh atau studi kasus yang realistis (tandai sebagai ilustrasi bila bersifat simulasi), dan akhiri dengan lembar latihan kerja praktis khusus untuk Bab ${i + 1} ini. JANGAN membuat kesimpulan pendek, tuliskan Bab ini selengkap mungkin sesuai kedalaman ${config.depthLevel}.`;

        const chapterContent = (await generateContent(withProductionBrief(writerPrompt), writerInstruction)).trim();
        updateApiTimestamp();
        if (!chapterContent) {
          throw new Error(`Bab ${i + 1} menghasilkan konten kosong.`);
        }

        completeEbookMarkdown += `## Bab ${i + 1}: ${titleOfChapter}\n\n`;
        completeEbookMarkdown += `${chapterContent}\n\n---\n\n`;
      }

      // Clean closing section without fake scarcity or irrelevant sales pitch
      completeEbookMarkdown += `## Penutup & Langkah Penerapan\n\n`;
      completeEbookMarkdown += `Selamat telah menyelesaikan seluruh pembahasan dalam buku ini. Terapkan setiap langkah praktis secara bertahap sesuai konteks kebutuhan Anda bersama **${bi.brand_name}**.\n`;

      const titleOfProduct = productionItem?.title ?? getProductTitle(completeEbookMarkdown, `${bi.brand_name} Masterclass`);

      const newProd: Product = {
        id: targetProductId,
        projectId: activeProject.id,
        title: titleOfProduct,
        type: 'ebook',
        content: completeEbookMarkdown,
        productionConfig: { ...config },
        createdAt: Date.now(),
        coverImage: null,
        audioUrl: null,
        videoUrl: null,
        marketingKit: null,
        illustrations: []
      };

      await onSaveNewProduct(newProd);
      setGeneratedProduct(newProd);
      setActiveSubTab('content');
      showNotification('Buku premium super detail berhasil di-build bertahap!', 'success');

    } catch (err) {
      console.error(err);
      showNotification('Kesalahan saat melakukan inkubasi tulisan bab.', 'error');
    } finally {
      setAppState(prev => ({ 
        ...prev, 
        isBuildingEbookIterative: false,
        countdownData: null 
      }));
    }
  };

  // Extra AI tool calls
  const handleGenerateCover = async () => {
    if (!generatedProduct) return;
    setAppState(prev => ({ ...prev, isGeneratingImages: true }));
    showNotification('Gemini sedang merancang ilustrasi cover artistik premium...', 'info');

    try {
      const prompt = `A highly professional premium vector illustration for a book cover titled "${generatedProduct.title}". Style: Minimalist elegant luxury, clean colors, high-end branding representation for ${activeProject.brandIntelligence.brand_name}. No text.`;
      const url = await generateImage(generatedProduct.type === "ebook" ? "Create original premium cover art for "+JSON.stringify(generatedProduct.title)+". No text or logos. "+editorialVisualPrompt(activeProject.brandIntelligence.brand_name,activeProject.brandIntelligence.editorialKit) : prompt, "3:4");
      if (url) {
        const updated = { ...generatedProduct, coverImage: url };
        await onSaveNewProduct(updated);
        setGeneratedProduct(updated);
        showNotification('Cover digital premium bermutu tinggi berhasil dicor!', 'success');
      }
    } catch (e) {
      console.error(e);
      showNotification('Gagal membuat Cover.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isGeneratingImages: false }));
    }
  };

  const handleCreateMarketingKit = async () => {
    if (!generatedProduct) return;
    setAppState(prev => ({ ...prev, isGeneratingMarketingKit: true }));
    showNotification('Merancang sales copy & media sequence...', 'info');

    try {
      const systemInstruction = `Anda adalah Marketing Copywriter handal di Aladzan Corpora Ecosystem. 
      Tugas Anda adalah merangkai Sales Copywriting dan urutan surat promosi pembuka (marketing kit) untuk meluncurkan produk digital berikut.`;
      
      const prompt = `Buatkan Marketing Kit lengkap untuk produk digital ini:
      JUDUL: ${generatedProduct.title}
      FORMAT: ${generatedProduct.type}
      ISI SINGKAT: ${generatedProduct.content.substring(0, 800)}
      
      Output wajib mencakup:
      1. Formula Headline Penjualan (AIDA framework).
      2. 3 Email Penjualan Interaktif (Welcome, Value, Urgency).
      3. 5 Copywriting Promosi Sosial Media (LinkedIn & Instagram).`;

      const result = await generateContent(prompt, systemInstruction);
      updateApiTimestamp();
      if (result) {
        const updated = { ...generatedProduct, marketingKit: result };
        await onSaveNewProduct(updated);
        setGeneratedProduct(updated);
        showNotification('Marketing Copy Kit siap dijual!', 'success');
      }
    } catch (e) {
      console.error(e);
      showNotification('Gagal merangkai copy.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isGeneratingMarketingKit: false }));
    }
  };

  const handleCreateAudioOverview = async () => {
    if (!generatedProduct) return;
    setAppState(prev => ({ ...prev, isGeneratingAudio: true }));
    showNotification('AI sedang mensintesis podcast percakapan 2-pembicara...', 'info');

    try {
      const base64 = await generateAudioOverview(generatedProduct.content.substring(0, 3000));
      updateApiTimestamp();
      if (base64) {
        const url = 'data:audio/mp3;base64,' + base64;
        const updated = { ...generatedProduct, audioUrl: url };
        await onSaveNewProduct(updated);
        setGeneratedProduct(updated);
        showNotification('Audio Podcast Overview berhasil disintesis!', 'success');
      }
    } catch (e) {
      console.error(e);
      showNotification('Gagal mensintesis audio.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isGeneratingAudio: false }));
    }
  };

  const pdfOutput = useProductPdfPreview(() => showNotification('Pratinjau PDF gagal dibuat.', 'error'));

  const handleDownloadPDF = async () => {
    if (!generatedProduct) return;
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const productSnapshot = generatedProduct;
    const brandName = activeProject.brandIntelligence.brand_name;
    const niche = activeProject.brandIntelligence.niche;
    const watermark = pdfWatermark;

    setAppState(prev => ({ ...prev, isDownloadingPDF: true }));
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: pdfFormat === 'mobile' ? 'PDF HP' : 'PDF',
        buildPayload: async () => {
          return pdfOutput.loadPdf({ product: productSnapshot, brandName, niche, brandKit: activeProject.brandIntelligence.editorialKit, watermark, format: pdfFormat });
        },
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setAppState(prev => ({ ...prev, isDownloadingPDF: false }));
    }
  };

  const handleDownloadPromptTxt = async () => {
    if (!generatedProduct) return;
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const productSnapshot = generatedProduct;
    const brandName = activeProject.brandIntelligence.brand_name;

    setActionBusy(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: 'Prompt (.txt)',
        buildPayload: () =>
          generatePromptPackText({
            product: productSnapshot,
            brandName,
          }),
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadTemplateXlsx = async () => {
    if (!generatedProduct) return;
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const productSnapshot = generatedProduct;
    const brandName = activeProject.brandIntelligence.brand_name;

    setActionBusy(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: 'XLSX',
        buildPayload: () =>
          generateTemplateXlsx({
            product: productSnapshot,
            brandName,
          }),
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDownloadTemplateDocx = async () => {
    if (!generatedProduct) return;
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const productSnapshot = generatedProduct;
    const brandName = activeProject.brandIntelligence.brand_name;

    setActionBusy(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: 'DOCX',
        buildPayload: () =>
          generateProductDocx({
            product: productSnapshot,
            brandName,
          }),
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyRichText = () => {
    if (!generatedProduct) return;
    const cleanText = generatedProduct.content;
    navigator.clipboard.writeText(cleanText);
    showNotification('Markdown Konten Tersalin! Tempel langsung pada Google Docs.', 'success');
  };

  const buildProductBlueprint = () => {
    if (!generatedProduct) return null;

    return {
      blueprint_type: 'product_forge_blueprint',
      schema_version: '1.0.0',
      source_app: 'alco-product-forge',
      generated_at: new Date().toISOString(),
      project: {
        id: activeProject.id,
        name: activeProject.name,
        brand: activeProject.brandIntelligence
      },
      product: {
        id: generatedProduct.id,
        title: generatedProduct.title,
        type: generatedProduct.type,
        content_markdown: generatedProduct.content,
        marketing_kit: generatedProduct.marketingKit,
        cover_image: generatedProduct.coverImage,
        audio_preview_available: Boolean(generatedProduct.audioUrl)
      },
      recommended_next_steps: [
        'Review and finalize the product content and cover.',
        'Open ALCO Creative System to build a Meta Ads campaign and launch assets.',
        'Open ALCO Auto Motion only when a final launch video needs to be rendered.'
      ]
    };
  };

  const handleDownloadProductBlueprint = () => {
    const blueprint = buildProductBlueprint();
    if (!blueprint) return;
    const blob = new Blob([JSON.stringify(blueprint, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const safeTitle = generatedProduct!.title.toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'product';
    anchor.href = url;
    anchor.download = `${safeTitle}-product-blueprint.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showNotification('Product Blueprint siap diteruskan ke aplikasi ALCO berikutnya.', 'success');
  };

  const handleCopyLaunchBrief = async () => {
    const blueprint = buildProductBlueprint();
    if (!blueprint) return;
    const { brand } = blueprint.project;
    const brief = `LAUNCH BRIEF\nProduk: ${blueprint.product.title}\nFormat: ${blueprint.product.type}\nBrand: ${brand.brand_name}\nAudiens: ${brand.target_audience}\nMasalah: ${brand.pain_points.join('; ')}\nUSP: ${brand.usp.join('; ')}\nOffer: ${brand.offer}\n\nGunakan brief ini di ALCO Creative System untuk merancang campaign Meta Ads, atau di ALCO Auto Motion untuk merender video final.`;
    await navigator.clipboard.writeText(brief);
    showNotification('Launch brief tersalin. Lanjutkan produksi di ALCO Creative System atau Auto Motion.', 'success');
  };

  const handleContinueToAds = async () => {
    if (!generatedProduct) return;
    try {
      const raw = await createCompletionHandoff(activeProject, generatedProduct);
      const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'alco-forge-to-creative.json';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showNotification('Unduhan handoff ACS dimulai. Periksa file di folder unduhan.', 'info');
    } catch (error) {
      showNotification(error instanceof Error ? error.message : 'Ekspor handoff ACS gagal.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Concise Active Production Item Identity Banner */}
      {productionItem && (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 shadow-[var(--shadow)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {productionItem.placements.map((entry, idx) => (
                <span
                  key={`${entry.packageTitle}-${entry.role}-${idx}`}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[var(--accent3)] text-[var(--accent2)] border border-[var(--accent)]/20"
                >
                  {ROLE_LABELS[entry.role]} · {entry.packageTitle}
                </span>
              ))}
              <span
                className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md ${
                  productionItem.status === 'ready'
                    ? 'bg-[#10B981]/15 text-[#10B981]'
                    : productionItem.status === 'needs_review'
                    ? 'bg-[#F59E0B]/15 text-[#D97706] dark:text-[#FBBF24]'
                    : productionItem.status === 'in_progress'
                    ? 'bg-[#2563EB]/15 text-[#2563EB]'
                    : 'bg-[var(--surface2)] text-[var(--text2)] border border-[var(--border)]'
                }`}
              >
                {STATUS_LABELS[productionItem.status]}
              </span>
              {productType && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--surface2)] border border-[var(--border)] text-[var(--text2)]">
                  {PRODUCT_TYPE_LABELS[productType]}
                </span>
              )}
            </div>
            <h3 className="font-display text-base font-bold text-[var(--text)] truncate">
              {productionItem.title}
            </h3>
            <p className="text-xs text-[var(--text3)] leading-relaxed line-clamp-2">
              {productionItem.description || 'Brief item belum tersedia. Pastikan materi sesuai Brand Intelligence proyek.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {productionItem.status === 'needs_review' &&
              productionItem.fulfillment === 'produce_apf' &&
              (generatedProduct || productionItem.saved) &&
              onStartReplacement && (
                <button
                  type="button"
                  disabled={isGeneratingAny}
                  onClick={() => void handleStartReplacementClick()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] hover:bg-[var(--surface3)] disabled:opacity-50 text-xs font-semibold text-[var(--text)] transition-all cursor-pointer disabled:cursor-not-allowed"
                  title="Buat produk baru sambil mempertahankan hasil lama di Product Library"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#D97706]" />
                  <span>Produksi Pengganti</span>
                </button>
              )}

            {(generatedProduct || productionItem.fulfillment === 'external') &&
              onConfirmReady && (
                <button
                  type="button"
                  disabled={isGeneratingAny}
                  onClick={() => void handleConfirmReadyClick()}
                  title={generatedProduct?.type === "ebook" ? "Selesaikan Content QC dan Editorial QC pada panel ebook terlebih dahulu" : undefined}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    productionItem.status === 'ready'
                      ? 'border border-[#10B981]/30 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20'
                      : 'bg-[#10B981] hover:opacity-95 text-white shadow-sm'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {productionItem.status === 'ready'
                      ? 'Verifikasi Ulang Hasil'
                      : 'Konfirmasi Hasil Siap'}
                  </span>
                </button>
              )}

            {productionItem.nextItem && onSelectNextItem ? (
              <button
                type="button"
                disabled={isGeneratingAny}
                onClick={() => onSelectNextItem(productionItem.nextItem!.itemId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:cursor-not-allowed"
                title={`Lanjut ke: ${productionItem.nextItem.title}`}
              >
                <span className="truncate max-w-[160px]">
                  Berikutnya: {productionItem.nextItem.title}
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            ) : (
              onOpenReportModal && (
                <button
                  type="button"
                  disabled={isGeneratingAny}
                  onClick={onOpenReportModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-all cursor-pointer disabled:cursor-not-allowed"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Buka Laporan Produksi</span>
                </button>
              )
            )}

            {onExitProductionItem && (
              <button
                type="button"
                disabled={isGeneratingAny}
                onClick={onExitProductionItem}
                className="p-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] hover:bg-[var(--surface3)] disabled:opacity-50 text-[var(--text3)] hover:text-[var(--text)] transition-colors cursor-pointer disabled:cursor-not-allowed"
                title="Kembali ke mode generator standalone"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {productionItem && qcErrorMessage && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--error)]/30 bg-[var(--error)]/10 p-4 flex items-start justify-between gap-3 text-xs text-[var(--error)]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Konfirmasi Siap Ditolak oleh Quality Control</p>
              <div className="whitespace-pre-line leading-relaxed text-[11px]">
                {qcErrorMessage}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQcErrorMessage(null)}
            className="p-1 rounded-lg hover:bg-[var(--error)]/15 transition-colors cursor-pointer shrink-0"
            title="Tutup peringatan"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {productionItem?.fulfillment === 'external' ? (
        <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-8 shadow-[var(--shadow)] space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--accent3)] border border-[var(--border)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <ExternalLink className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-lg font-bold text-[var(--text)]">
                Item Pemenuhan Eksternal
              </h3>
              <p className="text-xs text-[var(--text3)]">
                Item ini dikelola di luar Product Forge dan tidak memerlukan generate konten AI di APF.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4 space-y-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
              Catatan Pemenuhan
            </p>
            <p className="text-sm text-[var(--text)]">
              {productionItem.externalNote || 'Belum ada catatan pemenuhan.'}
            </p>
          </div>
        </div>
      ) : (
      /* Configuration & Selection Panel */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column: Config Panel (4 Cols) */}
        <div className="lg:col-span-4 bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] space-y-6">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--text)] tracking-tight">Product Configurator</h3>
            <p className="text-xs text-[var(--text3)]">
              {productionItem?.fulfillment === 'existing_apf'
                ? 'Item ini terhubung dengan produk yang sudah tersimpan di Product Library.'
                : 'Sesuaikan output dan taktik pembuatan produk digital.'}
            </p>
          </div>

          {productionItem?.fulfillment === 'existing_apf' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] p-4 space-y-2 text-xs">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                  Produk Existing Terhubung
                </p>
                <p className="font-bold text-[var(--text)]">
                  {generatedProduct?.title || productionItem.title}
                </p>
                {productType && (
                  <p className="text-[var(--text2)]">
                    Format: {PRODUCT_TYPE_LABELS[productType]}
                  </p>
                )}
                <p className="text-[var(--text3)]">
                  Periksa preview di sebelah kanan lalu klik Konfirmasi Hasil Siap bila sudah sesuai.
                </p>
              </div>
            </div>
          ) : (
          <>
          {/* Product Type grid selector */}
          <div className="space-y-2">
            <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">PILIH FORMAT DIGITAL OUT</label>
            <div className="grid grid-cols-2 gap-2">
              {PRODUCT_TYPES_METADATA.map((meta) => {
                const IconComponent = meta.icon;
                const isSelected = productType === meta.type;
                return (
                  <button
                    key={meta.type}
                    type="button"
                    onClick={() => setProductType(meta.type)}
                    disabled={isFormatLocked || isGeneratingAny}
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all group cursor-pointer disabled:cursor-not-allowed ${
                      isSelected 
                        ? 'bg-[var(--accent3)] border-[var(--accent)] text-[var(--accent2)] ring-1 ring-[var(--accent)]' 
                        : 'bg-[var(--surface2)] border-[var(--border)] text-[var(--text2)] hover:border-[var(--text3)] disabled:opacity-60'
                    }`}
                  >
                    <IconComponent className={`w-4.5 h-4.5 transition-transform group-hover:scale-105 ${isSelected ? 'text-[var(--accent)]' : 'text-[var(--text3)]'}`} />
                    <span className="text-xs font-bold leading-none mt-1">{meta.label}</span>
                  </button>
                );
              })}
            </div>
            {productionItem && !productType && (
              <p className="text-[11px] text-[#D97706] dark:text-[#FBBF24] font-medium pt-1">
                Format belum ditentukan di rencana ACS. Pilih salah satu format di atas sebelum generate.
              </p>
            )}
          </div>

          {/* Form Specific Options */}
          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">IDE PRODUK / JUDUL DASAR</label>
              <input
                type="text"
                placeholder="misal: Rahasia Renovasi Estetik Tanpa Boncos"
                value={titleIdea}
                readOnly={!!productionItem}
                onChange={(e) => setTitleIdea(e.target.value)}
                className="w-full bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {productType && (
              <p className="text-[11px] text-[var(--text3)] leading-relaxed">
                {PRODUCT_PROFILES[productType].roleSummary}
              </p>
            )}

            {productType === 'ebook' && (
              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">JUMLAH BAB</label>
                  <span className="text-xs font-bold text-[var(--text)]">{config.chapters} Bab</span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="12"
                  value={config.chapters}
                  onChange={(e) => updateConfig('chapters', Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            {productType === 'workbook' && (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">JUMLAH LATIHAN</label>
                    <span className="text-xs font-bold text-[var(--text)]">{config.workbookExercises} Latihan</span>
                  </div>
                  <input
                    type="range"
                    min="3"
                    max="10"
                    value={config.workbookExercises}
                    onChange={(e) => updateConfig('workbookExercises', Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">JENIS LATIHAN</label>
                    <select
                      value={config.exerciseType}
                      onChange={(e) => updateConfig('exerciseType', e.target.value as ExerciseType)}
                      className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                    >
                      <option value="campuran">Campuran</option>
                      <option value="refleksi-terpandu">Refleksi Terpandu</option>
                      <option value="studi-kasus">Studi Kasus</option>
                      <option value="rencana-aksi">Rencana Aksi</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">RUANG JAWABAN</label>
                    <select
                      value={config.answerSpaceSize}
                      onChange={(e) => updateConfig('answerSpaceSize', e.target.value as AnswerSpaceSize)}
                      className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                    >
                      <option value="ringkas">Ringkas</option>
                      <option value="sedang">Sedang</option>
                      <option value="luas">Luas</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {productType === 'checklist' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">KATEGORI</label>
                      <span className="text-xs font-bold text-[var(--text)]">{config.checklistCategories}</span>
                    </div>
                    <input
                      type="range"
                      min="2"
                      max="8"
                      value={config.checklistCategories}
                      onChange={(e) => updateConfig('checklistCategories', Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between items-center">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">BUTIR / KATEGORI</label>
                      <span className="text-xs font-bold text-[var(--text)]">{config.itemsPerCategory}</span>
                    </div>
                    <input
                      type="range"
                      min="3"
                      max="12"
                      value={config.itemsPerCategory}
                      onChange={(e) => updateConfig('itemsPerCategory', Number(e.target.value))}
                      className="w-full accent-[var(--accent)]"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-xs text-[var(--text2)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includeFollowUp}
                    onChange={(e) => updateConfig('includeFollowUp', e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)] rounded cursor-pointer"
                  />
                  <span>Sertakan tabel tindak lanjut &amp; penanggung jawab</span>
                </label>
              </>
            )}

            {productType === 'sop' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">TAHAPAN PROSEDUR</label>
                    <span className="text-xs font-bold text-[var(--text)]">{config.sopSteps} Tahap</span>
                  </div>
                  <input
                    type="range"
                    min="3"
                    max="10"
                    value={config.sopSteps}
                    onChange={(e) => updateConfig('sopSteps', Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">CAKUPAN PERAN</label>
                  <select
                    value={config.sopRoleScope}
                    onChange={(e) => updateConfig('sopRoleScope', e.target.value as SopRoleScope)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                  >
                    <option value="individu">Pelaksana Tunggal</option>
                    <option value="tim-operasional">Tim Operasional</option>
                    <option value="lintas-divisi">Lintas Divisi</option>
                  </select>
                </div>
              </div>
            )}

            {productType === 'prompt-pack' && (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">JUMLAH PROMPT</label>
                    <span className="text-xs font-bold text-[var(--text)]">{config.promptCount} Prompt</span>
                  </div>
                  <input
                    type="range"
                    min="3"
                    max="15"
                    value={config.promptCount}
                    onChange={(e) => updateConfig('promptCount', Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">FOKUS SKENARIO</label>
                  <select
                    value={config.promptScenario}
                    onChange={(e) => updateConfig('promptScenario', e.target.value as PromptScenario)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                  >
                    <option value="umum">Umum Sesuai Topik</option>
                    <option value="konten-pemasaran">Konten &amp; Komunikasi</option>
                    <option value="operasional-bisnis">Operasional &amp; Keputusan</option>
                    <option value="riset-analisis">Riset &amp; Analisis</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-xs text-[var(--text2)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.includePromptExamples}
                    onChange={(e) => updateConfig('includePromptExamples', e.target.checked)}
                    className="h-4 w-4 accent-[var(--accent)] rounded cursor-pointer"
                  />
                  <span>Sertakan contoh input &amp; output ilustratif</span>
                </label>
              </>
            )}

            {productType === 'template-pack' && (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">JUMLAH TEMPLATE</label>
                    <span className="text-xs font-bold text-[var(--text)]">{config.templateCount} Template</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="6"
                    value={config.templateCount}
                    onChange={(e) => updateConfig('templateCount', Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">PERIODE</label>
                    <select
                      value={config.templatePeriod}
                      onChange={(e) => updateConfig('templatePeriod', e.target.value as TemplatePeriod)}
                      className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                    >
                      <option value="harian">Harian</option>
                      <option value="mingguan">Mingguan</option>
                      <option value="bulanan">Bulanan</option>
                      <option value="per-proyek">Per Proyek</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">BENTUK TEMPLATE</label>
                    <select
                      value={config.templateFormatStyle}
                      onChange={(e) => updateConfig('templateFormatStyle', e.target.value as TemplateFormatStyle)}
                      className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                    >
                      <option value="tabel-dan-formulir">Tabel &amp; Formulir</option>
                      <option value="tabel-pelacakan">Tabel Pelacakan</option>
                      <option value="formulir-terstruktur">Formulir Terstruktur</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">FOKUS FIELD / UNIT (OPSIONAL)</label>
                  <input
                    type="text"
                    placeholder="misal: waktu mulai/akhir, durasi, catatan"
                    value={config.templateFieldFocus}
                    onChange={(e) => updateConfig('templateFieldFocus', e.target.value)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl px-3 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                </div>
              </>
            )}

            {productType === 'mini-course' && (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">MODUL KURIKULUM</label>
                    <span className="text-xs font-bold text-[var(--text)]">{config.modules} Modul</span>
                  </div>
                  <input
                    type="range"
                    min="3"
                    max="10"
                    value={config.modules}
                    onChange={(e) => updateConfig('modules', Number(e.target.value))}
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">BENTUK EVALUASI</label>
                  <select
                    value={config.courseEvaluationType}
                    onChange={(e) => updateConfig('courseEvaluationType', e.target.value as CourseEvaluationType)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                  >
                    <option value="gabungan">Kuis &amp; Tugas Praktik</option>
                    <option value="kuis-mandiri">Kuis Mandiri</option>
                    <option value="tugas-praktik">Tugas Praktik</option>
                  </select>
                </div>
              </>
            )}

            {productType === 'lead-magnet' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">FOKUS MANFAAT</label>
                  <select
                    value={config.leadMagnetFocus}
                    onChange={(e) => updateConfig('leadMagnetFocus', e.target.value as LeadMagnetFocus)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                  >
                    <option value="panduan-cepat">Panduan Cepat</option>
                    <option value="kerangka-praktis">Kerangka Praktis</option>
                    <option value="studi-langkah">Contoh &amp; Langkah</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">PANJANG KONTEN</label>
                  <select
                    value={config.leadMagnetLength}
                    onChange={(e) => updateConfig('leadMagnetLength', e.target.value as LeadMagnetLength)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                  >
                    <option value="standar-taktis">Standar Taktis</option>
                    <option value="ultra-ringkas">Ultra-Ringkas</option>
                  </select>
                </div>
              </div>
            )}

            <div className={`grid gap-3 ${productType && PRODUCT_PROFILES[productType].controls.includes('depthLevel') ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">BAHASA OUT</label>
                <select
                  value={config.language}
                  onChange={(e) => updateConfig('language', e.target.value as 'id' | 'en')}
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                >
                  <option value="id">🇮🇩 Indonesia</option>
                  <option value="en">🇺🇸 English</option>
                </select>
              </div>

              {productType && PRODUCT_PROFILES[productType].controls.includes('depthLevel') && (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">KEDALAMAN MATERI</label>
                  <select
                    value={config.depthLevel}
                    onChange={(e) => updateConfig('depthLevel', e.target.value as DepthLevel)}
                    className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                  >
                    <option value="Fundamental">Fundamental</option>
                    <option value="Comprehensive">Comprehensive</option>
                    <option value="Masterclass">Masterclass (Deep)</option>
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex items-center gap-1 text-[11px] font-bold text-[var(--accent)] hover:underline cursor-pointer"
              >
                <Settings className="w-3 h-3" />
                {showAdvanced ? "Sembunyikan Pengaturan Lanjut" : "Tampilkan Pengaturan Lanjut"}
              </button>

              <AnimatePresence>
                {showAdvanced && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden space-y-3 pt-2"
                  >
                    <div className="space-y-1">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold tracking-wider text-[var(--text3)]">TONAL INTENSITY</label>
                        <span className="text-[10px] font-bold text-[var(--text2)]">{config.toneIntensity}% (Casual-Formal)</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={config.toneIntensity}
                        onChange={(e) => updateConfig('toneIntensity', Number(e.target.value))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[var(--text3)]">TARGET KEYWORDS (SEO/FOKUS)</label>
                      <input
                        type="text"
                        placeholder="kunci1, kata kunci 2, dll"
                        value={config.targetKeywords}
                        onChange={(e) => updateConfig('targetKeywords', e.target.value)}
                        className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[var(--text3)]">EXCLUDED PHRASES (KATA LARANGAN)</label>
                      <input
                        type="text"
                        placeholder="masukkan frasa dilarang"
                        value={config.excludedPhrases}
                        onChange={(e) => updateConfig('excludedPhrases', e.target.value)}
                        className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[var(--text3)]">PDF WATERMARK FOOTER (OPSIONAL)</label>
                      <input
                        type="text"
                        placeholder="Kosongkan agar dokumen pembeli bersih tanpa watermark"
                        value={pdfWatermark}
                        onChange={(e) => setPdfWatermark(e.target.value)}
                        className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Generate Submission Buttons */}
          <div className="space-y-2 pt-2">
            <button
              onClick={handleGenerate}
              disabled={isGeneratingAny || !productType || Boolean(productionItem && generatedProduct)}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[var(--accent)] hover:opacity-95 disabled:opacity-50 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-[var(--accent)]/15 cursor-pointer disabled:cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" />
              {appState.isGeneratingProduct ? 'Mentransmisi Ide...' : 'Manufaktur via AI'}
            </button>

            {productType === 'ebook' && (
              <button
                onClick={handleAutoBuildDetailedBook}
                disabled={isGeneratingAny || Boolean(productionItem && generatedProduct)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[var(--text)] text-[var(--surface)] hover:opacity-95 disabled:opacity-50 font-bold text-xs rounded-xl transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                <Zap className="w-4 h-4 text-[var(--gold)]" />
                {appState.isBuildingEbookIterative ? 'Menulis Bab...' : 'Deep Auto-Build Ebook'}
              </button>
            )}
          </div>
          </>
          )}
        </div>

        {/* Right Column: Output Interactive Display (8 Cols) */}
        <div className="lg:col-span-8 space-y-6 min-h-[500px]">
          
          <AnimatePresence mode="wait">
            {!generatedProduct ? (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-10 shadow-[var(--shadow)] flex flex-col items-center justify-center text-center space-y-4 min-h-[480px]"
              >
                <div className="w-16 h-16 bg-[var(--accent3)] rounded-full flex items-center justify-center border border-[var(--border)]">
                  <Wand2 className="w-8 h-8 text-[var(--accent)]" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-bold text-[var(--text)]">Siap Meluncurkan Produk Digital?</h3>
                  <p className="text-sm text-[var(--text2)] max-w-sm">
                    Mesin AI Product Forge dirancang untuk mengekstrak data Brand Intelligence aktif dari <strong>{activeProject.name}</strong> dan meremixnya menjadi modul berkelas tinggi.
                  </p>
                </div>
                {appState.isBuildingEbookIterative && (
                  <div className="w-full max-w-md bg-[var(--surface2)] p-4 border border-[var(--border)] rounded-xl space-y-2">
                    <div className="flex justify-between items-center text-xs font-bold">
                      <span className="text-[var(--accent)]">PROGRESS AUTO-BUILD</span>
                      <span>{appState.currentBuildingChapterCount} / {appState.totalChaptersToBuild} Bab</span>
                    </div>
                    <div className="h-2 bg-[var(--surface3)] rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-[var(--accent)] rounded-full transition-all duration-300" 
                        style={{ width: `${(appState.currentBuildingChapterCount / appState.totalChaptersToBuild) * 100}%` }}
                      />
                    </div>
                    <p className="text-[10px] text-[var(--text2)] italic animate-pulse">{appState.buildingProgressMessage}</p>
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key={generatedProduct.id}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="space-y-6"
              >
                {/* Result Control Bar */}
                <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4 shadow-[var(--shadow)] flex flex-wrap items-center justify-between gap-4">
                  
                  {/* Tabs selector */}
                  <div className="flex p-1 bg-[var(--surface2)] rounded-xl gap-1">
                    <button
                      onClick={() => setActiveSubTab('content')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${activeSubTab === 'content' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text3)] hover:text-[var(--text2)]'}`}
                    >
                      Materi Utama
                    </button>
                    <button
                      onClick={() => setActiveSubTab('marketing')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${activeSubTab === 'marketing' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text3)] hover:text-[var(--text2)]'}`}
                    >
                      Marketing Copy
                    </button>
                    <button
                      onClick={() => setActiveSubTab('assets')}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${activeSubTab === 'assets' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text3)] hover:text-[var(--text2)]'}`}
                    >
                      Aset Produk & Handoff
                    </button>
                  </div>

                  {generatedProduct.type === "ebook" && <ContentQualityPanel key={generatedProduct.id+"-content"} product={generatedProduct} brand={activeProject.brandIntelligence} scope={productionItem} onReview={productionItem ? setContentApproval : undefined} disabled={isGeneratingAny}/>}
                  {generatedProduct.type === "ebook" && <EditorialQualityPanel key={generatedProduct.id} product={generatedProduct} brand={activeProject.brandIntelligence} onReview={productionItem ? setEditorialReviewKey : undefined} disabled={isGeneratingAny}/>}
                  {/* Operational Export Actions */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleCopyRichText}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text2)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer"
                      title="Salin isi penuh ke clipboard"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Google Docs Copy
                    </button>

                    <select aria-label="Format PDF" value={pdfFormat} disabled={isGeneratingAny || pdfOutput.previewPending} onChange={(e) => setPdfFormat(e.target.value as 'a4' | 'mobile')} className="px-2 py-1.5 bg-[var(--surface2)] text-[var(--text)] border border-[var(--border)] rounded-lg text-xs">
                      <option value="a4">A4</option>
                      <option value="mobile">HP (9:16)</option>
                    </select>
                    {generatedProduct.type === 'ebook' && (
                      <button type="button" disabled={isGeneratingAny || pdfOutput.previewPending}
                        onClick={() => void pdfOutput.openPreview({ product: generatedProduct, brandName: activeProject.brandIntelligence.brand_name, brandKit: activeProject.brandIntelligence.editorialKit, niche: activeProject.brandIntelligence.niche, watermark: pdfWatermark, format: pdfFormat })}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                        {pdfOutput.previewPending ? 'Menyiapkan PDF…' : 'Pratinjau PDF'}
                      </button>
                    )}
                    {pdfOutput.preview && <ProductPdfPreview artifact={pdfOutput.preview} onClose={pdfOutput.closePreview} />}
                    <button
                      onClick={handleDownloadPDF}
                      disabled={isGeneratingAny}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--text)] text-[var(--surface)] hover:opacity-90 disabled:opacity-50 rounded-lg text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--gold)]" />
                      Unduh PDF
                    </button>

                    {generatedProduct.type === 'prompt-pack' && (
                      <button
                        onClick={handleDownloadPromptTxt}
                        disabled={isGeneratingAny}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] disabled:opacity-50 border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer disabled:cursor-not-allowed"
                        title="Unduh kumpulan prompt siap salin (.txt)"
                      >
                        <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                        Unduh Prompt (.txt)
                      </button>
                    )}

                    {generatedProduct.type === 'template-pack' && (
                      <>
                        <button
                          onClick={handleDownloadTemplateXlsx}
                          disabled={isGeneratingAny}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          title="Unduh spreadsheet Excel siap pakai (.xlsx)"
                        >
                          <Download className="w-3.5 h-3.5 text-[#10B981]" />
                          Unduh XLSX
                        </button>
                        <button
                          onClick={handleDownloadTemplateDocx}
                          disabled={isGeneratingAny}
                          className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                          title="Unduh dokumen Word siap edit (.docx)"
                        >
                          <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                          Unduh DOCX
                        </button>
                      </>
                    )}

                    <button
                      onClick={handleDownloadProductBlueprint}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text2)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer"
                      title="Unduh data produk untuk diteruskan ke aplikasi ALCO lain"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Blueprint Produk
                    </button>
                  </div>

                </div>

                {/* Sub Tab: Material Content */}
                {activeSubTab === 'content' && (
                  <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-8 shadow-[var(--shadow)] space-y-6">
                    {/* Visual representation of Product Layout for printing */}
                    <div id="pdf-content-container" ref={contentRef} className="prose dark:prose-invert max-w-full text-[var(--text)] leading-relaxed space-y-4">
                      
                      {/* Integrated Cover preview inside markdown */}
                      {generatedProduct.coverImage && (
                        <div className="flex justify-center my-6 no-print">
                          <div className="relative w-48 shadow-lg hover:scale-105 transition-transform rounded-xl overflow-hidden border border-[var(--border)]">
                            <img src={generatedProduct.coverImage} alt="Cover" className="w-full h-auto aspect-[3/4] object-cover" />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent flex flex-col justify-end p-4">
                              <span className="text-[8px] bg-[var(--gold)] text-black font-bold uppercase py-0.5 px-1.5 rounded w-fit mb-1">FRONT COVER</span>
                              <h4 className="text-[10px] font-bold text-white leading-tight uppercase line-clamp-2">{generatedProduct.title}</h4>
                            </div>
                          </div>
                        </div>
                      )}

                      <UnifiedDocumentPreview
                        markdown={generatedProduct.content}
                        productType={generatedProduct.type}
                        fallbackTitle={generatedProduct.title}
                        onCopyPrompt={(_text, label) =>
                          showNotification(`${label || 'Prompt'} tersalin ke clipboard!`, 'success')
                        }
                      />
                    </div>
                  </div>
                )}

                {/* Sub Tab: Marketing Kit Copy */}
                {activeSubTab === 'marketing' && (
                  <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-8 shadow-[var(--shadow)] space-y-6">
                    {!generatedProduct.marketingKit ? (
                      <div className="text-center py-10 space-y-4">
                        <ImageIcon className="w-12 h-12 text-[var(--text3)] mx-auto" />
                        <div>
                          <h4 className="text-sm font-bold text-[var(--text)]">Belum ada Marketing Kit untuk produk ini</h4>
                          <p className="text-xs text-[var(--text3)]">AI dapat mencetuskan headline promosi yang dikalibrasi AIDA berdasarkan produk baru di atas.</p>
                        </div>
                        <button
                          onClick={handleCreateMarketingKit}
                          disabled={isGeneratingAny}
                          className="px-4 py-2 bg-[var(--accent)] hover:opacity-90 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          {appState.isGeneratingMarketingKit ? 'Merangkai Sales Copy...' : 'Formulasikan Marketing Copy'}
                        </button>
                      </div>
                    ) : (
                      <div className="prose dark:prose-invert max-w-full text-[var(--text)]">
                        <div className="flex justify-between items-center mb-4 border-b border-[var(--border)] pb-2">
                          <span className="text-xs font-bold text-[var(--accent)] uppercase tracking-wider">Materi Copywriting Promosi</span>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(generatedProduct.marketingKit!);
                              showNotification('Marketing Kit tersalin!', 'success');
                            }}
                            className="p-1 hover:bg-[var(--surface2)] rounded text-[var(--text3)] hover:text-[var(--text)] flex items-center gap-1 text-[11px]"
                          >
                            <Copy className="w-3.5 h-3.5" /> Salin Copy
                          </button>
                        </div>
                        <UnifiedDocumentPreview
                          markdown={generatedProduct.marketingKit}
                          fallbackTitle={generatedProduct.title}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Sub Tab: Promos and Multimedia assets */}
                {activeSubTab === 'assets' && (
                  <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] space-y-6">
                    <h3 className="font-display font-medium text-sm text-[var(--text)] border-b border-[var(--border)] pb-2 flex items-center gap-1.5">
                      <Wand2 className="w-4 h-4 text-[var(--accent)]" /> Aset Produk &amp; Handoff Launch
                    </h3>

                    {generatedProduct.type === 'ebook' && onSaveEditorialIllustrations && <EditorialIllustrationPanel key={generatedProduct.id} product={generatedProduct} brand={activeProject.brandIntelligence} disabled={isGeneratingAny} onSave={onSaveEditorialIllustrations} onSaved={setGeneratedProduct} notify={showNotification}/>}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      
                      {/* Graphics Assets: ebook artwork is reviewed in the shared editorial panel. */}
                      {(generatedProduct.type !== 'ebook' || !onSaveEditorialIllustrations) && <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--surface2)] flex flex-col justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <ImageIcon className="w-4 h-4 text-[var(--accent)]" />
                            <h4 className="text-xs font-bold text-[var(--text)]">Premium Mockup Cover</h4>
                          </div>
                          <p className="text-[11px] text-[var(--text3)]">Visual 3D vector minimalis mewah untuk sampul salespage produk.</p>
                        </div>
                        <div className="mt-4">
                          {generatedProduct.coverImage ? (
                            <div className="flex gap-3 items-center">
                              <img src={generatedProduct.coverImage} className="w-14 h-18 object-cover rounded-lg border border-[var(--border)]" />
                              <button
                                onClick={handleGenerateCover}
                                disabled={isGeneratingAny}
                                className="px-3 py-1.5 bg-[var(--surface3)] hover:bg-[var(--border)] disabled:opacity-50 text-[var(--text2)] text-[10px] font-bold rounded-lg transition-all cursor-pointer disabled:cursor-not-allowed"
                              >
                                {appState.isGeneratingImages ? 'Regenerating...' : 'Regenerasi Cover'}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={handleGenerateCover}
                              disabled={isGeneratingAny}
                              className="w-full py-2 bg-[var(--accent)] disabled:opacity-50 text-white text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              {appState.isGeneratingImages ? 'Menggambar Cover...' : 'Manufaktur Cover Image'}
                            </button>
                          )}
                        </div>
                      </div>}

                      {/* Audio Synthesizer */}
                      <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--surface2)] flex flex-col justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Headphones className="w-4 h-4 text-[var(--success)]" />
                            <h4 className="text-xs font-bold text-[var(--text)]">Preview Audio Produk <span className="font-normal text-[var(--text3)]">(Opsional)</span></h4>
                          </div>
                          <p className="text-[11px] text-[var(--text3)]">Buat bonus atau preview audio setelah materi produk final. Ini bukan aset iklan utama.</p>
                        </div>
                        <div className="mt-4">
                          {generatedProduct.audioUrl ? (
                            <div className="space-y-2">
                              <audio src={generatedProduct.audioUrl} controls className="w-full h-8" />
                              <button
                                onClick={handleCreateAudioOverview}
                                disabled={isGeneratingAny}
                                className="w-full text-center text-[9px] text-[var(--text3)] hover:underline disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                              >
                                Buat Ulang Preview Audio
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={handleCreateAudioOverview}
                              disabled={isGeneratingAny}
                              className="w-full py-2 bg-[var(--success)]/10 text-[var(--success)] border border-[var(--success)]/20 hover:bg-[var(--success)]/15 disabled:opacity-50 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Headphones className="w-3.5 h-3.5" />
                              {appState.isGeneratingAudio ? 'Menjalankan Sintesis...' : 'Buat Preview Audio'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Launch handoff */}
                      <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--surface2)] flex flex-col justify-between md:col-span-2">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Video className="w-4 h-4 text-purple-500" />
                            <h4 className="text-xs font-bold text-[var(--text)]">Lanjutkan ke Produksi Launch</h4>
                          </div>
                          <p className="text-[11px] text-[var(--text3)]">Product Forge menyelesaikan produk. Bangun strategi Meta Ads di ALCO Creative System, lalu render video final di ALCO Auto Motion bila diperlukan.</p>
                        </div>
                        <div className="mt-4 flex flex-col sm:flex-row gap-3 items-center justify-between">
                          <div className="flex items-center gap-1.5 text-[10px] text-[var(--text2)] bg-[var(--surface3)] px-2.5 py-1.5 rounded-lg border border-[var(--border)]">
                            <AlertCircle className="w-3.5 h-3.5 text-neutral-500" />
                            Video tidak dirender di Product Forge agar strategi dan biaya tetap terkendali.
                          </div>
                          {!productionItem && <button
                            onClick={activeProject.sourceCreativeProjectId ? handleContinueToAds : handleCopyLaunchBrief}
                            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-bold rounded-lg transition-all flex items-center gap-1 shrink-0"
                          >
                            {activeProject.sourceCreativeProjectId ? <Video className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {activeProject.sourceCreativeProjectId ? 'Unduh Handoff ACS' : 'Salin Brief Launch'}
                          </button>}
                        </div>
                      </div>

                    </div>
                  </div>
                )}

              </motion.div>
            )}
          </AnimatePresence>

        </div>

      </div>
      )}

    </div>
  );
};
