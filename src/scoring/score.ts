import type { Category } from "../report/schema.js";
import type { ScoreWeights } from "./weights.js";

export interface ScoredCategories {
  categories: Category[];
  overallScore: number;
}

export function scoreCategories(categories: Category[], weights: ScoreWeights): ScoredCategories {
  const scored = categories.map((category) => {
    const penalty = category.findings.reduce((total, finding) => {
      return total + (weights.findings[finding.id] ?? weights.defaultPenalties[finding.severity]);
    }, 0);
    return {
      ...category,
      score: clampScore(100 - penalty)
    };
  });

  return {
    categories: scored,
    overallScore: scored.length === 0 ? 100 : Math.round(scored.reduce((total, category) => total + category.score, 0) / scored.length)
  };
}

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}
