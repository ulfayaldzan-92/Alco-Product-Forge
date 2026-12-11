/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface HeadlineIntent {
  rawText: string;
  typographyRole?: string;
  semanticGuard?: boolean;
}

export interface CandidateHeadlineResult {
  text: string;
  valid: boolean;
  suppressionReason?: string;
}

export interface FinalSceneRenderContract {
  headline?: {
    text: string;
    render: boolean;
    suppressionReason?: string;
  };
  visualLayers?: any[];
}

/**
 * Candidate headline resolver: Reads typography intent and candidate text.
 * Does NOT read old final contract suppression state.
 */
export function resolveCandidateHeadline(intent: HeadlineIntent): CandidateHeadlineResult {
  if (!intent.rawText || !intent.rawText.trim()) {
    return { text: '', valid: false, suppressionReason: 'NO_HEADLINE_TEXT' };
  }
  const cleaned = intent.rawText.trim().replace(/\s+/g, ' ');
  return {
    text: cleaned,
    valid: true,
  };
}

/**
 * Approved headline resolver: Reads decisions from FinalSceneRenderContract.
 * Respects render: false, CAPTION_ONLY, NONE, and semantic suppression.
 */
export function resolveApprovedHeadline(contract: FinalSceneRenderContract): { text: string; render: boolean; suppressionReason?: string } {
  if (!contract.headline) {
    return { text: '', render: false, suppressionReason: 'NONE' };
  }
  if (!contract.headline.render) {
    return {
      text: contract.headline.text || '',
      render: false,
      suppressionReason: contract.headline.suppressionReason || 'SUPPRESSED',
    };
  }
  return {
    text: contract.headline.text,
    render: true,
  };
}
