export const FOCUS = {
  plastic: "Plastic & wrappers",
  bottles: "Bottles & cans",
  paper: "Paper & cardboard",
  leaves: "Leaves & garden waste",
  mixed: "Mixed litter",
  posters: "Posters & stickers",
} as const;
export type Focus = keyof typeof FOCUS;

export const GEAR = {
  gloves: "Gloves",
  sacks: "Sacks",
  grabbers: "Litter pickers",
  brooms: "Brooms",
  water: "Drinking water",
  firstaid: "First-aid kit",
  vehicle: "Vehicle for bags",
} as const;
export type Gear = keyof typeof GEAR;

export const DISPOSAL = {
  collector: "Handed to waste collectors",
  municipal: "Municipal bin or collection point",
  recycler: "Taken to a recycler",
  society: "Building or college waste room",
} as const;
export type DisposalPlan = keyof typeof DISPOSAL;

export const REPORT_REASONS = {
  unsafe: "Felt unsafe or threatened",
  harassment: "Harassment",
  fake: "Fake cleanup or photos",
  spam: "Spam or advertising",
  private: "Shows a private place or person",
  other: "Something else",
} as const;

export const CREW_KINDS = {
  college: "College", society: "Housing society", friends: "Friends", ngo: "NGO or club",
} as const;

export const keysOf = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
