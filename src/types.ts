/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ProductType = 
  | 'ebook' 
  | 'workbook' 
  | 'checklist' 
  | 'sop' 
  | 'prompt-pack' 
  | 'template-pack' 
  | 'mini-course' 
  | 'lead-magnet';

export type EditorialVisualStyle = "editorial" | "realistic" | "minimal" | "playful";
export interface EditorialBrandKit {
  accent: string;
  accentSoft: string;
  paper: string;
  style: EditorialVisualStyle;
  direction?: string;
}

export interface BrandIntelligence {
  editorialKit?: EditorialBrandKit;
  project_name: string;
  brand_name: string;
  niche: string;
  target_audience: string;
  pain_points: string[];
  goals: string[];
  usp: string[];
  positioning: string;
  tone_of_voice: string;
  offer: string;
  offer_blueprint?: {
    product_title: string;
    product_promise: string;
    mechanism_or_solution: string;
    price: string;
    bonuses: string[];
    upsell: string;
    guarantee: string;
    constraints: string[];
  };
}

export interface Project {
  id: string; // e.g. 'aladzan-corpora', 'nasru', 'rumafix', or random UUID
  name: string;
  sourceCreativeProjectId?: string;
  ecosystemProjectId?: string;
  projectOutputBinding?: string;
  productionWorkspace?: Workspace;
  offerHandoff?: { id?: string; checksum?: string; fingerprint: string; productType: ProductType };
  brandIntelligence: BrandIntelligence;
  createdAt: number;
  updatedAt: number;
}

export interface EditorialIllustration {
  visualKey?: string;
  anchorId: string;
  contextKey: string;
  caption: string;
  dataUrl: string;
}

export interface Product {
  id: string;
  projectId: string;
  title: string;
  type: ProductType;
  content: string; // Markdown generated content
  createdAt: number;
  coverImage: string | null;
  audioUrl: string | null;
  videoUrl: string | null;
  marketingKit: string | null;
  illustrations: string[];
  editorialIllustrations?: EditorialIllustration[];
  /** Immutable generation requirements; absent on legacy/imported products. */
  productionConfig?: import("./lib/productProfiles").ProductProfileConfig;
}

export interface ProductFamily {
  id: string;
  projectId: string;
  coreIdea: string;
  items: { 
    type: ProductType; 
    title: string; 
    description: string; 
    generatedProductId?: string; // Links to a generated Product if the user clicked "Generate Content" on it
  }[];
  createdAt: number;
}

export interface AppState {
  theme: 'light' | 'dark';
  selectedProjectId: string | null;
  activeTab: 'brand-intelligence' | 'product-generator' | 'product-family' | 'product-library';
  isGeneratingProduct: boolean;
  isBuildingEbookIterative: boolean;
  currentBuildingChapterCount: number;
  totalChaptersToBuild: number;
  buildingProgressMessage: string;
  isGeneratingAudio: boolean;
  isGeneratingVideo: boolean;
  isGeneratingImages: boolean;
  isGeneratingMarketingKit: boolean;
  isDownloadingPDF: boolean;
  lastApiCallTime: number;
  notification: { message: string; type: 'success' | 'error' | 'info' } | null;
  countdownData: { seconds: number; message: string; onComplete: () => void } | null;
}
import type { Workspace } from './lib/productionWorkspace';
