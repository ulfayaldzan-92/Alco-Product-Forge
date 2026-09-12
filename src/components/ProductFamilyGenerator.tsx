/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Sparkles, 
  GitBranch, 
  BookOpen, 
  FileText, 
  Check, 
  Layers, 
  Wand2, 
  GraduationCap, 
  Zap, 
  Settings, 
  ChevronRight, 
  ArrowRight,
  RefreshCw,
  FolderPlus
} from 'lucide-react';
import { Project, ProductType, Product, ProductFamily, AppState } from '../types';
import { generateContent } from '../lib/gemini';

interface ProductFamilyGeneratorProps {
  activeProject: Project;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onSaveNewProduct: (product: Product) => void;
  showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
  updateApiTimestamp: () => void;
  checkAndApplySmartDelay: (message?: string) => Promise<void>;
  onTriggerParentTab: (tab: 'brand-intelligence' | 'product-generator' | 'product-family' | 'product-library', prefilledTitle?: string, prefilledType?: ProductType) => void;
}

const TYPE_ICONS: Record<ProductType, any> = {
  'ebook': BookOpen,
  'workbook': FileText,
  'checklist': Check,
  'sop': Layers,
  'prompt-pack': Wand2,
  'template-pack': Zap,
  'mini-course': GraduationCap,
  'lead-magnet': Settings
};

