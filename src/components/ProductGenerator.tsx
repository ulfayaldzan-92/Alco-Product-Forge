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
  AlertCircle
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { Project, ProductType, Product, AppState } from '../types';
import { generateContent, generateAudioOverview, generateImage } from '../lib/gemini';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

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

interface ProductGeneratorProps {
  activeProject: Project;
  appState: AppState;
  setAppState: React.Dispatch<React.SetStateAction<AppState>>;
  onSaveNewProduct: (product: Product) => void;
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
  showNotification,
  waitWithCountdown,
  updateApiTimestamp,
  checkAndApplySmartDelay
}) => {
  // Generator UI Options
  const [productType, setProductType] = useState<ProductType>('ebook');
  const [titleIdea, setTitleIdea] = useState('');
  const [chapters, setChapters] = useState(6);
  const [modules, setModules] = useState(5);
  const [toneIntensity, setToneIntensity] = useState(50);
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [pageCount, setPageCount] = useState(10);
  const [pdfWatermark, setPdfWatermark] = useState('ALCO Product Forge Document');
  const [visualAssetOption, setVisualAssetOption] = useState<'none' | 'cover' | 'full'>('cover');
  const [depthLevel, setDepthLevel] = useState<'Fundamental' | 'Comprehensive' | 'Masterclass'>('Comprehensive');
  const [targetKeywords, setTargetKeywords] = useState('');
  const [excludedPhrases, setExcludedPhrases] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Active Outputs for current session
  const [generatedProduct, setGeneratedProduct] = useState<Product | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'content' | 'marketing' | 'assets'>('content');

  const contentRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const suggestedTitle = activeProject.brandIntelligence.offer_blueprint?.product_title || "";
    if (suggestedTitle) setTitleIdea(suggestedTitle);
  }, [activeProject.id]);

  const handleGenerate = async () => {
    const bi = activeProject.brandIntelligence;
    if (!bi.brand_name) {
      showNotification('Silakan isi Brand Intelligence minimal Brand Name terlebih dahulu.', 'error');
      return;
    }

    await checkAndApplySmartDelay("Mempersiapkan mesin pembuat produk digital...");
    setAppState(prev => ({ ...prev, isGeneratingProduct: true }));
    setGeneratedProduct(null);

    // Formulate Persona Tone dynamic scale
    const intensityLabel = toneIntensity < 30 ? 'Sangat kasual, mengalir, penuh metafora hangat' 
      : toneIntensity > 70 ? 'Sangat formal, akademis, menggunakan standar textbook korporasi' 
      : 'Profesional, berwibawa, mudah dipahami (Keseimbangan sempurna)';

    const systemInstruction = `Anda adalah Product Creation Director di Aladzan Corpora Ecosystem. 
    Peran Anda saat ini adalah spesialis pembuat produk digital premium menggunakan data Brand Intelligence dari:
    Brand Name: ${bi.brand_name}
    Niche: ${bi.niche}
    Target Audience: ${bi.target_audience}
    Tone of Voice: ${bi.tone_of_voice || 'Direct, professional, authoritative'}
    Positioning: ${bi.positioning}
    USP: ${bi.usp.join(', ')}
    Core Offer: ${bi.offer}
    Janji Produk: ${bi.offer_blueprint?.product_promise || 'Pastikan isi produk memberi manfaat yang jelas dan dapat diterapkan.'}
    Mekanisme Solusi: ${bi.offer_blueprint?.mechanism_or_solution || 'Jelaskan langkah praktis yang bisa diikuti pembeli.'}
    Bonus yang telah disetujui: ${(bi.offer_blueprint?.bonuses || []).join(', ') || 'Tidak ada bonus khusus.'}
    Upsell yang telah direncanakan: ${bi.offer_blueprint?.upsell || 'Belum ada.'}
    Batasan Offer: ${(bi.offer_blueprint?.constraints || []).join(' ')}

    Tugas Anda: Menghasilkan materi isi produk digital jenis "${productType}" yang SANGAT DETAIL, KOMPREHENSIF, & SIAP PAKAI/JUAL (bukan sekedar kerangka kosong).
    Lengkapi pembahasannya dengan sub-bab menyeluruh, penjelasan padat isi, dan latihan konkret.
    Gaya penulisan: ${intensityLabel}.
    Kedalaman Materi: ${depthLevel}.
    Bahasa: ${language === 'id' ? 'Bahasa Indonesia yang elegan, kaya, informatif, dan praktis' : 'Fluent, authoritative, and engaging English'}.
    Kata kunci target yang harus didistribusikan secara alami: ${targetKeywords || 'Tidak ada target khusus'}.
    JANGAN gunakan kata atau frasa terlarang berikut: ${excludedPhrases || 'Tidak ada frasa terlarang'}.`;

    const userPrompt = `Buatkan produk digital premium lengkap dari jenis "${productType.toUpperCase()}".
    Ide Spesifik / Judul Dasar: ${titleIdea ? `"${titleIdea}"` : 'Tentukan judul terbaik dan paling berkelas yang relevan dengan Brand Intelligence!'}
    
    INFORMASI STRUKTUR:
    - Jumlah Bab/Modul: ${productType === 'ebook' ? chapters : productType === 'mini-course' ? modules : 6} bab detail.
    - Setiap bab wajib diisi materi utuh dan mendalam, berbobot tinggi.
    - Sertakan bagian Kata Pengantar yang mengikat audiens berdasarkan masalah utama mereka (Pain Points: ${bi.pain_points.join(', ')}), dan tujuan sukses mereka (Goals: ${bi.goals.join(', ')}).
    - Berikan instruksi pengerjaan praktis di setiap bab agar produk bernilai tinggi.
    - Di bagian penutupan, hadirkan Call To Action (CTA) yang menggiring mereka menuju Core Offer: ${bi.offer}.
    - Pastikan isi utama benar-benar memenuhi Janji Produk. Jangan membuat klaim hasil atau bonus baru yang tidak ada dalam Offer Blueprint.
    - Jika bonus telah disetujui, sertakan bagian ringkas "Aset Bonus yang Menyertai Produk" yang menjelaskan fungsi setiap bonus tanpa mengubah janji atau harga.

    Tulis dalam format Markdown yang indah dan bersahabat untuk dibaca langsung oleh pembeli produk.`;

    try {
      const result = await generateContent(userPrompt, systemInstruction);
      updateApiTimestamp();

      if (result) {
        const titleOfProduct = getProductTitle(result, `${bi.brand_name} ${productType.toUpperCase()}`);
        
        const newProd: Product = {
          id: `prod_${Date.now()}`,
          projectId: activeProject.id,
          title: titleOfProduct,
          type: productType,
          content: result,
          createdAt: Date.now(),
          coverImage: null,
          audioUrl: null,
          videoUrl: null,
          marketingKit: null,
          illustrations: []
        };

        setGeneratedProduct(newProd);
        onSaveNewProduct(newProd);
        setActiveSubTab('content');
        showNotification('Produk digital berhasil dicor manual oleh AI Product Forge!', 'success');
      } else {
        showNotification('Mesin AI gagal mencetak konten. Coba lagi.', 'error');
      }
    } catch (err) {
      console.error(err);
      showNotification('Terjadi kegagalan koneksi AI.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isGeneratingProduct: false }));
    }
  };

  // Chapter-by-chapter Ebook Auto-builder (Deep generation using iterative writing)
  const handleAutoBuildDetailedBook = async () => {
    const bi = activeProject.brandIntelligence;
    if (!bi.brand_name) {
      showNotification('Silakan isi Brand Intelligence minimal Brand Name terlebih dahulu.', 'error');
      return;
    }

    setAppState(prev => ({
      ...prev,
      isBuildingEbookIterative: true,
      currentBuildingChapterCount: 0,
      totalChaptersToBuild: chapters,
      buildingProgressMessage: 'Menganalisis Blueprint & Merancang Judul Bab...'
    }));
    setGeneratedProduct(null);

    try {
      // Step 1: Request list of chapters (JSON format)
      const listInstruction = "Anda adalah desainer kurikulum buku. Berikan output berupa JSON array of strings yang berisi usulan judul-judul bab buku (tanpa nomor bab) berasarkan Brand Intelligence dan konsep.";
      const listPrompt = `Buatkan kurikulum berisi judul-judul bab untuk buku bertema: ${titleIdea || 'Buku Edukasi Premium'} berbasis niche ${bi.niche}. 
      Jumlah bab yang diinginkan: ${chapters}.
      Berikan output JSON murni tanpa markdown blocks lain.`;

      const response = await generateContent(listPrompt, listInstruction);
      updateApiTimestamp();

      let chapterTitles: string[] = [];
      try {
        const cleaned = response.replace(/```json|```/g, '').trim();
        chapterTitles = JSON.parse(cleaned);
      } catch (e) {
        chapterTitles = response.split('\n').map(t => t.replace(/^\d+\.\s*|- \s*/, '').trim()).filter(t => t.length > 5);
      }

      if (chapterTitles.length === 0) {
        chapterTitles = Array.from({ length: chapters }, (_, j) => `Bab ${j + 1}`);
      }

      // Safeguard chapter count limits
      const finalChapters = chapterTitles.slice(0, chapters);
      setAppState(prev => ({ ...prev, totalChaptersToBuild: finalChapters.length }));

      let completeEbookMarkdown = `# ${titleIdea || `${bi.brand_name} Masterclass`}\n\n`;
      completeEbookMarkdown += `*Sebuah E-Book Premium Persembahan dari ${bi.brand_name}*\n\n---\n\n`;
      completeEbookMarkdown += `## Daftar Isi\n\n`;
      finalChapters.forEach((t, index) => {
        completeEbookMarkdown += `${index + 1}. **Bab ${index + 1}: ${t}**\n`;
      });
      completeEbookMarkdown += `\n---\n\n`;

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
        Gaya penulisan: ${bi.tone_of_voice}.
        Bahasa: ${language === 'id' ? 'Bahasa Indonesia yang kaya, menarik, dan informatif' : 'Engaging, clean English'}.`;

        const writerPrompt = `Tulis Bab ${i + 1} dengan judul "${titleOfChapter}" secara SANGAT MENDALAM (minimal 1500-2000 kata).
        Konteks buku:
        - Tema Utama: ${titleIdea || 'Buku Edukasi Masterclass'}
        - Niche: ${bi.niche}
        - Sasaran Pembaca: ${bi.target_audience}
        - Masalah Pembaca (Pain Points): ${bi.pain_points.join(', ')}
        - Hasil Sukses (Goals): ${bi.goals.join(', ')}

        Gunakan taktik penjelasan teoritis, analogi pemicu imajinasi, studi kasus kehidupan nyata, dan akhiri dengan lembar latihan kerja praktis khusus untuk Bab ${i + 1} ini. JANGAN membuat kesimpulan pendek, tuliskan Bab ini selengkap mungkin.`;

        const chapterContent = await generateContent(writerPrompt, writerInstruction);
        updateApiTimestamp();

        completeEbookMarkdown += `## Bab ${i + 1}: ${titleOfChapter}\n\n`;
        completeEbookMarkdown += `${chapterContent}\n\n---\n\n`;
      }

      // Auto-append CTA and Offer
      completeEbookMarkdown += `## Penutup & Langkah Anda Selanjutnya\n\n`;
      completeEbookMarkdown += `Selamat atas ketekunan Anda menyelesaikan buku ini. Ingat, ilmu tanpa eksekusi adalah ilusi.\n\n`;
      completeEbookMarkdown += `Sebagai kelanjutan perjalanan transformasi Anda, kami menghadirkan penawaran eksklusif:\n\n`;
      completeEbookMarkdown += `### 🎁 ${bi.offer}\n\n`;
      completeEbookMarkdown += `Hubungi kami sekarang untuk mengambil kuota terbatas Anda dan tingkatkan level bisnis Anda bersama ${bi.brand_name}!\n`;

      const titleOfProduct = getProductTitle(completeEbookMarkdown, `${bi.brand_name} Masterclass`);

      const newProd: Product = {
        id: `prod_${Date.now()}`,
        projectId: activeProject.id,
        title: titleOfProduct,
        type: 'ebook',
        content: completeEbookMarkdown,
        createdAt: Date.now(),
        coverImage: null,
        audioUrl: null,
        videoUrl: null,
        marketingKit: null,
        illustrations: []
      };

      setGeneratedProduct(newProd);
      onSaveNewProduct(newProd);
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
      const url = await generateImage(prompt, "3:4");
      if (url) {
        const updated = { ...generatedProduct, coverImage: url };
        setGeneratedProduct(updated);
        onSaveNewProduct(updated);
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
        setGeneratedProduct(updated);
        onSaveNewProduct(updated);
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
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'audio/mp3' });
        const url = URL.createObjectURL(blob);
        const updated = { ...generatedProduct, audioUrl: url };
        setGeneratedProduct(updated);
        onSaveNewProduct(updated);
        showNotification('Audio Podcast Overview berhasil disintesis!', 'success');
      }
    } catch (e) {
      console.error(e);
      showNotification('Gagal mensintesis audio.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isGeneratingAudio: false }));
    }
  };

  const handleDownloadPDF = async () => {
    if (!generatedProduct) return;
    setAppState(prev => ({ ...prev, isDownloadingPDF: true }));
    showNotification('Mempersiapkan layout lembar PDF berkelas...', 'info');

    try {
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();

      // Clean metadata text setup
      pdf.setProperties({
        title: generatedProduct.title,
        subject: activeProject.brandIntelligence.niche,
        author: activeProject.brandIntelligence.brand_name
      });

      // Cover Page rendering directly
      if (generatedProduct.coverImage) {
        pdf.addImage(generatedProduct.coverImage, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
        
        // Solid aesthetic bottom box
        pdf.setFillColor(20, 18, 16);
        pdf.rect(0, pdfHeight * 0.70, pdfWidth, pdfHeight * 0.30, 'F');

        // Gold highlight border line
        pdf.setFillColor(184, 150, 90);
        pdf.rect(0, pdfHeight * 0.70, pdfWidth, 4, 'F');

        pdf.setTextColor(255, 255, 255);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(24);
        
        const splitTitle = pdf.splitTextToSize(generatedProduct.title.toUpperCase(), pdfWidth * 0.85);
        pdf.text(splitTitle, pdfWidth / 2, pdfHeight * 0.82, { align: 'center' });

        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(180, 180, 180);
        pdf.text(`PERSEMBAHAN DARI: ${activeProject.brandIntelligence.brand_name.toUpperCase()}`, pdfWidth / 2, pdfHeight * 0.94, { align: 'center' });
      } else {
        // Minimalist corporate cover if helper graphics isn't generated
        pdf.setFillColor(248, 246, 242);
        pdf.rect(0, 0, pdfWidth, pdfHeight, 'F');
        
        pdf.setFillColor(196, 168, 130);
        pdf.rect(20, 20, pdfWidth - 40, pdfHeight - 40, 'D');

        pdf.setTextColor(26, 23, 20);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(28);
        const splitTitle = pdf.splitTextToSize(generatedProduct.title, pdfWidth * 0.75);
        pdf.text(splitTitle, pdfWidth / 2, pdfHeight * 0.35, { align: 'center' });

        pdf.setFontSize(14);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(155, 126, 90);
        pdf.text(activeProject.brandIntelligence.niche, pdfWidth / 2, pdfHeight * 0.50, { align: 'center' });

        pdf.setFontSize(11);
        pdf.setFont('helvetica', 'italic');
        pdf.setTextColor(112, 104, 96);
        pdf.text(`Diproduksi secara instan oleh ALCO Product Forge`, pdfWidth / 2, pdfHeight * 0.80, { align: 'center' });
      }

      // Material pages printing
      // Break the markdown into chapters or logical pages for print formatting
      const mainMarkdown = generatedProduct.content;
      const rawPages = mainMarkdown.split(/## /);
      
      for (let i = 0; i < rawPages.length; i++) {
        const rawContent = rawPages[i].trim();
        if (!rawContent) continue;

        pdf.addPage();
        
        // Page background color cream
        pdf.setFillColor(252, 251, 249);
        pdf.rect(0, 0, pdfWidth, pdfHeight, 'F');

        // Header watermark
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.setTextColor(180, 175, 170);
        pdf.text(pdfWatermark.toUpperCase(), 20, 12);
        pdf.rect(20, 14, pdfWidth - 40, 0.2, 'F'); // Thin decorative line

        const printedContent = i === 0 ? rawContent : `## ${rawContent}`;
        pdf.setTextColor(40, 36, 30);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(10.5);

        // Splitting logic for safe pagination fits
        const textLines = pdf.splitTextToSize(printedContent, pdfWidth - 40);
        
        // If lines are bigger, print with multi-page flow checks
        let yPos = 25;
        for (let j = 0; j < textLines.length; j++) {
          if (yPos > pdfHeight - 20) {
            pdf.addPage();
            // Cream page back
            pdf.setFillColor(252, 251, 249);
            pdf.rect(0, 0, pdfWidth, pdfHeight, 'F');
            
            // Reapply headers
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(8);
            pdf.setTextColor(180, 175, 170);
            pdf.text(pdfWatermark.toUpperCase(), 20, 12);
            pdf.rect(20, 14, pdfWidth - 40, 0.2, 'F');

            yPos = 25;
          }
          const currentLine = textLines[j];
          if (currentLine.startsWith('## ') || currentLine.startsWith('# ')) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(16);
            yPos += 5;
            pdf.text(currentLine.replace(/#/g, '').trim(), 20, yPos);
            yPos += 8;
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(10.5);
          } else {
            pdf.text(currentLine, 20, yPos);
            yPos += 5.5;
          }
        }
      }

      pdf.save(`ALCO_Product_${generatedProduct.type}_${Date.now()}.pdf`);
      showNotification('PDF Berhasil Diunduh!', 'success');
    } catch (err) {
      console.error(err);
      showNotification('Gagal mengekspor PDF.', 'error');
    } finally {
      setAppState(prev => ({ ...prev, isDownloadingPDF: false }));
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

  const handleContinueToAds = () => {
    if (!generatedProduct || !activeProject.sourceCreativeProjectId) {
      showNotification('Produk ini tidak berasal dari Creative System. Gunakan Salin Brief Launch untuk meneruskan secara manual.', 'info');
      return;
    }

    try {
      const payload = {
        blueprint_type: 'product_forge_completion_handoff',
        schema_version: '1.0.0',
        source_app: 'alco-product-forge',
        source_creative_project_id: activeProject.sourceCreativeProjectId,
        completed_at: new Date().toISOString(),
        product: {
          id: generatedProduct.id,
          title: generatedProduct.title,
          type: generatedProduct.type,
          content_ready: Boolean(generatedProduct.content),
          cover_ready: Boolean(generatedProduct.coverImage),
          audio_preview_ready: Boolean(generatedProduct.audioUrl),
          marketing_kit_ready: Boolean(generatedProduct.marketingKit),
        },
        offer_blueprint: activeProject.brandIntelligence.offer_blueprint || null,
        brand_context: {
          brand_name: activeProject.brandIntelligence.brand_name,
          niche: activeProject.brandIntelligence.niche,
          target_audience: activeProject.brandIntelligence.target_audience,
          offer: activeProject.brandIntelligence.offer,
        },
      };
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      let binary = '';
      bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
      const handoff = btoa(binary);
      const baseUrl = localStorage.getItem('alco_creative_system_url') || 'http://localhost:5173/dashboard';
      window.open(`${baseUrl}${baseUrl.includes('?') ? '&' : '?'}product_handoff=${encodeURIComponent(handoff)}&source=product-forge`, '_blank');
      showNotification('Produk final dikirim. Lanjutkan ke persiapan iklan di Creative System.', 'success');
    } catch (error) {
      console.error(error);
      showNotification('Gagal mengirim produk final ke Creative System.', 'error');
    }
  };

  return (
    <div className="space-y-8">
      
      {/* Configuration & Selection Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Column: Config Panel (4 Cols) */}
        <div className="lg:col-span-4 bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] space-y-6">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--text)] tracking-tight">Product Configurator</h3>
            <p className="text-xs text-[var(--text3)]">Sesuaikan output dan taktik pembuatan produk digital.</p>
          </div>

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
                    className={`p-3 rounded-xl border text-left flex flex-col gap-1 transition-all group ${
                      isSelected 
                        ? 'bg-[var(--accent3)] border-[var(--accent)] text-[var(--accent2)] ring-1 ring-[var(--accent)]' 
                        : 'bg-[var(--surface2)] border-[var(--border)] text-[var(--text2)] hover:border-[var(--text3)]'
                    }`}
                  >
                    <IconComponent className={`w-4.5 h-4.5 transition-transform group-hover:scale-105 ${isSelected ? 'text-[var(--accent)]' : 'text-[var(--text3)]'}`} />
                    <span className="text-xs font-bold leading-none mt-1">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Form Specific Options */}
          <div className="space-y-4">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">IDE PRODUK / JUDUL DASAR</label>
              <input
                type="text"
                placeholder="misal: Rahasia Renovasi Estetik Tanpa Boncos"
                value={titleIdea}
                onChange={(e) => setTitleIdea(e.target.value)}
                className="w-full bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
              />
            </div>

            {productType === 'ebook' && (
              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">JUMLAH BAB</label>
                  <span className="text-xs font-bold text-[var(--text)]">{chapters} Bab</span>
                </div>
                <input
                  type="range"
                  min="4"
                  max="12"
                  value={chapters}
                  onChange={(e) => setChapters(Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            {productType === 'mini-course' && (
              <div className="space-y-1">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">MODUL KURIKULUM</label>
                  <span className="text-xs font-bold text-[var(--text)]">{modules} Modul</span>
                </div>
                <input
                  type="range"
                  min="3"
                  max="10"
                  value={modules}
                  onChange={(e) => setModules(Number(e.target.value))}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">BAHASA OUT</label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as 'id' | 'en')}
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                >
                  <option value="id">🇮🇩 Indonesia</option>
                  <option value="en">🇺🇸 English</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-widest text-[var(--accent)]">KEDALAMAN MATERI</label>
                <select
                  value={depthLevel}
                  onChange={(e) => setDepthLevel(e.target.value as any)}
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl py-2 px-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] cursor-pointer"
                >
                  <option value="Fundamental">Fundamental</option>
                  <option value="Comprehensive">Comprehensive</option>
                  <option value="Masterclass">Masterclass (Deep)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--border)] pt-4">
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="flex items-center gap-1 text-[11px] font-bold text-[var(--accent)] hover:underline"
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
                        <span className="text-[10px] font-bold text-[var(--text2)]">{toneIntensity}% (Casual-Formal)</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={toneIntensity}
                        onChange={(e) => setToneIntensity(Number(e.target.value))}
                        className="w-full accent-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[var(--text3)]">TARGET KEYWORDS (SEO/FOKUS)</label>
                      <input
                        type="text"
                        placeholder="kunci1, kata kunci 2, dll"
                        value={targetKeywords}
                        onChange={(e) => setTargetKeywords(e.target.value)}
                        className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[var(--text3)]">EXCLUDED PHRASES (KATA LARANGAN)</label>
                      <input
                        type="text"
                        placeholder="masukkan frasa dilarang"
                        value={excludedPhrases}
                        onChange={(e) => setExcludedPhrases(e.target.value)}
                        className="w-full bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-xl px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[9px] font-bold text-[var(--text3)]">PDF WATERMARK FOOTER</label>
                      <input
                        type="text"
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
              disabled={appState.isGeneratingProduct || appState.isBuildingEbookIterative}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-[var(--accent)] hover:opacity-95 disabled:opacity-50 text-white font-bold text-sm rounded-xl transition-all shadow-md shadow-[var(--accent)]/15"
            >
              <Sparkles className="w-4 h-4" />
              {appState.isGeneratingProduct ? 'Mentransmisi Ide...' : 'Manufaktur via AI'}
            </button>

            {productType === 'ebook' && (
              <button
                onClick={handleAutoBuildDetailedBook}
                disabled={appState.isGeneratingProduct || appState.isBuildingEbookIterative}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[var(--text)] text-[var(--surface)] hover:opacity-95 disabled:opacity-50 font-bold text-xs rounded-xl transition-all"
              >
                <Zap className="w-4 h-4 text-[var(--gold)]" />
                {appState.isBuildingEbookIterative ? 'Menulis Bab...' : 'Deep Auto-Build Ebook'}
              </button>
            )}
          </div>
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

                  {/* Operational Export Actions */}
                  <div className="flex gap-2">
                    <button
                      onClick={handleCopyRichText}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text2)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold"
                      title="Salin isi penuh ke clipboard"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Google Docs Copy
                    </button>

                    <button
                      onClick={handleDownloadPDF}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--text)] text-[var(--surface)] hover:opacity-90 rounded-lg text-xs font-bold"
                    >
                      <Download className="w-3.5 h-3.5 text-[var(--gold)]" />
                      Unduh PDF
                    </button>
                    <button
                      onClick={handleDownloadProductBlueprint}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--surface2)] text-[var(--text2)] hover:bg-[var(--surface3)] border border-[var(--border)] rounded-lg text-xs font-semibold"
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

                      <ReactMarkdown>{generatedProduct.content}</ReactMarkdown>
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
                          disabled={appState.isGeneratingMarketingKit}
                          className="px-4 py-2 bg-[var(--accent)] hover:opacity-90 text-white font-bold text-xs rounded-xl transition-all inline-flex items-center gap-1.5"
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
                        <ReactMarkdown>{generatedProduct.marketingKit}</ReactMarkdown>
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

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      
                      {/* Graphics Assets */}
                      <div className="border border-[var(--border)] rounded-xl p-4 bg-[var(--surface2)] flex flex-col justify-between">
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
                                disabled={appState.isGeneratingImages}
                                className="px-3 py-1.5 bg-[var(--surface3)] hover:bg-[var(--border)] text-[var(--text2)] text-[10px] font-bold rounded-lg transition-all"
                              >
                                {appState.isGeneratingImages ? 'Regenerating...' : 'Regenerasi Cover'}
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={handleGenerateCover}
                              disabled={appState.isGeneratingImages}
                              className="w-full py-2 bg-[var(--accent)] text-white text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              {appState.isGeneratingImages ? 'Menggambar Cover...' : 'Manufaktur Cover Image'}
                            </button>
                          )}
                        </div>
                      </div>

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
                                disabled={appState.isGeneratingAudio}
                                className="w-full text-center text-[9px] text-[var(--text3)] hover:underline"
                              >
                                Buat Ulang Preview Audio
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={handleCreateAudioOverview}
                              disabled={appState.isGeneratingAudio}
                              className="w-full py-2 bg-[var(--success)]/10 text-[var(--success)] border border-[var(--success)]/20 hover:bg-[var(--success)]/15 text-[10px] font-bold rounded-lg transition-all flex items-center justify-center gap-1"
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
                          <button
                            onClick={activeProject.sourceCreativeProjectId ? handleContinueToAds : handleCopyLaunchBrief}
                            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-bold rounded-lg transition-all flex items-center gap-1 shrink-0"
                          >
                            {activeProject.sourceCreativeProjectId ? <Video className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {activeProject.sourceCreativeProjectId ? 'Lanjut Siapkan Iklan' : 'Salin Brief Launch'}
                          </button>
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

    </div>
  );
};
