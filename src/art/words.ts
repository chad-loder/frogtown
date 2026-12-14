/** Everything written on the walls. Change a line here and it is on a wall. */

/** Quick one-color tags: small, many, often half covered. */
export const TAGS = [
  "RIBBIT", "CROAK", "FROGTOWN", "ACAB", "213", "323", "818", "EVR", "HOPS", "TADPOLE", "LILY", "SWAMP", "TOADS",
  "WARTS", "LA RIVER", "POLLIWOG", "EL SAPO", "NARROWS", "1312", "LEAP", "AMPHIBS", "MUDD", "ANTIFA", "161", "FUCK ICE",
  "HOPS NOT COPS", "FROGS NOT HOGS", "NO PIGS IN OUR POND",
] as const;

/** Two-color throw-ups: bigger, rounder, readable. */
export const THROW_UPS = ["CROAK", "HOP", "TOAD", "RBBT", "SAPO", "ACAB", "SWMP", "LEAP"] as const;

/** The big ones. Nothing is ever painted over them. */
export const PIECES = ["FROGTOWN", "ICE OUT OF LA", "NO FROG IS ILLEGAL", "NO PIGS IN OUR POND"] as const;

/** Painted on the channel floor, the right way up for the player. */
export const FLOOR = ["FROGTOWN", "CHINGA LA MIGRA"] as const;

/** Tags that are only there on some visits, about one in five, and never twice. For people who look closely. */
export const RARE = ["GAY FROGS WERE HERE", "ICE MELTS"] as const;

/** Signs over the shops downtown. All made up. */
export const SHOPS = ["TACOS EL SAPO", "LILY PAD LIQUOR", "CROAK-A-COLA", "BOTANICA RANA", "HOP SHOP", "DONAS", "99 FLIES", "ZAPATERIA"] as const;
