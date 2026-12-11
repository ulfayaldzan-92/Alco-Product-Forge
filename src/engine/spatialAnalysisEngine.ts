/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpatialContext {
  subjectBoxes: BoundingBox[];
  activeCaptionBox?: BoundingBox;
  canvasBounds: BoundingBox;
}

export interface SpatialEvaluationResult {
  renderDecision: boolean;
  finalBounds: BoundingBox;
  suppressionReason?: string;
  alternativesTried: string[];
}

/**
 * Evaluates spatial safety for visual layers using T03 adaptive composition order:
 * A. Preferred placement
 * B. Alternative placement
 * C. Compact presentation
 * D. Temporal separation
 * E. Suppression
 */
export function evaluateSpatialPlacement(
  candidateBounds: BoundingBox,
  context: SpatialContext,
  compactSupported: boolean = true
): SpatialEvaluationResult {
  const alternativesTried: string[] = [];

  // A. Preferred placement
  alternativesTried.push('PREFERRED_PLACEMENT');
  if (!isCollidingWithSubjectOrCaption(candidateBounds, context)) {
    return {
      renderDecision: true,
      finalBounds: candidateBounds,
      alternativesTried,
    };
  }

  // B. Alternative placement (shift y or x within safe corridor)
  alternativesTried.push('ALTERNATIVE_PLACEMENT');
  const shiftedBounds = findSafeAlternativePlacement(candidateBounds, context);
  if (shiftedBounds) {
    return {
      renderDecision: true,
      finalBounds: shiftedBounds,
      alternativesTried,
    };
  }

  // C. Compact presentation
  if (compactSupported) {
    alternativesTried.push('COMPACT_PRESENTATION');
    const compactBounds = scaleToCompact(candidateBounds, context);
    if (compactBounds && !isCollidingWithSubjectOrCaption(compactBounds, context)) {
      return {
        renderDecision: true,
        finalBounds: compactBounds,
        alternativesTried,
      };
    }
  }

  // D. Temporal separation (handled at composition engine level, marked here)
  alternativesTried.push('TEMPORAL_SEPARATION');

  // E. Suppression
  alternativesTried.push('SUPPRESSION');
  return {
    renderDecision: false,
    finalBounds: candidateBounds,
    suppressionReason: 'SPATIAL_CORRIDOR_UNSAFE',
    alternativesTried,
  };
}

function isCollidingWithSubjectOrCaption(bounds: BoundingBox, context: SpatialContext): boolean {
  if (context.activeCaptionBox && intersects(bounds, context.activeCaptionBox)) {
    return true;
  }
  for (const subject of context.subjectBoxes) {
    if (intersects(bounds, subject)) {
      return true;
    }
  }
  return false;
}

function intersects(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function findSafeAlternativePlacement(bounds: BoundingBox, context: SpatialContext): BoundingBox | null {
  // Try shifting upwards or downwards within canvas
  const offsets = [-50, 50, -100, 100];
  for (const offset of offsets) {
    const candidate = { ...bounds, y: bounds.y + offset };
    if (
      candidate.y >= 0 &&
      candidate.y + candidate.height <= context.canvasBounds.height &&
      !isCollidingWithSubjectOrCaption(candidate, context)
    ) {
      return candidate;
    }
  }
  return null;
}

function scaleToCompact(bounds: BoundingBox, context: SpatialContext): BoundingBox | null {
  const compact = {
    ...bounds,
    width: Math.max(120, Math.round(bounds.width * 0.75)),
    height: Math.max(40, Math.round(bounds.height * 0.75)),
  };
  if (!isCollidingWithSubjectOrCaption(compact, context)) {
    return compact;
  }
  return null;
}
