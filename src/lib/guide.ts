/**
 * guide.ts — build the darktable step-by-step guide from a DtGrade.
 *
 * Pure function: no DOM access.
 * Stub: signatures in place, implementations to follow in Milestone 4.
 */

import type { DtGrade, HarmonyScheme, ZoneColor, Zone } from '../types.js';

export type GuideSection = {
  title: string;
  content: string;
};

export type GuideContext = {
  scheme: HarmonyScheme;
  zoneColors: Record<Zone, ZoneColor>;
  tonalCorrection: boolean;
};

/**
 * Build an ordered array of guide sections from a DtGrade and context.
 * Returns all sections defined in AGENTS.md §8.1 in order.
 */
export function buildGuide(
  _grade: DtGrade,
  _context: GuideContext,
): GuideSection[] {
  throw new Error('Not implemented');
}

/**
 * Serialize guide sections to plain text for the Copy button.
 */
export function guideToPlainText(_sections: GuideSection[]): string {
  throw new Error('Not implemented');
}
