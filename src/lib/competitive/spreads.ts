import { StatSpread } from "@/types/domain";

/**
 * Smogon chaos publishes spreads as a single string keyed by nature, for
 * example "Jolly:0/252/0/0/4/252". The order is always HP/Atk/Def/SpA/SpD/Spe.
 */
const SPREAD = /^(.+?):\s*(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/;

export type ParsedSpread = { nature: string; evs: StatSpread };

export const emptyEvs: StatSpread = {
  hp: 0,
  atk: 0,
  def: 0,
  spa: 0,
  spd: 0,
  spe: 0,
};

/**
 * The single parser for chaos spread strings. Both the file importer and the
 * database snapshot assembler used to carry their own copy of this regex; speed
 * tiers and the damage calculator need it too, so it lives in one place.
 */
export function parseSpread(
  value: string | undefined,
): ParsedSpread | undefined {
  const match = value?.match(SPREAD);
  if (!match) return undefined;
  return {
    nature: match[1],
    evs: {
      hp: Number(match[2]),
      atk: Number(match[3]),
      def: Number(match[4]),
      spa: Number(match[5]),
      spd: Number(match[6]),
      spe: Number(match[7]),
    },
  };
}

/** Renders a parsed spread back to the chaos wire format. */
export function formatSpread(spread: ParsedSpread): string {
  const { hp, atk, def, spa, spd, spe } = spread.evs;
  return `${spread.nature}:${hp}/${atk}/${def}/${spa}/${spd}/${spe}`;
}
