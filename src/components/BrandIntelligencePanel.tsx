import { EDITORIAL_PRESETS, VISUAL_STYLES, resolveEditorialKit, validEditorialKit } from '../lib/editorialBrandKit';
import type { EditorialBrandKit, EditorialVisualStyle } from '../types';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Save, 
  Sparkles, 
  Plus, 
  Trash2, 
  TrendingUp, 
  Users, 
  Target, 
  ShieldAlert, 
  Lightbulb, 
  VolumeX, 
  DollarSign, 
  Bookmark,
  Check,
  Zap,
  Tag
} from 'lucide-react';
import { Project, BrandIntelligence } from '../types';
import { generateContent } from '../lib/gemini';

interface BrandIntelligencePanelProps {
  activeProject: Project;
  onUpdateBrandIntelligence: (bi: BrandIntelligence) => void;
  showNotification: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const BrandIntelligencePanel: React.FC<BrandIntelligencePanelProps> = ({
  activeProject,
  onUpdateBrandIntelligence,
  showNotification
}) => {
  const [localBi, setLocalBi] = useState<BrandIntelligence>({ ...activeProject.brandIntelligence });
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sync state when project changes
  useEffect(() => {
    setLocalBi({ ...activeProject.brandIntelligence });
  }, [activeProject]);

  const handleChange = (field: keyof BrandIntelligence, value: string) => {
    setLocalBi(prev => ({ ...prev, [field]: value }));
  };

  const handleArrayChange = (field: 'pain_points' | 'goals' | 'usp', index: number, value: string) => {
    setLocalBi(prev => {
      const updated = [...prev[field]];
      updated[index] = value;
      return { ...prev, [field]: updated };
    });
  };

  const handleAddArrayItem = (field: 'pain_points' | 'goals' | 'usp') => {
    setLocalBi(prev => ({
      ...prev,
      [field]: [...prev[field], '']
    }));
  };

  const handleRemoveArrayItem = (field: 'pain_points' | 'goals' | 'usp', index: number) => {
    setLocalBi(prev => {
      const updated = [...prev[field]];
      updated.splice(index, 1);
      return { ...prev, [field]: updated };
    });
  };

  const kit = localBi.editorialKit ?? resolveEditorialKit(localBi.brand_name);
  const updateKit = (patch: Partial<EditorialBrandKit>) => setLocalBi(prev => ({...prev,editorialKit:{...(prev.editorialKit ?? resolveEditorialKit(prev.brand_name)),...patch}}));
  const handleSave = () => {
    if (localBi.editorialKit && !validEditorialKit(localBi.editorialKit)) { showNotification("Kontras warna Brand Kit belum cukup. Pilih warna lebih gelap atau gunakan preset.", "error"); return; }
    setIsSaving(true);
    onUpdateBrandIntelligence(localBi);
    setTimeout(() => {
      setIsSaving(false);
      showNotification('Brand Intelligence berhasil disimpan ke Project database!', 'success');
    }, 400);
  };

  const handleEnhanceWithAI = async () => {
    if (!localBi.brand_name || !localBi.niche) {
      showNotification('Silakan isi Brand Name dan Niche terlebih dahulu untuk memandu AI.', 'error');
      return;
    }

    setIsEnhancing(true);
    showNotification('AI sedang memformulasikan Brand Intelligence secara holistik...', 'info');

    try {
      const systemInstruction = `Anda adalah Brand Intelligence Architect senior di Aladzan Corpora Ecosystem. 
      Tugas Anda adalah memperluas dan mengoptimalkan formulasi Brand Intelligence dari input terbatas yang diberikan user.
      Berikan respon dalam format JSON yang valid dengan properti yang tepat. Pastikan output JSON murni tanpa markdown blocks lain.`;

      const prompt = `Analisa profile brand berikut:\nBrand Name: ${localBi.brand_name}\nNiche: ${localBi.niche}\nTarget Audience: ${localBi.target_audience}\nPositioning: ${localBi.positioning}\n\nLengkapi dan optimalkan formulasi brand secara komprehensif. Berikan output dalam format JSON valid berikut:
      {
        "brand_name": "${localBi.brand_name}",
        "niche": "${localBi.niche}",
        "target_audience": "deskripsi detail audiens",
        "pain_points": ["point 1", "point 2", "point 3"],
        "goals": ["goal 1", "goal 2", "goal 3"],
        "usp": ["usp 1", "usp 2"],
        "positioning": "statement positioning",
        "tone_of_voice": "gaya bahasa",
        "offer": "core marketing offer premium"
      }`;

      const response = await generateContent(prompt, systemInstruction);
      if (response) {
        const cleaned = response.replace(/```json|```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        
        setLocalBi(prev => ({
          ...prev,
          project_name: activeProject.name,
          brand_name: parsed.brand_name || localBi.brand_name,
          niche: parsed.niche || localBi.niche,
          target_audience: parsed.target_audience || localBi.target_audience,
          pain_points: Array.isArray(parsed.pain_points) ? parsed.pain_points : localBi.pain_points,
          goals: Array.isArray(parsed.goals) ? parsed.goals : localBi.goals,
          usp: Array.isArray(parsed.usp) ? parsed.usp : localBi.usp,
          positioning: parsed.positioning || localBi.positioning,
          tone_of_voice: parsed.tone_of_voice || localBi.tone_of_voice,
          offer: parsed.offer || localBi.offer
        }));

        showNotification('Brand Intelligence berhasil ditingkatkan dengan AI!', 'success');
      }
    } catch (error) {
      console.error(error);
      showNotification('AI gagal meningkatkan data. Coba simpan manual.', 'error');
    } finally {
      setIsEnhancing(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Visual Header Panel */}
      <div className="bg-gradient-to-r from-[var(--accent3)] to-transparent border border-[var(--border)] rounded-2xl p-6 relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="z-10">
          <div className="flex items-center gap-2 mb-2 text-[var(--accent)] font-bold text-xs uppercase tracking-widest">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent)]"></span>
            </span>
            Brand Strategy Center
          </div>
          <h1 className="text-2xl font-bold font-display text-[var(--text)] tracking-tight">
            Intelligence Center — {activeProject.name}
          </h1>
          <p className="text-sm text-[var(--text2)] max-w-2xl mt-1 leading-relaxed">
            Formulasi intelijen brand yang aktif ini akan secara otomatis disuntikkan sebagai data sumbu bagi mesin AI Product Generator untuk merancang modul, SOP, materi, dan e-book yang presisi.
          </p>
        </div>
        <div className="flex z-10 gap-2 shrink-0">
          <button
            onClick={handleEnhanceWithAI}
            disabled={isEnhancing}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-[var(--accent)] hover:opacity-90 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition-all shadow-md shadow-[var(--accent)]/10"
          >
            <Sparkles className="w-3.5 h-3.5 animate-pulse" />
            {isEnhancing ? 'Menganalisis...' : 'Sempurnakan via AI'}
          </button>
          
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-4 py-2.5 bg-[var(--text)] hover:opacity-90 text-[var(--surface)] font-bold text-xs rounded-xl transition-all"
          >
            <Save className="w-3.5 h-3.5" />
            {isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </div>

      <section className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 space-y-4">
        <h3 className="text-sm font-bold text-[var(--text)]">Editorial Brand Kit</h3>
        <p className="text-xs text-[var(--text3)]">Identitas visual ebook A4 dan HP. Tidak mengubah materi atau membuat ulang gambar tersimpan.</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(EDITORIAL_PRESETS).map(([name,preset]) => <button key={name} type="button" onClick={()=>setLocalBi(prev=>({...prev,editorialKit:{...preset,style:kit.style,direction:kit.direction}}))} className="px-3 py-2 rounded-lg border border-[var(--border)] text-xs text-[var(--text)] capitalize"><span style={{backgroundColor:preset.accent}} className="inline-block w-3 h-3 rounded-full mr-2"/>{name}</button>)}
          <button type="button" onClick={()=>setLocalBi(prev=>({...prev,editorialKit:undefined}))} className="text-xs underline text-[var(--text3)]">Reset otomatis</button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {([['accent','Aksen'],['accentSoft','Panel'],['paper','Kertas']] as const).map(([key,label])=><label key={key} className="text-xs text-[var(--text2)] space-y-1"><span>{label}</span><input className="block w-full h-10 border rounded" type="color" value={(/^#[0-9a-f]{6}$/i.test(kit[key])?kit[key]:resolveEditorialKit(localBi.brand_name)[key])} onChange={e=>updateKit({[key]:e.target.value})}/></label>)}
        </div>
        <label className="block text-xs text-[var(--text2)]">Gaya ilustrasi<select className="block w-full border border-[var(--border)] bg-[var(--surface2)] rounded-lg p-2 mt-1" value={kit.style} onChange={e=>updateKit({style:e.target.value as EditorialVisualStyle})}>{Object.keys(VISUAL_STYLES).map(style=><option key={style} value={style}>{style}</option>)}</select></label>
        <label className="block text-xs text-[var(--text2)]">Arahan visual (opsional)<textarea maxLength={300} value={kit.direction||''} onChange={e=>updateKit({direction:e.target.value})} className="block w-full border border-[var(--border)] bg-[var(--surface2)] rounded-lg p-2 mt-1" placeholder="Contoh: hangat, natural, karakter keluarga Indonesia"/></label>
        {!validEditorialKit(kit) && <p className="text-xs text-red-600">Kontras tidak memenuhi batas 4,5:1. Perbaiki warna sebelum menyimpan.</p>}
        <div className="rounded-lg p-4" style={{backgroundColor:kit.paper,color:'#272e2a'}}><h4 className="font-serif text-lg font-bold" style={{color:kit.accent}}>Contoh hierarki editorial</h4><p className="text-sm mt-2">Paragraf ebook dengan warna teks yang konsisten.</p><div className="rounded p-3 mt-3 text-sm" style={{backgroundColor:kit.accentSoft,borderLeft:'4px solid '+kit.accent}}>Panel ringkasan dan diagram</div></div>
      </section>

      {/* Grid Formula Bento Layout */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Core Profile */}
        <div className="md:col-span-2 space-y-6">
          
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-2 mb-4">
              <Zap className="w-4 h-4 text-[var(--accent)]" /> Core Positioning
            </h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--text3)]">BRAND NAME</label>
                <input
                  type="text"
                  value={localBi.brand_name}
                  onChange={(e) => handleChange('brand_name', e.target.value)}
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] font-medium"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--text3)]">NICHE & CORE CATEGORY</label>
                <input
                  type="text"
                  value={localBi.niche}
                  onChange={(e) => handleChange('niche', e.target.value)}
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] font-medium"
                />
              </div>
            </div>

            <div className="space-y-1 pt-2">
              <label className="text-xs font-bold text-[var(--text3)]">POSITIONING STATEMENT</label>
              <textarea
                value={localBi.positioning}
                onChange={(e) => handleChange('positioning', e.target.value)}
                className="w-full h-24 bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] font-medium resize-none"
              />
            </div>
          </div>

          {/* Target Audience & Core Values */}
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-2 mb-4">
              <Users className="w-4 h-4" /> Market Alignment
            </h3>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--text3)]">TARGET AUDIENCE PROFILE</label>
              <textarea
                value={localBi.target_audience}
                onChange={(e) => handleChange('target_audience', e.target.value)}
                className="w-full h-20 bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl p-3 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--text3)]">TONE OF VOICE (GAYA BAHASA)</label>
                <input
                  type="text"
                  value={localBi.tone_of_voice}
                  onChange={(e) => handleChange('tone_of_voice', e.target.value)}
                  placeholder="Misal: Direct, Empathetic, Highly Tactical"
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-[var(--text3)]">CORE OFFER / JALUR MONETISASI</label>
                <input
                  type="text"
                  value={localBi.offer}
                  onChange={(e) => handleChange('offer', e.target.value)}
                  placeholder="Misal: Membership Premium, Course Akselerator"
                  className="w-full bg-[var(--surface2)] text-[var(--text)] text-sm border border-[var(--border)] rounded-xl px-3 py-2.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
              </div>
            </div>
          </div>

