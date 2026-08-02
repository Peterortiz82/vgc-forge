import { CompetitiveSet, PokemonProfile, SeedEvidence } from "@/types/domain";

const rows: Array<
  [
    string,
    string,
    number,
    [PokemonProfile["types"][0], PokemonProfile["types"][1]?],
    number,
    number,
    string[],
    string[],
    string[],
    string[],
  ]
> = [
  [
    "incineroar",
    "Incineroar",
    727,
    ["Fire", "Dark"],
    60,
    115,
    [
      "Bulky attacker",
      "Fake Out",
      "Intimidate",
      "Pivoting",
      "Status disruption",
    ],
    ["Balance", "Bulky offense"],
    ["Automatic", "Mixed"],
    ["rillaboom", "flutter-mane", "farigiraf"],
  ],
  [
    "rillaboom",
    "Rillaboom",
    812,
    ["Grass", undefined],
    85,
    125,
    [
      "Physical attacker",
      "Terrain setter",
      "Priority damage",
      "Fake Out",
      "Primary win condition",
    ],
    ["Balance", "Bulky offense"],
    ["Automatic", "Fast"],
    ["incineroar", "urshifu-rapid-strike", "flutter-mane"],
  ],
  [
    "flutter-mane",
    "Flutter Mane",
    987,
    ["Ghost", "Fairy"],
    135,
    55,
    ["Special attacker", "Fast attacker", "Primary win condition"],
    ["Hyper offense", "Balance"],
    ["Fast"],
    ["incineroar", "rillaboom", "tornadus"],
  ],
  [
    "tornadus",
    "Tornadus",
    641,
    ["Flying", undefined],
    111,
    125,
    ["Tailwind setter", "Status disruption", "Pivoting", "Fast attacker"],
    ["Hyper offense", "Balance"],
    ["Fast"],
    ["flutter-mane", "urshifu-rapid-strike", "ursaluna-bloodmoon"],
  ],
  [
    "urshifu-rapid-strike",
    "Urshifu-Rapid-Strike",
    1015,
    ["Water", "Fighting"],
    97,
    130,
    ["Physical attacker", "Fast attacker", "Primary win condition"],
    ["Hyper offense", "Bulky offense"],
    ["Fast", "Automatic"],
    ["tornadus", "rillaboom", "incineroar"],
  ],
  [
    "farigiraf",
    "Farigiraf",
    981,
    ["Normal", "Psychic"],
    60,
    90,
    [
      "Trick Room setter",
      "Terrain setter",
      "Bulky attacker",
      "Priority damage",
    ],
    ["Trick Room", "Balance"],
    ["Trick Room", "Mixed"],
    ["ursaluna-bloodmoon", "incineroar", "rillaboom"],
  ],
  [
    "ursaluna-bloodmoon",
    "Ursaluna-Bloodmoon",
    1025,
    ["Ground", "Normal"],
    52,
    70,
    ["Special attacker", "Trick Room attacker", "Primary win condition"],
    ["Trick Room", "Bulky offense"],
    ["Trick Room"],
    ["farigiraf", "indeedee-f", "torkoal"],
  ],
  [
    "indeedee-f",
    "Indeedee-F",
    876,
    ["Psychic", "Normal"],
    85,
    55,
    ["Redirection", "Terrain setter", "Healing support", "Trick Room setter"],
    ["Trick Room", "Balance"],
    ["Trick Room", "Mixed"],
    ["ursaluna-bloodmoon", "farigiraf", "armarouge"],
  ],
  [
    "amoonguss",
    "Amoonguss",
    591,
    ["Grass", "Poison"],
    30,
    85,
    [
      "Redirection",
      "Status disruption",
      "Healing support",
      "Trick Room attacker",
    ],
    ["Balance", "Trick Room"],
    ["Trick Room", "Automatic"],
    ["ursaluna-bloodmoon", "incineroar", "flutter-mane"],
  ],
  [
    "garganacl",
    "Garganacl",
    934,
    ["Rock", undefined],
    35,
    100,
    [
      "Defensive switch",
      "Healing support",
      "Wide Guard",
      "Primary win condition",
    ],
    ["Balance", "Trick Room"],
    ["Trick Room", "Automatic"],
    ["incineroar", "amoonguss", "farigiraf"],
  ],
  [
    "gholdengo",
    "Gholdengo",
    1000,
    ["Steel", "Ghost"],
    84,
    60,
    ["Special attacker", "Primary win condition", "Defensive switch"],
    ["Balance", "Hyper offense"],
    ["Fast", "Automatic"],
    ["tornadus", "incineroar", "rillaboom"],
  ],
  [
    "iron-hands",
    "Iron Hands",
    992,
    ["Fighting", "Electric"],
    50,
    140,
    ["Bulky attacker", "Fake Out", "Icy Wind / Electroweb", "Pivoting"],
    ["Bulky offense", "Trick Room"],
    ["Trick Room", "Automatic"],
    ["incineroar", "farigiraf", "rillaboom"],
  ],
  [
    "iron-bundle",
    "Iron Bundle",
    991,
    ["Ice", "Water"],
    136,
    80,
    ["Special attacker", "Fast attacker", "Icy Wind / Electroweb"],
    ["Hyper offense", "Balance"],
    ["Fast"],
    ["tornadus", "incineroar", "flutter-mane"],
  ],
  [
    "chien-pao",
    "Chien-Pao",
    1002,
    ["Dark", "Ice"],
    135,
    120,
    ["Physical attacker", "Fast attacker", "Primary win condition"],
    ["Hyper offense"],
    ["Fast"],
    ["dragonite", "urshifu-rapid-strike", "tornadus"],
  ],
  [
    "dragonite",
    "Dragonite",
    149,
    ["Dragon", "Flying"],
    80,
    134,
    ["Physical attacker", "Priority damage", "Setup", "Primary win condition"],
    ["Bulky offense", "Balance"],
    ["Automatic", "Fast"],
    ["chien-pao", "rillaboom", "incineroar"],
  ],
  [
    "landorus-therian",
    "Landorus-Therian",
    645,
    ["Ground", "Flying"],
    91,
    145,
    ["Physical attacker", "Intimidate", "Defensive switch", "Pivoting"],
    ["Balance", "Bulky offense"],
    ["Automatic", "Fast"],
    ["rillaboom", "incineroar", "flutter-mane"],
  ],
  [
    "pelipper",
    "Pelipper",
    279,
    ["Water", "Flying"],
    65,
    50,
    ["Weather setter", "Tailwind setter", "Wide Guard", "Pivoting"],
    ["Weather", "Balance"],
    ["Fast", "Automatic"],
    ["archaludon", "urshifu-rapid-strike", "rillaboom"],
  ],
  [
    "archaludon",
    "Archaludon",
    1018,
    ["Steel", "Dragon"],
    85,
    105,
    [
      "Special attacker",
      "Weather abuser",
      "Primary win condition",
      "Defensive switch",
    ],
    ["Weather", "Bulky offense"],
    ["Automatic", "Fast"],
    ["pelipper", "incineroar", "rillaboom"],
  ],
  [
    "torkoal",
    "Torkoal",
    324,
    ["Fire", undefined],
    20,
    85,
    [
      "Weather setter",
      "Special attacker",
      "Trick Room attacker",
      "Primary win condition",
    ],
    ["Weather", "Trick Room"],
    ["Trick Room"],
    ["farigiraf", "indeedee-f", "venusaur"],
  ],
  [
    "venusaur",
    "Venusaur",
    3,
    ["Grass", "Poison"],
    80,
    82,
    [
      "Special attacker",
      "Weather abuser",
      "Status disruption",
      "Fast attacker",
    ],
    ["Weather", "Balance"],
    ["Fast", "Automatic"],
    ["torkoal", "incineroar", "farigiraf"],
  ],
  [
    "armarouge",
    "Armarouge",
    936,
    ["Fire", "Psychic"],
    75,
    60,
    [
      "Special attacker",
      "Trick Room setter",
      "Wide Guard",
      "Primary win condition",
    ],
    ["Trick Room", "Balance"],
    ["Trick Room", "Mixed"],
    ["indeedee-f", "farigiraf", "torkoal"],
  ],
  [
    "murkrow",
    "Murkrow",
    198,
    ["Dark", "Flying"],
    91,
    85,
    ["Tailwind setter", "Status disruption", "Haze / stat reset"],
    ["Hyper offense", "Balance"],
    ["Fast"],
    ["garchomp", "chien-pao", "flutter-mane"],
  ],
  [
    "garchomp",
    "Garchomp",
    445,
    ["Dragon", "Ground"],
    102,
    130,
    ["Physical attacker", "Fast attacker", "Primary win condition"],
    ["Hyper offense", "Bulky offense"],
    ["Fast", "Automatic"],
    ["murkrow", "rillaboom", "incineroar"],
  ],
  [
    "sableye",
    "Sableye",
    302,
    ["Dark", "Ghost"],
    50,
    75,
    ["Status disruption", "Fake Out", "Screens", "Pivoting"],
    ["Trick Room", "Balance"],
    ["Trick Room", "Automatic"],
    ["garganacl", "ursaluna-bloodmoon", "incineroar"],
  ],
  [
    "whimsicott",
    "Whimsicott",
    547,
    ["Grass", "Fairy"],
    116,
    67,
    ["Tailwind setter", "Status disruption", "Setup", "Fast attacker"],
    ["Hyper offense", "Balance"],
    ["Fast"],
    ["garchomp", "flutter-mane", "urshifu-rapid-strike"],
  ],
];

