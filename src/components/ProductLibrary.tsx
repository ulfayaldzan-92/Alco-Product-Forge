import { ContentQualityPanel } from './ContentQualityPanel';
import { EditorialQualityPanel } from './EditorialQualityPanel';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Folder, 
  FileText, 
  Trash2, 
  Download, 
  Copy, 
  BookOpen, 
  Layers, 
  Check, 
  Wand2, 
  GraduationCap, 
  Zap, 
  Settings, 
  Search, 
  Calendar,
  ChevronRight,
  ExternalLink,
  Tag,
  Headphones,
  Video
} from 'lucide-react';
import { Project, ProductType, Product } from '../types';
import { UnifiedDocumentPreview } from './UnifiedDocumentPreview';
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

interface ProductLibraryProps {
  activeProject: Project;
  products: Product[];
  onDeleteProduct: (id: string) => void;
  onSaveEditorialIllustrations?: SaveEditorialIllustrations;
  onSaveDesktopOutput?: DesktopProductOutputSaver;
  showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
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

export const ProductLibrary: React.FC<ProductLibraryProps> = ({
  activeProject,
  products,
  onDeleteProduct,
  onSaveEditorialIllustrations,
  onSaveDesktopOutput,
  showNotification
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<ProductType | 'all'>('all');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [previewTab, setPreviewTab] = useState<'content' | 'marketing'>('content');

  // Filter products by currently active project to keep data scoped!
  const filteredProducts = products.filter(p => {
    const isProjectMatch = p.projectId === activeProject.id;
    const isTypeMatch = filterType === 'all' || p.type === filterType;
    const isSearchMatch = p.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          p.content.toLowerCase().includes(searchQuery.toLowerCase());
    return isProjectMatch && isTypeMatch && isSearchMatch;
  });

  const [exportingLibrary, setExportingLibrary] = useState(false);
  const [pdfFormat, setPdfFormat] = useState<'a4' | 'mobile'>('a4');

  const pdfOutput = useProductPdfPreview(() => showNotification('Pratinjau PDF gagal dibuat.', 'error'));

  const handleDownloadPDF = async (product: Product) => {
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const brandName = activeProject.brandIntelligence.brand_name;
    const niche = activeProject.brandIntelligence.niche;

    setExportingLibrary(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: pdfFormat === 'mobile' ? 'PDF HP' : 'PDF',
        buildPayload: async () => {
          return pdfOutput.loadPdf({ product, brandName, niche, brandKit: activeProject.brandIntelligence.editorialKit, watermark: '', format: pdfFormat });
        },
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setExportingLibrary(false);
    }
  };

  const handleDownloadPromptTxt = async (product: Product) => {
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const brandName = activeProject.brandIntelligence.brand_name;

    setExportingLibrary(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: 'Prompt (.txt)',
        buildPayload: () =>
          generatePromptPackText({
            product,
            brandName,
          }),
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setExportingLibrary(false);
    }
  };

  const handleDownloadTemplateXlsx = async (product: Product) => {
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const brandName = activeProject.brandIntelligence.brand_name;

    setExportingLibrary(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: 'XLSX',
        buildPayload: () =>
          generateTemplateXlsx({
            product,
            brandName,
          }),
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setExportingLibrary(false);
    }
  };

  const handleDownloadTemplateDocx = async (product: Product) => {
    const projectSnapshot = captureProjectExportSnapshot(activeProject);
    const brandName = activeProject.brandIntelligence.brand_name;

    setExportingLibrary(true);
    try {
      await deliverProductExport({
        projectSnapshot,
        formatLabel: 'DOCX',
        buildPayload: () =>
          generateProductDocx({
            product,
            brandName,
          }),
        saveToDesktop: onSaveDesktopOutput,
        triggerBrowserDownload: triggerFileDownload,
        showNotification,
      });
    } finally {
      setExportingLibrary(false);
    }
  };

  const handleCopyMarkdown = (product: Product) => {
    navigator.clipboard.writeText(product.content);
    showNotification('Markdown Konten Tersalin!', 'success');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      
      {/* Left Column: List Catalog & Filter Tree (4 Cols) */}
      <div className="lg:col-span-4 bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] space-y-6">
        <div>
          <h3 className="font-display text-lg font-bold text-[var(--text)] tracking-tight">Product Archive</h3>
          <p className="text-xs text-[var(--text3)]">Daftar semua cetakan produk yang tersimpan di {activeProject.name}.</p>
        </div>

        {/* Filters */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-[var(--text3)]" />
            <input
              type="text"
              placeholder="Cari kata kunci..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl pl-9 pr-4 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">FILTER JENIS</label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as any)}
              className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
            >
              <option value="all">📁 Semua Jenis Produk</option>
              {Object.keys(TYPE_ICONS).map((type) => (
                <option key={type} value={type}>
                  🏷️ {type.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* List Catalog Items */}
        <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
          {filteredProducts.map((prod) => {
            const IconComponent = TYPE_ICONS[prod.type] || FileText;
            const isSelected = selectedProduct?.id === prod.id;
            return (
              <div
                key={prod.id}
                onClick={() => {
                  setSelectedProduct(prod);
                  setPreviewTab('content');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setSelectedProduct(prod);
                    setPreviewTab('content');
                  }
                }}
                role="button"
                tabIndex={0}
                className={`w-full p-4.5 rounded-xl border text-left flex items-start gap-3 transition-all relative cursor-pointer outline-none focus:ring-1 focus:ring-[var(--accent)] ${
                  isSelected 
                    ? 'bg-[var(--accent3)] border-[var(--accent)]' 
                    : 'bg-[var(--surface2)] border-[var(--border)] hover:border-[var(--text3)]'
                }`}
              >
                <div className={`p-2 rounded-lg ${isSelected ? 'bg-[var(--accent)] text-white' : 'bg-[var(--surface3)] text-[var(--text3)]'}`}>
                  <IconComponent className="w-4.5 h-4.5" />
                </div>
                <div className="flex-1 min-w-0 pr-6">
                  <h4 className="text-xs font-bold font-sans text-[var(--text)] line-clamp-1 leading-snug">{prod.title}</h4>
                  <p className="text-[10px] text-[var(--text3)] mt-1 flex items-center gap-1.5 font-mono">
                    <Calendar className="w-3 h-3" />
                    {new Date(prod.createdAt).toLocaleDateString('id-ID')}
                  </p>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (confirm(`Yakin ingin menghapus produk "${prod.title}"?`)) {
                      onDeleteProduct(prod.id);
                      if (selectedProduct?.id === prod.id) setSelectedProduct(null);
                    }
                  }}
                  className="absolute right-3.5 top-5 p-1 text-[var(--text3)] hover:text-[var(--error)] rounded-lg hover:bg-[var(--surface3)] transition-colors"
                  title="Hapus dari arsip"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          {filteredProducts.length === 0 && (
            <div className="text-center py-12 border border-dashed border-[var(--border)] rounded-xl bg-[var(--surface2)] text-xs text-[var(--text3)] italic">
              Tidak ada produk tersimpan di folder ini.
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Library Preview Workspace (8 Cols) */}
      <div className="lg:col-span-8 min-h-[500px]">
        
        <AnimatePresence mode="wait">
          {!selectedProduct ? (
            <div className="h-full bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-10 shadow-[var(--shadow)] flex flex-col items-center justify-center text-center space-y-4 min-h-[480px]">
              <Folder className="w-12 h-12 text-[var(--text3)]" />
              <div>
                <h3 className="font-display text-base font-bold text-[var(--text)]">Pilih produk kearsipan</h3>
                <p className="text-xs text-[var(--text3)]">Klik salah satu produk digital di panel kiri untuk membuka workspace peninjauan.</p>
              </div>
            </div>
          ) : (
            <motion.div
              key={selectedProduct.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="space-y-6"
            >
              
              {/* Workspace Action Bar */}
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-4 shadow-[var(--shadow)] flex flex-wrap items-center justify-between gap-4">
                
                {/* Information Header */}
                <div className="flex items-center gap-2">
                  <div className="w-2 relative flex items-center justify-center">
                    <span className="h-2 w-2 rounded-full bg-[var(--success)] animate-pulse" />
                  </div>
                  <div>
                    <span className="text-[10px] text-[var(--text3)] uppercase tracking-wider font-bold">WORKSPACE ARSIP</span>
                    <h4 className="text-xs font-bold line-clamp-1 text-[var(--text)] leading-none">{selectedProduct.title}</h4>
                  </div>
                </div>

                {selectedProduct.type === "ebook" && <ContentQualityPanel key={selectedProduct.id+"-content"} product={selectedProduct} brand={activeProject.brandIntelligence} disabled={exportingLibrary}/>}
                {selectedProduct.type === "ebook" && <EditorialQualityPanel key={selectedProduct.id} product={selectedProduct} brand={activeProject.brandIntelligence} disabled={exportingLibrary}/>}
                {/* Operations */}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleCopyMarkdown(selectedProduct)}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text2)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Markdown
                  </button>

                  <select aria-label="Format PDF" value={pdfFormat} disabled={exportingLibrary || pdfOutput.previewPending} onChange={(e) => setPdfFormat(e.target.value as 'a4' | 'mobile')} className="px-2 py-1.5 bg-[var(--surface2)] text-[var(--text)] border border-[var(--border)] rounded-lg text-xs">
                    <option value="a4">A4</option>
                    <option value="mobile">HP (9:16)</option>
                  </select>
                  {selectedProduct.type === 'ebook' && (
                      <button type="button" disabled={exportingLibrary || pdfOutput.previewPending}
                        onClick={() => void pdfOutput.openPreview({ product: selectedProduct, brandName: activeProject.brandIntelligence.brand_name, brandKit: activeProject.brandIntelligence.editorialKit, niche: activeProject.brandIntelligence.niche, watermark: '', format: pdfFormat })}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50">
                        {pdfOutput.previewPending ? 'Menyiapkan PDF…' : 'Pratinjau PDF'}
                      </button>
                    )}
                    {pdfOutput.preview && <ProductPdfPreview artifact={pdfOutput.preview} onClose={pdfOutput.closePreview} />}
                    <button
                    onClick={() => void handleDownloadPDF(selectedProduct)}
                    disabled={exportingLibrary}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--text)] text-[var(--surface)] hover:opacity-90 disabled:opacity-50 rounded-lg text-xs font-bold cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Download className="w-3.5 h-3.5 text-[var(--gold)]" />
                    Unduh PDF
                  </button>

                  {selectedProduct.type === 'prompt-pack' && (
                    <button
                      onClick={() => void handleDownloadPromptTxt(selectedProduct)}
                      disabled={exportingLibrary}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Unduh Prompt (.txt)
                    </button>
                  )}

                  {selectedProduct.type === 'template-pack' && (
                    <>
                      <button
                        onClick={() => void handleDownloadTemplateXlsx(selectedProduct)}
                        disabled={exportingLibrary}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5 text-[#10B981]" />
                        Unduh XLSX
                      </button>
                      <button
                        onClick={() => void handleDownloadTemplateDocx(selectedProduct)}
                        disabled={exportingLibrary}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                        Unduh DOCX
                      </button>
                    </>
                  )}
                </div>

              </div>

              {/* Multi-Tab Selector for Assets/Copies inside archive */}
              {(selectedProduct.marketingKit || selectedProduct.coverImage || selectedProduct.audioUrl || selectedProduct.videoUrl) && (
                <div className="flex p-1 bg-[var(--surface2)] border border-[var(--border)] rounded-xl gap-1 w-fit">
                  <button
                    onClick={() => setPreviewTab('content')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${previewTab === 'content' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text3)] hover:text-[var(--text2)]'}`}
                  >
                    Materi Inti
                  </button>
                  {selectedProduct.marketingKit && (
                    <button
                      onClick={() => setPreviewTab('marketing')}
                      className={`px-3 py-1 text-xs font-bold rounded-lg transition-all ${previewTab === 'marketing' ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text3)] hover:text-[var(--text2)]'}`}
                    >
                      Marketing Copy
                    </button>
                  )}
                </div>
              )}

              {/* Workspace Content Viewing */}
              <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-8 shadow-[var(--shadow)] space-y-6">
                
                {previewTab === 'content' ? (
                  <div className="space-y-6">
                    {selectedProduct.type === 'ebook' && onSaveEditorialIllustrations && <EditorialIllustrationPanel key={selectedProduct.id} product={selectedProduct} brand={activeProject.brandIntelligence} disabled={exportingLibrary} onSave={onSaveEditorialIllustrations} onSaved={product => setSelectedProduct(current => current?.id === product.id ? product : current)} notify={showNotification}/>}
                    {/* Cover Frame representation in library if available */}
                    {selectedProduct.coverImage && (selectedProduct.type !== 'ebook' || !onSaveEditorialIllustrations) && (
                      <div className="flex gap-4 items-center p-4 bg-[var(--surface2)] rounded-xl border border-[var(--border)]">
                        <img src={selectedProduct.coverImage} className="w-16 h-22 object-contain rounded-lg border border-[var(--border)] relative" />
                        <div className="space-y-1">
                          <span className="text-[9px] bg-[var(--gold)] text-black font-bold uppercase py-0.5 px-1.5 rounded">FRONT COVER GRAPHIC</span>
                          <h5 className="text-xs font-bold text-[var(--text)] mt-1">{selectedProduct.title}</h5>
                          <p className="text-[10px] text-[var(--text3)]">Visual mockup cover tersimpan aman di database lokal.</p>
                        </div>
                      </div>
                    )}

                    {/* Synthesized Audio & Video playback inside Archive */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {selectedProduct.audioUrl && (
                        <div className="p-3 bg-[var(--surface2)] border border-[var(--border)] rounded-xl space-y-1">
                          <span className="text-[9px] font-bold text-[var(--success)] uppercase flex items-center gap-1">
                            <Headphones className="w-3 h-3" /> Audio Overview Available
                          </span>
                          <audio src={selectedProduct.audioUrl} controls className="w-full h-8 mt-1" />
                        </div>
                      )}
                      
                      {selectedProduct.videoUrl && (
                        <div className="p-3 bg-[var(--surface2)] border border-[var(--border)] rounded-xl space-y-1">
                          <span className="text-[9px] font-bold text-purple-500 uppercase flex items-center gap-1">
                            <Video className="w-3 h-3" /> Visual Video Trailer HD
                          </span>
                          <video src={selectedProduct.videoUrl} controls className="w-full rounded-lg border border-[var(--border)] mt-1 h-32 object-cover" />
                        </div>
                      )}
                    </div>

                    <div className="max-w-full text-[var(--text)] leading-relaxed">
                      <UnifiedDocumentPreview
                        markdown={selectedProduct.content}
                        productType={selectedProduct.type}
                        fallbackTitle={selectedProduct.title}
                        onCopyPrompt={(_text, label) =>
                          showNotification(`${label || 'Prompt'} tersalin ke clipboard!`, 'success')
                        }
                      />
                    </div>
                  </div>
                ) : (
                  <div className="max-w-full text-[var(--text)] leading-relaxed">
                    <UnifiedDocumentPreview
                      markdown={selectedProduct.marketingKit || ''}
                      fallbackTitle={selectedProduct.title}
                    />
                  </div>
                )}

              </div>

            </motion.div>
          )}
        </AnimatePresence>

      </div>

    </div>
  );
};
