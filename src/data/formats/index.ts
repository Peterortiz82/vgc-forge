import { VgcFormat } from "@/types/domain";

/** Current production target. Readiness is confirmed by /api/vgc/data-status. */
export const activeFormat: VgcFormat = {
  id: "gen9championsvgc2026regmb",
  name: "Pokémon Champions VGC 2026 Regulation M-B",
  generation: 9,
  game: "Pokémon Champions",
  rulesetLabel:
    "Official VGC double battles · open team sheets · bring 6, choose 4",
  showdownFormatId: "gen9championsvgc2026regmb",
  sourceLabel: "Official Pokémon rules + verified competitive import",
  restrictedPokemonLimit: 0,
  mythicalAllowed: false,
  speciesClause: true,
  itemClause: true,
  datasetStatus: "import-required",
};

/** Kept for tests and offline development; never offered as tournament data. */
export const fallbackFormat: VgcFormat = {
  id: "gen9-vgc-sandbox",
  name: "Gen 9 VGC Sandbox",
  generation: 9,
  game: "Pokémon Scarlet & Violet",
  rulesetLabel: "Offline sample · doubles · level 50",
  showdownFormatId: "gen9vgc2024regh",
  sourceLabel: "VGC Forge checked-in sample snapshot",
  speciesClause: true,
  itemClause: true,
  restrictedPokemonLimit: 2,
  datasetStatus: "fallback",
};

// Only formats with an implemented rules-and-data pipeline belong in this list.
export const formats: VgcFormat[] = [activeFormat];
export const formatById: Record<string, VgcFormat> = {
  [activeFormat.id]: activeFormat,
  [fallbackFormat.id]: fallbackFormat,
};
export const supportsLocalGeneration = (format: VgcFormat) =>
  format.id === fallbackFormat.id && format.datasetStatus === "fallback";
