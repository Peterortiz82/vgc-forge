"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { activeFormat } from "@/data/formats";
import {
  generateTeam,
  tryAnotherTeam,
} from "@/lib/recommendations/generate-team";
import { analyzeTeam } from "@/lib/recommendations/analyze-team";
import {
  CompetitiveSet,
  Preferences,
  TeamAnalysis,
  TeamSlot,
} from "@/types/domain";

type Store = {
  formatId: string;
  slots: TeamSlot[];
  preferences: Preferences;
  analysis?: TeamAnalysis;
  seed: number;
  hydrated: boolean;
  setHydrated: (hydrated: boolean) => void;
  setPreferences: (preferences: Partial<Preferences>) => void;
  addPokemon: (speciesId: string) => void;
  removePokemon: (index: number) => void;
  toggleLock: (index: number) => void;
  generate: () => void;
  another: () => void;
  clearGenerated: () => void;
  reset: () => void;
  updateSet: (index: number, set: Partial<CompetitiveSet>) => void;
};

const initial: Pick<Store, "formatId" | "slots" | "preferences" | "seed"> = {
  formatId: activeFormat.id,
  slots: [],
  preferences: {
    playstyle: "No preference",
    speedMode: "Automatic",
    risk: "Consistent",
  },
  seed: 0,
};

export const useTeamStore = create<Store>()(
  persist(
    (set, get) => ({
      ...initial,
      hydrated: false,
      setHydrated: (hydrated) => set({ hydrated }),
      setPreferences: (preferences) =>
        set((state) => ({
          preferences: { ...state.preferences, ...preferences },
        })),
      addPokemon: (speciesId) =>
        set((state) =>
          state.slots.length >= 5 ||
          state.slots.some((slot) => slot.speciesId === speciesId)
            ? state
            : {
                slots: [
                  ...state.slots,
                  {
                    speciesId,
                    set: placeholderSet(speciesId),
                    origin: "selected",
                    locked: true,
                  },
                ],
              },
        ),
      removePokemon: (index) =>
        set((state) => ({
          slots: state.slots.filter((_, i) => i !== index),
          analysis: undefined,
        })),
      toggleLock: (index) =>
        set((state) => ({
          slots: state.slots.map((slot, i) =>
            i === index ? { ...slot, locked: !slot.locked } : slot,
          ),
        })),
      generate: () =>
        set((state) => {
          const result = generateTeam(
            state.slots,
            state.preferences,
            state.seed,
          );
          return { slots: result.slots, analysis: result.analysis };
        }),
      another: () =>
        set((state) => {
          const locked = state.slots.filter(
            (slot) => slot.locked && slot.origin === "selected",
          );
          const previous = state.slots.map((slot) => slot.speciesId);
          const result = tryAnotherTeam(
            locked,
            state.preferences,
            previous,
            state.seed,
          );
          return {
            slots: result.slots,
            analysis: result.analysis,
            seed: state.seed + 1,
          };
        }),
      clearGenerated: () =>
        set((state) => ({
          slots: state.slots.filter((slot) => slot.origin === "selected"),
          analysis: undefined,
        })),
      reset: () => set({ ...initial, hydrated: true }),
      updateSet: (index, patch) =>
        set((state) => {
          const slots = state.slots.map((slot, i) =>
            i === index
              ? { ...slot, customized: true, set: { ...slot.set, ...patch } }
              : slot,
          );
          return { slots, analysis: analyzeTeam(slots, state.preferences) };
        }),
    }),
    {
      name: "vgc-forge-builder",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      migrate: (persisted) => persisted as Store,
      onRehydrateStorage: () => (state) => state?.setHydrated(true),
    },
  ),
);

function placeholderSet(speciesId: string): CompetitiveSet {
  return {
    id: `placeholder-${speciesId}`,
    speciesId,
    name: "Selected Pokémon",
    formatIds: [activeFormat.id],
    ability: "—",
    item: "—",
    teraType: "Normal",
    nature: "—",
    evs: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
    moves: ["—", "—", "—", "—"],
    roles: [],
    styleTags: [],
    speedModes: [],
    confidence: "sample",
    notes: [],
  };
}
