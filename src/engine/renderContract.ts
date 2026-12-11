/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SuppressionReason =
  | 'CAPTION_ONLY'
  | 'NONE'
  | 'NO_HEADLINE_TEXT'
  | 'SUBJECT_OVERLAP'
  | 'CAPTION_RESERVATION_CONFLICT'
  | 'TEMPORAL_COLLISION'
  | 'SPATIAL_CORRIDOR_UNSAFE';

export interface VisualLayerCandidate {
  id: string;
  source: 'internal_layer' | 'visual_treatment';
  templateType: string;
  content: string;
  semanticPurpose: string;
  priority: number;
  startTime: number;
  endTime: number;
  spatialBounds: { x: number; y: number; width: number; height: number };
  renderDecision: boolean;
  suppressionReason?: SuppressionReason | string;
  alternativeTried?: string[];
}

export interface FinalSceneRenderContract {
  contractVersion: string;
  sceneId: string;
  timestamp: number;
  headline: {
    text: string;
    render: boolean;
    suppressionReason?: SuppressionReason | string;
  };
  visualLayers: VisualLayerCandidate[];
  legacyTreatmentProjection?: any;
}

export function createIdempotentRenderContract(
  sceneId: string,
  headlineIntent: { rawText: string },
  candidates: VisualLayerCandidate[]
): FinalSceneRenderContract {
  const candidateRes = headlineIntent.rawText ? { text: headlineIntent.rawText.trim(), render: true } : { text: '', render: false, suppressionReason: 'NO_HEADLINE_TEXT' };

  return {
    contractVersion: '1.0.0',
    sceneId,
    timestamp: Date.now(),
    headline: candidateRes,
    visualLayers: candidates,
  };
}