export const profiles: PokemonProfile[] = rows.map(
  ([
    speciesId,
    displayName,
    dexNumber,
    types,
    spe,
    atk,
    roles,
    styleTags,
    speedModes,
    commonPartnerIds,
  ]) => ({
    speciesId,
    displayName,
    dexNumber,
    types,
    baseStats: { hp: 80, atk, def: 80, spa: atk, spd: 80, spe },
    roles: roles as PokemonProfile["roles"],
    styleTags: styleTags as PokemonProfile["styleTags"],
    speedModes: speedModes as PokemonProfile["speedModes"],
    setTemplateIds: [`${speciesId}-sample`],
    commonPartnerIds,
  }),
);
const ev = (hp = 0, atk = 0, def = 0, spa = 0, spd = 0, spe = 0) => ({
  hp,
  atk,
  def,
  spa,
  spd,
  spe,
});
const itemByRole = (roles: string[]) =>
  roles.includes("Special attacker")
    ? "Focus Sash"
    : roles.includes("Trick Room setter")
      ? "Mental Herb"
      : roles.includes("Weather setter")
        ? "Damp Rock"
        : roles.includes("Physical attacker")
          ? "Clear Amulet"
          : "Safety Goggles";
const movesByRole = (roles: string[]): [string, string, string, string] =>
  roles.includes("Tailwind setter")
    ? ["Tailwind", "Protect", "Taunt", "Bleakwind Storm"]
    : roles.includes("Trick Room setter")
      ? ["Trick Room", "Protect", "Helping Hand", "Psychic Noise"]
      : roles.includes("Redirection")
        ? ["Rage Powder", "Spore", "Pollen Puff", "Protect"]
        : roles.includes("Weather setter")
          ? ["Protect", "Weather Ball", "Wide Guard", "Tailwind"]
          : roles.includes("Special attacker")
            ? ["Moonblast", "Shadow Ball", "Protect", "Icy Wind"]
            : ["Protect", "Fake Out", "U-turn", "Flare Blitz"];
