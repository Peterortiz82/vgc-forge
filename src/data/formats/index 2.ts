import { VgcFormat } from "@/types/domain";

export const formats: VgcFormat[] = [
  {
    id: "gen9-vgc-sandbox",
    name: "Gen 9 VGC Sandbox",
    generation: 9,
    game: "Pokémon Scarlet & Violet",
    rulesetLabel: "MVP fallback dataset · doubles · level 50",
    showdownFormatId: "gen9vgc2024regh",
    sourceLabel: "VGC Forge checked-in sample snapshot",
    speciesClause: true,
    itemClause: true,
    restrictedPokemonLimit: 2,
  },
];

export const activeFormat = formats[0];
