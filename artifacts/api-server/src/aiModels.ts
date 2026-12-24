// Every OpenAI model name this app uses, in one place.
// To move a feature, change its engine word in FEATURES. The admin dashboard
// keeps the matching prices in admin-dashboard/server/utils/aiPrices.ts.
export const ENGINES = {
  astra: "gpt-6.3-astra", // strongest, costs the most
  sol: "gpt-6.2-sol", // a quarter of the cost
  luna: "gpt-6-luna", // small jobs nobody reads
} as const;

export type Engine = keyof typeof ENGINES;

/** Tried once when a feature's own engine fails. */
export const BACKUP: Record<Engine, Engine> = { astra: "sol", sol: "astra", luna: "sol" };

type Feature = {
  engine: Engine;
  /** How hard it thinks. These engines refuse "none" and "minimal". */
  effort: "low" | "medium";
  /** Longest wait in seconds, backup included. */
  seconds: number;
  /** Most uses per person per day. */
  perDay: number;
};

export const FEATURES = {
  /** Turns what a person said into a list of tasks. */
  extract: { engine: "sol", effort: "low", seconds: 30, perDay: 100 },
} satisfies Record<string, Feature>;