export const sets: CompetitiveSet[] = profiles.map((profile) => ({
  id: `${profile.speciesId}-sample`,
  speciesId: profile.speciesId,
  name: profile.roles[0],
  formatIds: ["gen9-vgc-sandbox"],
  ability: profile.roles.includes("Intimidate")
    ? "Intimidate"
    : profile.roles.includes("Terrain setter")
      ? "Psychic Surge"
      : profile.roles.includes("Weather setter")
        ? profile.speciesId === "pelipper"
          ? "Drizzle"
          : "Drought"
        : "Protosynthesis",
  item: itemByRole(profile.roles),
  teraType: profile.types[0],
  nature: profile.speedModes.includes("Trick Room")
    ? "Quiet"
    : profile.roles.includes("Special attacker")
      ? "Timid"
      : "Jolly",
  evs: profile.speedModes.includes("Trick Room")
    ? ev(252, 0, 0, 252, 4, 0)
    : profile.roles.includes("Special attacker")
      ? ev(4, 0, 0, 252, 0, 252)
      : ev(4, 252, 0, 0, 0, 252),
  ivs: profile.speedModes.includes("Trick Room")
    ? { spe: 0, atk: profile.roles.includes("Special attacker") ? 0 : 31 }
    : profile.roles.includes("Special attacker")
      ? { atk: 0 }
      : undefined,
  moves: movesByRole(profile.roles),
  roles: profile.roles,
  styleTags: profile.styleTags,
  speedModes: profile.speedModes,
  confidence: "sample",
  source: { label: "VGC Forge fallback sample", date: "2026-08-01" },
  notes: [
    "A sample package chosen for role coverage and an easy-to-understand game plan.",
  ],
}));
export const evidence: SeedEvidence = {
  snapshotDate: "2026-08-01",
  sourceLabel: "VGC Forge checked-in sample snapshot — not official usage data",
  speciesUsage: Object.fromEntries(
    profiles.map((p, i) => [p.speciesId, 0.95 - i * 0.018]),
  ),
  teammateWeights: Object.fromEntries(
    profiles.map((p) => [
      p.speciesId,
      Object.fromEntries(
        p.commonPartnerIds.map((id, i) => [id, 0.9 - i * 0.12]),
      ),
    ]),
  ),
};
export const profileById = Object.fromEntries(
  profiles.map((p) => [p.speciesId, p]),
);
export const setById = Object.fromEntries(sets.map((set) => [set.id, set]));
