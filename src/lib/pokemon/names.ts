import { Dex } from "@pkmn/dex";

/**
 * Display names for the lowercase Showdown ids stored throughout the app.
 *
 * Species ids are lowercase everywhere by convention (see AGENTS.md), so any
 * surface that shows a move, item, or ability to a player has to translate. This
 * uses `@pkmn/dex` rather than `pokemon-showdown` so it works in the browser
 * too, which the arena's move buttons need.
 */

const dex = Dex.forGen(9);

export const toId = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "");

const titleCase = (value: string) =>
  value.replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

export function battleName(
  value: string,
  kind: "move" | "item" | "ability",
): string {
  if (!value) return "";
  const entry =
    kind === "move"
      ? dex.moves.get(value)
      : kind === "item"
        ? dex.items.get(value)
        : dex.abilities.get(value);
  // Falling back to title case keeps an unrecognised id readable rather than
  // leaking "kowtowcleave" into the UI.
  return entry.exists ? entry.name : titleCase(value);
}

export const moveName = (value: string) => battleName(value, "move");
export const itemName = (value: string) => battleName(value, "item");
export const abilityName = (value: string) => battleName(value, "ability");

/** Move metadata the UI needs without reaching for the dex directly. */
export function moveInfo(value: string) {
  const move = dex.moves.get(value);
  if (!move.exists) return undefined;
  return {
    id: move.id,
    name: move.name,
    type: move.type,
    category: move.category,
    basePower: move.basePower,
    accuracy: move.accuracy,
    priority: move.priority,
    target: move.target,
    pp: move.pp,
    shortDesc: move.shortDesc,
  };
}
