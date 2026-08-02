import { PokemonType } from "@/types/domain";
const superEffective: Partial<Record<PokemonType, PokemonType[]>> = {
  Fire: ["Grass", "Ice", "Bug", "Steel"],
  Water: ["Fire", "Ground", "Rock"],
  Electric: ["Water", "Flying"],
  Grass: ["Water", "Ground", "Rock"],
  Ice: ["Grass", "Ground", "Flying", "Dragon"],
  Fighting: ["Normal", "Ice", "Rock", "Dark", "Steel"],
  Poison: ["Grass", "Fairy"],
  Ground: ["Fire", "Electric", "Poison", "Rock", "Steel"],
  Flying: ["Grass", "Fighting", "Bug"],
  Psychic: ["Fighting", "Poison"],
  Bug: ["Grass", "Psychic", "Dark"],
  Rock: ["Fire", "Ice", "Flying", "Bug"],
  Ghost: ["Psychic", "Ghost"],
  Dragon: ["Dragon"],
  Dark: ["Psychic", "Ghost"],
  Steel: ["Ice", "Rock", "Fairy"],
  Fairy: ["Fighting", "Dragon", "Dark"],
};
const noEffect: Partial<Record<PokemonType, PokemonType[]>> = {
  Normal: ["Ghost"],
  Fighting: ["Ghost"],
  Poison: ["Steel"],
  Ground: ["Flying"],
  Electric: ["Ground"],
  Psychic: ["Dark"],
  Ghost: ["Normal"],
  Dragon: ["Fairy"],
};
const resisted: Partial<Record<PokemonType, PokemonType[]>> = {
  Fire: ["Fire", "Water", "Rock", "Dragon"],
  Water: ["Water", "Grass", "Dragon"],
  Electric: ["Electric", "Grass", "Dragon"],
  Grass: ["Fire", "Grass", "Poison", "Flying", "Bug", "Dragon", "Steel"],
  Ice: ["Fire", "Water", "Ice", "Steel"],
  Fighting: ["Poison", "Flying", "Psychic", "Bug", "Fairy"],
  Poison: ["Poison", "Ground", "Rock", "Ghost"],
  Ground: ["Grass", "Bug"],
  Flying: ["Electric", "Rock", "Steel"],
  Psychic: ["Steel", "Psychic"],
  Bug: ["Fire", "Fighting", "Poison", "Flying", "Ghost", "Steel", "Fairy"],
  Rock: ["Fighting", "Ground", "Steel"],
  Ghost: ["Dark"],
  Dragon: ["Steel"],
  Dark: ["Fighting", "Dark", "Fairy"],
  Steel: ["Fire", "Water", "Electric", "Steel"],
  Fairy: ["Fire", "Poison", "Steel"],
  Normal: ["Rock", "Steel"],
};
export function effectiveness(attacking: PokemonType, defending: PokemonType) {
  if (noEffect[attacking]?.includes(defending)) return 0;
  if (superEffective[attacking]?.includes(defending)) return 2;
  if (resisted[attacking]?.includes(defending)) return 0.5;
  return 1;
}
export function typeMultiplier(
  attacking: PokemonType,
  defending: [PokemonType, PokemonType?],
) {
  return (
    effectiveness(attacking, defending[0]) *
    (defending[1] ? effectiveness(attacking, defending[1]) : 1)
  );
}
