// World layout. Units are metres; +y is up. The city sits around the origin,
// the speedway is south of it (+z), joined by one access road.

export const CITY = {
  N: 6, // blocks per side
  block: 64, // block size
  road: 14, // road width: 4 lanes of 3.5 m
  sidewalk: 4,
};
CITY.pitch = CITY.block + CITY.road; // 78
CITY.edge = (CITY.N / 2) * CITY.pitch; // 234: outermost road centreline
CITY.half = CITY.edge + CITY.road / 2; // 241: outer edge of the ring road

export function roadCenters() {
  const out = [];
  for (let i = 0; i <= CITY.N; i++) out.push((i - CITY.N / 2) * CITY.pitch);
  return out;
}

// Blocks are indexed (bi, bj) from the north-west corner, 0..N-1.
export const PARKS = new Set(['1,4', '4,1', '5,5']);
export const HOME_BLOCK = '0,0';
export const SCHOOL_BLOCK = '5,4'; // Maple Street Preschool (was the bar)

export const OVAL = {
  cx: 0,
  cz: 466,
  L: 125, // half length of each straight
  R: 95, // centreline radius of the turns
  W: 10, // half width of the racing surface
  bankDeg: 18,
  apron: 10,
  gapHalf: 12, // opening in the outer wall on the backstretch
  standsGap: 4,
  standsDepth: 30,
};

export const ACCESS = { halfWidth: 7, z0: CITY.half, z1: OVAL.cz - OVAL.R - OVAL.W };
export const PARKING = {
  x0: -110,
  x1: 110,
  z0: OVAL.cz - OVAL.R - OVAL.W - 68,
  z1: OVAL.cz - OVAL.R - OVAL.W - 4,
};

export const HOME = { x: -188.5, z: -230.5 }; // kerb in front of the house, on the north ring road
// The school run starts at the house, pulling away east along the ring road.
export const HOME_START = { x: -188.5, z: -230.5, yaw: Math.PI / 2 };
// The dumb cop's car: on the grass across the road from the house, a little way ahead,
// nose to the road like a speed trap.
export const DUMB_COP = { x: -172, z: -243.6, yaw: -0.45 };
// Maple Street Preschool faces west onto the x = 156 avenue. SCHOOL is the middle of
// the yellow drop-off lane at its kerb; stopping anywhere in DROPOFF (the avenue in
// front of the school, either side) counts as dropping the kids off.
export const SCHOOL = { x: 161.2, z: 120, name: 'Maple Street Preschool' };
export const DROPOFF = { x0: 149, x1: 166, z0: 104, z1: 136 };
export const BAR_START = { x: 161.5, z: 120, yaw: Math.PI }; // the old bar kerb, now the school's

export const RACE = { laps: 6, shot: 0.024 };
export const MPH = 2.23694;