        </div>

        {/* Right Sidebar: Dynamic list array parameters (Pain Points, Goals, USP) */}
        <div className="space-y-6">
          
          {/* Pain Points */}
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] flex flex-col h-fit">
            <div className="flex items-center justify-between mb-3 border-b border-[var(--border)] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--error)]" /> Pain Points
              </h4>
              <button
                onClick={() => handleAddArrayItem('pain_points')}
                className="p-1 bg-[var(--surface2)] hover:bg-[var(--surface3)] rounded-lg text-[var(--text)]"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
              {localBi.pain_points.map((pt, index) => (
                <div key={index} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={pt}
                    onChange={(e) => handleArrayChange('pain_points', index, e.target.value)}
                    className="flex-1 bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <button
                    onClick={() => handleRemoveArrayItem('pain_points', index)}
                    className="p-1 hover:bg-[var(--surface2)] text-[var(--error)] rounded-lg"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {localBi.pain_points.length === 0 && (
                <p className="text-[11px] text-[var(--text3)] italic">TIdak ada pain points.</p>
              )}
            </div>
          </div>

          {/* Goals */}
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] flex flex-col h-fit">
            <div className="flex items-center justify-between mb-3 border-b border-[var(--border)] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-[var(--success)]" /> Core Goals
              </h4>
              <button
                onClick={() => handleAddArrayItem('goals')}
                className="p-1 bg-[var(--surface2)] hover:bg-[var(--surface3)] rounded-lg text-[var(--text)]"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
              {localBi.goals.map((gl, index) => (
                <div key={index} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={gl}
                    onChange={(e) => handleArrayChange('goals', index, e.target.value)}
                    className="flex-1 bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <button
                    onClick={() => handleRemoveArrayItem('goals', index)}
                    className="p-1 hover:bg-[var(--surface2)] text-[var(--error)] rounded-lg"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {localBi.goals.length === 0 && (
                <p className="text-[11px] text-[var(--text3)] italic">Tidak ada goals.</p>
              )}
            </div>
          </div>

          {/* USP */}
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-2xl p-6 shadow-[var(--shadow)] flex flex-col h-fit">
            <div className="flex items-center justify-between mb-3 border-b border-[var(--border)] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--accent)] flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5" /> Unique Selling Point
              </h4>
              <button
                onClick={() => handleAddArrayItem('usp')}
                className="p-1 bg-[var(--surface2)] hover:bg-[var(--surface3)] rounded-lg text-[var(--text)]"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
              {localBi.usp.map((us, index) => (
                <div key={index} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={us}
                    onChange={(e) => handleArrayChange('usp', index, e.target.value)}
                    className="flex-1 bg-[var(--surface2)] text-[var(--text)] text-xs border border-[var(--border)] rounded-lg px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  />
                  <button
                    onClick={() => handleRemoveArrayItem('usp', index)}
                    className="p-1 hover:bg-[var(--surface2)] text-[var(--error)] rounded-lg"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {localBi.usp.length === 0 && (
                <p className="text-[11px] text-[var(--text3)] italic">Tidak ada USP.</p>
              )}
            </div>
          </div>

        </div>

      </div>

    </div>
  );
};
