/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { FinalSceneRenderContract, VisualLayerCandidate } from './renderContract';
import { SpatialContext, evaluateSpatialPlacement } from './spatialAnalysisEngine';
import { resolveCandidateHeadline, resolveApprovedHeadline } from '../utils/headlineSanitizer';

export interface InternalVisualLayerInput {
  id: string;
  source: 'internal_layer' | 'visual_treatment';
  type: string;
  content: string;
  purpose: string;
  priority: number;
  startTime: number;
  endTime: number;
  bounds: { x: number; y: number; width: number; height: number };
}

/**
 * Composition Engine: Acts as the single authority for visual decisions (T02).
 * Normalizes internal visual layers and visual treatments into unified visual candidates.
 */
export class SceneCompositionEngine {
  private sceneId: string;
  private spatialContext: SpatialContext;

  constructor(sceneId: string, spatialContext: SpatialContext) {
    this.sceneId = sceneId;
    this.spatialContext = spatialContext;
  }

  public composeScene(
    rawHeadline: string,
    inputs: InternalVisualLayerInput[]
  ): FinalSceneRenderContract {
    // T01: Candidate headline resolver
    const candidateHeadline = resolveCandidateHeadline({ rawText: rawHeadline });

    // T02 & T03: Normalize and validate visual layers through spatial & temporal authority
    const normalizedLayers: VisualLayerCandidate[] = inputs.map(input => {
      const spatialEval = evaluateSpatialPlacement(input.bounds, this.spatialContext);

      return {
        id: input.id,
        source: input.source,
        templateType: input.type,
        content: input.content,
        semanticPurpose: input.purpose,
        priority: input.priority,
        startTime: input.startTime,
        endTime: input.endTime,
        spatialBounds: spatialEval.finalBounds,
        renderDecision: spatialEval.renderDecision,
        suppressionReason: spatialEval.suppressionReason,
        alternativeTried: spatialEval.alternativesTried,
      };
    });

    // Deduplicate or resolve overlapping identical messages
    const deduplicatedLayers = this.resolveDuplicateMessages(normalizedLayers);

    return {
      contractVersion: '1.0.0',
      sceneId: this.sceneId,
      timestamp: Date.now(),
      headline: {
        text: candidateHeadline.text,
        render: candidateHeadline.valid,
        suppressionReason: candidateHeadline.suppressionReason,
      },
      visualLayers: deduplicatedLayers,
      legacyTreatmentProjection: {
        activeLayersCount: deduplicatedLayers.filter(l => l.renderDecision).length,
      },
    };
  }

  private resolveDuplicateMessages(layers: VisualLayerCandidate[]): VisualLayerCandidate[] {
    const seenContent = new Set<string>();
    return layers.map(layer => {
      const key = `${layer.templateType}:${layer.content}`;
      if (seenContent.has(key)) {
        return {
          ...layer,
          renderDecision: false,
          suppressionReason: 'DUPLICATE_VISUAL_MESSAGE',
        };
      }
      seenContent.add(key);
      return layer;
    });
  }
}
