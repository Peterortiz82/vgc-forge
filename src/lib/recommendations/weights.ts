export const SCORE_WEIGHTS = {
  role: 30,
  defensive: 25,
  playstyle: 20,
  offensive: 15,
  speed: 15,
  partner: 15,
  resistance: 10,
  duplicate: 12,
  sharedWeakness: 20,
  conflict: 25,
  item: 30,
} as const;

/** Named, normalized weights for the format-aware recommendation engine. */
export const VGC_SCORE_WEIGHTS = {
  teammateSynergy: 0.22,
  roleCoverage: 0.17,
  metaCoverage: 0.13,
  defensiveSynergy: 0.09,
  offensiveCoverage: 0.08,
  setConfidence: 0.08,
  speedControl: 0.05,
  preferenceFit: 0.18,
  tournamentEvidence: 0.05,
  sharedWeaknessPenalty: 0.1,
  itemConflictPenalty: 1,
  lowSamplePenalty: 0.08,
  unsupportedStrategyPenalty: 0.08,
} as const;