export const ProductFamilyGenerator: React.FC<ProductFamilyGeneratorProps> = ({
  activeProject,
  appState,
  setAppState,
  onSaveNewProduct,
  showNotification,
  updateApiTimestamp,
  checkAndApplySmartDelay,
  onTriggerParentTab
}) => {
  const [coreIdea, setCoreIdea] = useState('Move On Psychology');
  const [isGeneratingFamily, setIsGeneratingFamily] = useState(false);
  const [generatedFamily, setGeneratedFamily] = useState<ProductFamily | null>(null);

  const handleGenerateFamily = async () => {
    if (!coreIdea.trim()) {
      showNotification('Silakan isi ide produk sentral terlebih dahulu.', 'error');
      return;
    }

    const bi = activeProject.brandIntelligence;
    if (!bi.brand_name) {
      showNotification('Silakan isi Brand Intelligence minimal Brand Name terlebih dahulu.', 'error');
      return;
    }

    await checkAndApplySmartDelay("Mempersiapkan rute percabangan produk turunan...");
    setIsGeneratingFamily(true);
    setGeneratedFamily(null);

    const systemInstruction = `Anda adalah Senior Product Line Architect di Aladzan Corpora Ecosystem.
    Tugas Anda adalah memetakan ide produk sentral menjadi satu ekosistem lengkap berisi 6 produk turunan yang saling terhubung (Product Family) untuk memperluas jangkauan pasar brand.
    Brand Name: ${bi.brand_name}
    Niche: ${bi.niche}
    Target Audience: ${bi.target_audience}
    Tone: ${bi.tone_of_voice || 'Direct & professional'}
    Offer: ${bi.offer}

    Setiap item produk turunan harus memiliki jenis spesifik dari:
    - ebook
    - workbook
    - checklist
    - sop
    - prompt-pack
    - template-pack
    - mini-course
    - lead-magnet

    Hubungkan penawaran produk turunan ini dengan penawaran inti. Pastikan memberikan output dalam format JSON murni yang sesuai struktur berikut tanpa tambahan teks markdown lain diluar JSON:
    [
      {
        "type": "ebook",
        "title": "Judul Ebook Menarik dan Relevan",
        "description": "Deskripsi singkat isi e-book dan bagaimana hubungannya dengan memecahkan problem di ide sentral."
      }
    ]`;

    const prompt = `Ide Produk Sentral: "${coreIdea}"
    Analisa ide sentral ini dan rancang 6 produk turunan digital yang strategis bagi brand kami. Berikan respon dalam pola JSON array of objects yang valid dengan 6 produk berbeda.`;

    try {
      const response = await generateContent(prompt, systemInstruction);
      updateApiTimestamp();

      if (response) {
        const cleaned = response.replace(/```json|```/g, '').trim();
        const items = JSON.parse(cleaned);

        if (Array.isArray(items)) {
          const familyRecord: ProductFamily = {
            id: `fam_${Date.now()}`,
            projectId: activeProject.id,
            coreIdea: coreIdea.trim(),
            items: items.map(item => ({
              type: item.type as ProductType,
              title: item.title,
              description: item.description
            })),
            createdAt: Date.now()
          };

          setGeneratedFamily(familyRecord);
          showNotification('Ekosistem Product Family berhasil dipetakan secara terstruktur!', 'success');
        } else {
          showNotification('Format data dari AI tidak terbaca. Harap ulangi.', 'error');
        }
      }
    } catch (e) {
      console.error(e);
      showNotification('Gagal membuat Product Family. Coba ubah kata kunci ide Anda.', 'error');
    } finally {
      setIsGeneratingFamily(false);
    }
  };

  return (
    <div className="space-y-8">
      
      {/* Intro Panel */}
      <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)]">
        <div className="max-w-3xl space-y-4">
          <div>
            <div className="flex items-center gap-1 text-[var(--accent)] font-bold text-xs uppercase tracking-widest mb-1">
              <GitBranch className="w-4 h-4 text-[var(--accent)]" /> 
              Product Multiplier Engine
            </div>
            <h2 className="text-xl font-bold font-display text-[var(--text)] tracking-tight">Product Family Generator</h2>
            <p className="text-sm text-[var(--text2)] leading-relaxed mt-1">
              Masukkan satu ide produk sentral atau isu utama di bawah. Sistem AI Product Forge secara taktis akan memecah ide tersebut menjadi 6 tipe produk digital turunan strategis (e.g., Lead Magnet & SOP) yang memperkuat penetrasi brand <strong>{activeProject.brandIntelligence.brand_name}</strong>.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 max-w-2xl">
            <input
              type="text"
              placeholder="Ide Sentral (misal: Move On Psychology atau Panduan Cloud Server)"
              value={coreIdea}
              onChange={(e) => setCoreIdea(e.target.value)}
              className="flex-1 bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            />
            <button
              onClick={handleGenerateFamily}
              disabled={isGeneratingFamily}
              className="px-6 py-2.5 bg-[var(--accent)] hover:opacity-90 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 shrink-0"
            >
              <Sparkles className="w-4 h-4 animate-pulse" />
              {isGeneratingFamily ? 'Memetakan Ekosistem...' : 'Petakan Product Family'}
            </button>
          </div>
        </div>
      </div>

      {/* Visual Tree / Bento Map Representation */}
      <AnimatePresence mode="wait">
        {generatedFamily && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="space-y-6"
          >
            
            {/* Visual Center Anchor Node */}
            <div className="flex flex-col items-center justify-center relative py-4">
              <div className="h-10 w-[2px] bg-[var(--border)]" />
              <div className="bg-[var(--text)] border border-[var(--border)] text-[var(--surface)] font-display font-medium px-6 py-3 rounded-2xl shadow-lg flex items-center gap-2 z-10 hover:scale-105 transition-transform">
                <GitBranch className="w-4.5 h-4.5 text-[var(--gold)]" />
                <span>IDE PILAR SENTRAL: {generatedFamily.coreIdea}</span>
              </div>
              <div className="h-12 w-[2px] bg-[var(--border)]" />
            </div>

            {/* Downstream Derivative Nodes Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {generatedFamily.items.map((item, index) => {
                const IconComponent = TYPE_ICONS[item.type] || BookOpen;
                return (
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: index * 0.05 }}
                    className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-5 shadow-[var(--shadow)] flex flex-col justify-between group hover:border-[var(--accent)]/50 transition-colors"
                  >
                    <div className="space-y-3">
                      {/* Badge categorization representing type */}
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] bg-[var(--surface2)] text-[var(--text3)] font-bold uppercase py-1 px-2 rounded-lg border border-[var(--border)] group-hover:bg-[var(--accent3)] group-hover:text-[var(--accent2)] group-hover:border-[var(--accent)]/20 transition-all flex items-center gap-1">
                          <IconComponent className="w-3.5 h-3.5" />
                          {item.type}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--text3)]">ITEM #{index + 1}</span>
                      </div>

                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-[var(--text)] font-sans line-clamp-2 leading-snug group-hover:text-[var(--accent2)] transition-colors">
                          {item.title}
                        </h4>
                        <p className="text-[11px] text-[var(--text2)] leading-relaxed line-clamp-3">
                          {item.description}
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-[var(--border)]/60 pt-4 mt-4 flex items-center justify-between">
                      <span className="text-[10px] text-[var(--text3)] italic">Ready for manufacturing</span>
                      <button
                        onClick={() => onTriggerParentTab('product-generator', item.title, item.type)}
                        className="flex items-center gap-1 px-3 py-1.5 bg-[var(--surface2)] hover:bg-[var(--accent)] group-hover:bg-[var(--accent)] hover:text-white group-hover:text-white text-[var(--text2)] duration-200 font-bold text-[10px] rounded-lg transition-all"
                      >
                        Cetak Konten
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                  </motion.div>
                );
              })}
            </div>

          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
};
