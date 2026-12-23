/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { ProductType } from '../types';

export const PDF_TYPOGRAPHY = {
  paragraph: { alignment: 'left' as 'left' | 'justify', afterMm: 2.2, maximumSpaceExpansion: 0.5, minimumFillForPartialJustify: 0.9 },
  cover: { imageTitlePt: 22, textTitlePt: 26, imageTitleLineMm: 9.5, textTitleLineMm: 11, imageNichePt: 11, textNichePt: 12 },
  heading: {
    sizePt: { 1: 17, 2: 14, 3: 11.5, 4: 10.5, 5: 10, 6: 9.5 },
    lineHeight: 1.35,
    majorBeforeMm: 4, minorBeforeMm: 2.5,
    majorAfterMm: 2.5, minorAfterMm: 1,
    keepWithNextMm: { heading: 14, table: 24, code: 22, body: 13 },
  },
  list: {
    nestingMm: 6, bulletMarkerMm: 6, orderedMarkerMm: 7.5,
    paragraphGapMm: 1.2, nestedGapMm: 0.8, itemGapMm: 1.8, checklistItemGapMm: 1.2, afterMm: 1.8,
  },
  quote: { sizeReductionPt: 0.5, paragraphGapMm: 1.5, afterMm: 2, minimumSpaceMm: 14 },
  table: { sizePt: 9.2, denseSizePt: 8.5, cellVerticalMm: 2.2, cellHorizontalMm: 2.5, rowMinMm: 6.5, blankRowMinMm: 8.5, afterMm: 5 },
  worksheet: { labelPt: 9.5, labelLineMm: 4.5, labelAfterMm: 2, lineGapMm: 7.5, afterMm: 2.5, labelMinimumSpaceMm: 12, lineBottomMm: 1.5 },
  code: { sizePt: 9, lineMm: 4.3, afterMm: 1.5, blockAfterMm: 2 },
  supporting: {
    runningPt: 8, footerPt: 8, coverBadgePt: 10, coverBrandPt: 11,
    compactBadgePt: 8.5, compactTitlePt: 18, compactNichePt: 9.5,
    compactBadgeAfterMm: 7, compactTitleLineMm: 7.5, compactNicheLineMm: 4.5, compactGapMm: 2, compactAfterMm: 7,
    captionPt: 8.5, captionAfterMm: 5, missingImagePt: 9, missingImageAfterMm: 7, imageAfterMm: 4,
    codeLabelPt: 8.5, codeVariablesPt: 7.5,
  },
  divider: { beforeMm: 2, afterMm: 5 },
  toc: { titlePt: 16, majorPt: 10.5, minorPt: 9.2, titleAfterMm: 4, ruleAfterMm: 9, majorRowMm: 6.8, minorRowMm: 5.5 },
};

export type PdfEditorialFormat = 'a4' | 'mobile';
export const MOBILE_PAGE_MM: [number, number] = [108, 192];

export interface ProductLayoutProfile {
  type: ProductType;
  sectionTreatment?: "rail" | "band" | "outline" | "rule";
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
  typography?: typeof PDF_TYPOGRAPHY & { headingFamily?: 'Lora' };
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
    typography: {
      ...PDF_TYPOGRAPHY,
      headingFamily: 'Lora',
      paragraph: { ...PDF_TYPOGRAPHY.paragraph, alignment: 'justify', afterMm: 3, maximumSpaceExpansion: 1.8 },
    },
  },
  workbook: {
    type: 'workbook',
    sectionTreatment: 'rail',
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
    sectionTreatment: 'outline',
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
    sectionTreatment: 'band',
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
    sectionTreatment: 'band',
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
    sectionTreatment: 'outline',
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
    sectionTreatment: 'band',
    label: 'Mini Course Outline',
    hasDedicatedCover: true,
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
    sectionTreatment: 'rail',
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

/** Same document model; mobile overrides presentation only. */
export function getPdfLayoutProfile(productType?: ProductType, format: PdfEditorialFormat = 'a4'): ProductLayoutProfile {
  const base = getProductLayoutProfile(productType);
  if (format === 'a4') return base;
  const typography = base.typography ?? PDF_TYPOGRAPHY;
  return {
    ...base,
    defaultOrientation: 'portrait',
    allowAutoLandscapeTables: false,
    marginMm: 10,
    bodyFontSizePt: 12,
    lineHeightMultiplier: 1.45,
    pageBreakBeforeMajorSections: false,
    typography: {
      ...typography,
      paragraph: { ...typography.paragraph, maximumSpaceExpansion: 1.1 },
      cover: { ...typography.cover, imageTitlePt: 18, textTitlePt: 21, imageTitleLineMm: 8, textTitleLineMm: 9, imageNichePt: 10, textNichePt: 10 },
      heading: { ...typography.heading, sizePt: { 1: 19, 2: 16, 3: 13, 4: 12, 5: 11.5, 6: 11 }, majorBeforeMm: 3 },
      list: { ...typography.list, nestingMm: 4 },
      table: { ...typography.table, sizePt: 10, denseSizePt: 10, cellHorizontalMm: 1.5, cellVerticalMm: 1.5 },
      toc: { ...typography.toc, majorPt: 12, minorPt: 11, majorRowMm: 7, minorRowMm: 6 },
    },
  };
}
