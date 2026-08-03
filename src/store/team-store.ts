"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { activeFormat } from "@/data/formats";
import { profiles, setById } from "@/data/seed";
import {
  generateTeam,
  tryAnotherTeam,
} from "@/lib/recommendations/generate-team";
import { analyzeTeam } from "@/lib/recommendations/analyze-team";
import {
  CompetitiveSet,
  PokemonProfile,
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
  catalog: PokemonProfile[];
  catalogSets: Record<string, CompetitiveSet>;
  setHydrated: (value: boolean) => void;
  setFormatId: (formatId: string) => void;
  replaceGenerated: (slots: TeamSlot[], profiles?: PokemonProfile[]) => void;
  hydrateCatalog: (profile: PokemonProfile, set: CompetitiveSet) => void;
  setPreferences: (preferences: Partial<Preferences>) => void;
  addPokemon: (profile: PokemonProfile, set: CompetitiveSet) => void;
  removePokemon: (index: number) => void;
  clearAllPokemon: () => void;
  toggleLock: (index: number) => void;
  generate: () => void;
  another: () => void;
  clearGenerated: () => void;
  reset: () => void;
  updateSet: (index: number, patch: Partial<CompetitiveSet>) => void;
};

const initial = {
  formatId: activeFormat.id,
  slots: [] as TeamSlot[],
  preferences: {
    playstyle: "No preference",
    speedMode: "Automatic",
    risk: "Consistent",
  } as Preferences,
  seed: 0,
  catalog: profiles,
  catalogSets: setById,
};

export const useTeamStore = create<Store>()(
  persist(
    (set) => ({
      ...initial,
      hydrated: false,
      setHydrated: (value) => set({ hydrated: value }),
      setFormatId: (formatId) =>
        set(() => ({
          formatId,
          slots: [],
          analysis: undefined,
        })),
      replaceGenerated: (slots, newProfiles = []) =>
        set((state) => {
          const catalog = [
            ...state.catalog.filter(
              (profile) =>
                !newProfiles.some(
                  (candidate) => candidate.speciesId === profile.speciesId,
                ),
            ),
            ...newProfiles,
          ];
          return {
            slots,
            catalog,
            analysis: analyzeTeam(slots, state.preferences, catalog),
          };
        }),
      hydrateCatalog: (profile, template) =>
        set((state) => ({
          catalog: [
            ...state.catalog.filter(
              (entry) => entry.speciesId !== profile.speciesId,
            ),
            profile,
          ],
          catalogSets: { ...state.catalogSets, [template.id]: template },
        })),
      setPreferences: (preferences) =>
        set((state) => ({
          preferences: { ...state.preferences, ...preferences },
          analysis: state.slots.length === 6 ? undefined : state.analysis,
        })),
      addPokemon: (profile, template) =>
        set((state) => {
          if (
            state.slots.length >= 5 ||
            state.slots.some((slot) => slot.speciesId === profile.speciesId)
          )
            return state;
          return {
            catalog: [
              ...state.catalog.filter(
                (entry) => entry.speciesId !== profile.speciesId,
              ),
              profile,
            ],
            catalogSets: { ...state.catalogSets, [template.id]: template },
            slots: [
              ...state.slots,
              {
                speciesId: profile.speciesId,
                set: template,
                origin: "selected",
                locked: true,
              },
            ],
          };
        }),
      removePokemon: (index) =>
        set((state) => ({
          slots: state.slots.filter((_, position) => position !== index),
          analysis: undefined,
        })),
      clearAllPokemon: () =>
        set({
          slots: [],
          analysis: undefined,
        }),
      toggleLock: (index) =>
        set((state) => ({
          slots: state.slots.map((slot, position) =>
            position === index ? { ...slot, locked: !slot.locked } : slot,
          ),
        })),
      generate: () =>
        set((state) =>
          generateTeam(
            state.slots,
            state.preferences,
            state.seed,
            state.catalog,
            state.catalogSets,
          ),
        ),
      another: () =>
        set((state) => {
          const locked = state.slots.filter(
            (slot) => slot.locked && slot.origin === "selected",
          );
          const result = tryAnotherTeam(
            locked,
            state.preferences,
            state.slots.map((slot) => slot.speciesId),
            state.seed,
            state.catalog,
            state.catalogSets,
          );
          return { ...result, seed: state.seed + 1 };
        }),
      clearGenerated: () =>
        set((state) => ({
          slots: state.slots.filter((slot) => slot.origin === "selected"),
          analysis: undefined,
        })),
      reset: () =>
        set((state) => ({
          ...initial,
          catalog: state.catalog,
          catalogSets: state.catalogSets,
          hydrated: true,
        })),
      updateSet: (index, patch) =>
        set((state) => {
          const slots = state.slots.map((slot, position) =>
            position === index
              ? { ...slot, customized: true, set: { ...slot.set, ...patch } }
              : slot,
          );
          return {
            slots,
            analysis: analyzeTeam(slots, state.preferences, state.catalog),
          };
        }),
    }),
    {
      name: "vgc-forge-builder",
      version: 3,
      storage: createJSONStorage(() => localStorage),
      migrate: (persisted) => ({
        ...(persisted as Store),
        formatId: activeFormat.id,
        slots: [],
        analysis: undefined,
      }),
      onRehydrateStorage: () => (state) => state?.setHydrated(true),
    },
  ),
);
