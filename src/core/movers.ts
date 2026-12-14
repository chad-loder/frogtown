/** Everything that travels along a lane, with its length in columns. Each name has a model in src/art/models.ts. */
export const CARS = { sedan: 1.9, pickup: 2.2, cruiser: 2.7 } as const;
export const TRAINS = { train: 12 } as const;
export const SWIMMERS = { gator: 2.6 } as const;
export const RIDES = { couch: 2.1, trunk: 2.6 } as const;
export const MOVERS = { ...CARS, ...TRAINS, ...SWIMMERS, ...RIDES } as const;
export type Mover = keyof typeof MOVERS;

/** On a road where police cars drive among others, this many of all cars are one. */
export const CRUISER_SHARE = 1 / 8;

/** Things that stand still and block the way. One fills one column. */
export const PROPS = ["barrier", "fence", "reeds", "willow", "boulder", "cart", "tape", "squad", "planter", "cone"] as const;
export type Prop = (typeof PROPS)[number];
