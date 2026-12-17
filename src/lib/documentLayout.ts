/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ProductType } from '../types';

export interface ProductLayoutProfile {
  type: ProductType;
  label: string;
  hasDedicatedCover: boolean;
  includeCoverOnlyWhenImagePresent: boolean;
  hasTableOfContents: boolean;
  pageBreakBeforeMajorSections: boolean;
  repeatTableHeaders: boolean;
  allowAutoLandscapeTables: boolean;
  highlightPromptBlocks: boolean;
  inkLightChecklist: boolean;
  avoidSplitShortExerciseBlocks: boolean;
  defaultOrientation: 'portrait' | 'landscape';
  marginMm: number;
  bodyFontSizePt: number;
  lineHeightMultiplier: number;
  justifyBody?: boolean;
  paragraphSpacingMm?: number;
}

export const PRODUCT_LAYOUT_PROFILES: Record<ProductType, ProductLayoutProfile> = {
  ebook: {
    type: 'ebook',
    label: 'Ebook Premium',
    hasDedicatedCover: true,
    includeCoverOnlyWhenImagePresent: false,
    hasTableOfContents: true,
    pageBreakBeforeMajorSections: true,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: false,
    inkLightChecklist: false,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 20,
    bodyFontSizePt: 10.5,
    lineHeightMultiplier: 1.5,
    justifyBody: true,
    paragraphSpacingMm: 3.0,
  },
  workbook: {
    type: 'workbook',
    label: 'Interactive Workbook',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: true,
    hasTableOfContents: false,
    pageBreakBeforeMajorSections: false,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: false,
    inkLightChecklist: true,
    avoidSplitShortExerciseBlocks: true,
    defaultOrientation: 'portrait',
    marginMm: 18,
    bodyFontSizePt: 10.5,
    lineHeightMultiplier: 1.48,
  },
  checklist: {
    type: 'checklist',
    label: 'Audit Checklist',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: false,
    hasTableOfContents: false,
    pageBreakBeforeMajorSections: false,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: false,
    inkLightChecklist: true,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 18,
    bodyFontSizePt: 10,
    lineHeightMultiplier: 1.42,
  },
  sop: {
    type: 'sop',
    label: 'Enterprise SOP',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: false,
    hasTableOfContents: false,
    pageBreakBeforeMajorSections: false,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: false,
    inkLightChecklist: true,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 18,
    bodyFontSizePt: 10,
    lineHeightMultiplier: 1.45,
  },
  'prompt-pack': {
    type: 'prompt-pack',
    label: 'Expert Prompt Pack',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: true,
    hasTableOfContents: false,
    pageBreakBeforeMajorSections: false,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: true,
    inkLightChecklist: false,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 18,
    bodyFontSizePt: 10,
    lineHeightMultiplier: 1.45,
  },
  'template-pack': {
    type: 'template-pack',
    label: 'Operational Templates',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: false,
    hasTableOfContents: false,
    pageBreakBeforeMajorSections: false,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: true,
    highlightPromptBlocks: false,
    inkLightChecklist: true,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 18,
    bodyFontSizePt: 10,
    lineHeightMultiplier: 1.42,
  },
  'mini-course': {
    type: 'mini-course',
    label: 'Mini Course Outline',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: true,
    hasTableOfContents: true,
    pageBreakBeforeMajorSections: true,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: false,
    inkLightChecklist: false,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 19,
    bodyFontSizePt: 10.5,
    lineHeightMultiplier: 1.48,
  },
  'lead-magnet': {
    type: 'lead-magnet',
    label: 'Lead Magnet Product',
    hasDedicatedCover: false,
    includeCoverOnlyWhenImagePresent: true,
    hasTableOfContents: false,
    pageBreakBeforeMajorSections: false,
    repeatTableHeaders: true,
    allowAutoLandscapeTables: false,
    highlightPromptBlocks: false,
    inkLightChecklist: true,
    avoidSplitShortExerciseBlocks: false,
    defaultOrientation: 'portrait',
    marginMm: 18,
    bodyFontSizePt: 10.5,
    lineHeightMultiplier: 1.45,
  },
};

export function getProductLayoutProfile(productType?: ProductType): ProductLayoutProfile {
  if (!productType || !(productType in PRODUCT_LAYOUT_PROFILES)) {
    return PRODUCT_LAYOUT_PROFILES.ebook;
  }
  return PRODUCT_LAYOUT_PROFILES[productType];
}
