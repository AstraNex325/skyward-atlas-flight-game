// Skyward Atlas — procedural world: heightfields per biome, airfields,
// ring courses, rooftop pads, buildings and trees. Pure functions of
// position (plus a seeded RNG), so the sim test can import this in Node.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const TAU = Math.PI * 2;
export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}
export const headingDeg = (rad) => ((rad * 180 / Math.PI) % 360 + 360) % 360;

// --- value noise -----------------------------------------------------------
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz) * 2 - 1;
}
export function fbm(x, z, scale, octaves = 4) {
  let amp = 1, sum = 0, norm = 0, s = scale;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x / s, z / s) * amp;
    norm += amp; amp *= 0.5; s *= 0.5;
  }
  return sum / norm;
}
function ridged(x, z, scale) {
  const n = 1 - Math.abs(fbm(x, z, scale, 4));
  return n * n;
}

// --- biome heightfields ----------------------------------------------------
export const WATER_Y = { coast: 0, alpine: 34, canyon: 20, city: 0, storm: 0, fjord: 0 };

export const canyonCenterX = (z) => Math.sin(z * 0.00045) * 750 + Math.sin(z * 0.0013) * 180;
const fjordCenterX = (z) => Math.sin(z * 0.0003) * 600;

function rawHeight(biomeId, x, z) {
  switch (biomeId) {
    case 'coast': {
      const shore = -500 + Math.sin(z * 0.00035) * 950 + Math.sin(z * 0.0011) * 260;
      const t = smoothstep(-700, 2100, x - shore);
      let h = -16 + t * 215 + fbm(x, z, 950) * 78 * t + fbm(x + 9000, z, 260, 3) * 14 * t;
      h += Math.max(0, fbm(x - 4000, z + 2000, 1500, 3)) * 130 * t; // headland hills
      return h;
    }
    case 'alpine': {
      const r = ridged(x, z, 1700);
      let h = 55 + r * 640 + fbm(x, z, 420, 3) * 55;
      const valley = smoothstep(300, 1500, Math.abs(x - Math.sin(z * 0.0004) * 500));
      return lerp(70 + fbm(x, z, 500, 3) * 18, h, 0.25 + 0.75 * valley);
    }
    case 'canyon': {
      const plateau = 305 + fbm(x, z, 1100) * 46 + fbm(x, z, 300, 3) * 12;
      const d = Math.abs(x - canyonCenterX(z));
      const t = smoothstep(155, 640, d);
      const floor = 17 + Math.abs(fbm(x, z, 240, 3)) * 9;
      // terraced strata on the walls
      const strata = Math.sin((plateau - floor) * t * 0.055) * 7 * t * (1 - t) * 4;
      return lerp(floor, plateau, t) + strata;
    }
    case 'city': {
      const d = Math.hypot(x * 0.92, z);
      const land = 1 - smoothstep(2500, 3450, d);
      const harbor = smoothstep(-1500, -2300, x) * (1 - smoothstep(600, 1400, Math.abs(z + 400)));
      return lerp(-17, 7 + fbm(x, z, 600, 2) * 2.5, land) - harbor * 20;
    }
    case 'storm': {
      let h = -22 + fbm(x, z, 800, 3) * 10;
      const cell = 2600;
      const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const gx = cx + i, gz = cz + j;
        const px = (gx + 0.25 + hash2(gx * 7 + 1, gz * 13) * 0.5) * cell;
        const pz = (gz + 0.25 + hash2(gx * 3, gz * 11 + 5) * 0.5) * cell;
        const amp = 130 + hash2(gx * 17, gz * 19) * 170;
        const sig = 520 + hash2(gx * 23, gz * 29) * 340;
        const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
        h += amp * Math.exp(-d2 / (2 * sig * sig));
      }
      // guaranteed home island under Gullrock Strip
      const dHome = Math.hypot(x, z);
      h += 150 * Math.exp(-(dHome * dHome) / (2 * 780 * 780));
      return h + fbm(x + 3000, z, 340, 3) * 22 * smoothstep(0, 60, h);
    }
    case 'fjord': {
      const d = Math.abs(x - fjordCenterX(z));
      const t = smoothstep(480, 2500, d);
      return -14 + t * (430 + ridged(x, z, 1500) * 330) + fbm(x, z, 380, 3) * 30 * t;
    }
    default:
      return fbm(x, z, 900) * 80;
  }
}

// --- airfields -------------------------------------------------------------
// heading in radians, 0 = north (+z), clockwise. elev is sampled once from
// the raw heightfield, then terrain is flattened toward it near the strip.
export const AIRFIELDS = {
  coast: { name: 'Emerald Field', x: 1050, z: -700, heading: 0.35, length: 920, width: 46 },
  alpine: { name: 'Valley Strip', x: 60, z: -200, heading: 0.12, length: 820, width: 42 },
  canyon: { name: 'Ember Mesa Field', x: 1750, z: -2100, heading: 0.18, length: 960, width: 46 },
  city: { name: 'Harbor Runway 09', x: -250, z: -1980, heading: Math.PI / 2, length: 1150, width: 52 },
  storm: { name: 'Gullrock Strip', x: 0, z: 0, heading: 0.7, length: 800, width: 42 },
  fjord: { name: 'Fjordlight Strip', x: 980, z: 500, heading: -0.1, length: 860, width: 44 },
};
for (const [id, f] of Object.entries(AIRFIELDS)) {
  f.elev = Math.max(WATER_Y[id] + 4, rawHeight(id, f.x, f.z));
  f.fx = Math.sin(f.heading); f.fz = Math.cos(f.heading);
  f.rx = Math.cos(f.heading); f.rz = -Math.sin(f.heading);
}

function distToRunway(f, x, z) {
  const dx = x - f.x, dz = z - f.z;
  const along = clamp(dx * f.fx + dz * f.fz, -f.length / 2, f.length / 2);
  const px = f.x + f.fx * along, pz = f.z + f.fz * along;
  return Math.hypot(x - px, z - pz);
}

// Rescue pad (alpine mission): a platform on a shoulder of the ridge.
export const RESCUE_PAD = { x: -1150, z: 1500, radius: 34 };
RESCUE_PAD.y = rawHeight('alpine', RESCUE_PAD.x, RESCUE_PAD.z) + 3;

export function terrainHeight(biomeId, x, z) {
  let h = rawHeight(biomeId, x, z);
  const f = AIRFIELDS[biomeId];
  if (f) {
    const d = distToRunway(f, x, z);
    if (d < 620) h = lerp(f.elev, h, smoothstep(120, 620, d));
  }
  if (biomeId === 'alpine') {
    const d = Math.hypot(x - RESCUE_PAD.x, z - RESCUE_PAD.z);
    if (d < 260) h = lerp(RESCUE_PAD.y - 3, h, smoothstep(60, 260, d));
  }
  return h;
}
export const groundHeight = (biomeId, x, z) =>
  Math.max(terrainHeight(biomeId, x, z), WATER_Y[biomeId]);

// Where on the runway is (x,z)? along: -L/2..L/2 from centre, lat: metres
// right of centreline. onRunway when inside the paved rectangle (with margin).
export function runwayFrame(biomeId, x, z) {
  const f = AIRFIELDS[biomeId];
  const dx = x - f.x, dz = z - f.z;
  const along = dx * f.fx + dz * f.fz;
  const lat = dx * f.rx + dz * f.rz;
  return {
    field: f, along, lat,
    onRunway: Math.abs(along) <= f.length / 2 && Math.abs(lat) <= f.width / 2,
    nearField: Math.abs(along) <= f.length / 2 + 160 && Math.abs(lat) <= f.width / 2 + 90,
  };
}

// --- courses ---------------------------------------------------------------
// A chain of rings starting ahead of (sx,sz) flying `heading`. Canyon
// courses hug the gorge; others wander with seeded turns. Ring altitude
// keeps clear of the terrain but stays interestingly low.
export function makeRingCourse(biomeId, seed, count, sx, sz, heading, radius = 46) {
  const rng = mulberry32(seed);
  const rings = [];
  let x = sx, z = sz, h = heading;
  let y = groundHeight(biomeId, x, z) + 260;
  for (let i = 0; i < count; i++) {
    const step = 680 + rng() * 320;
    if (biomeId === 'canyon') {
      z += step * 0.92;
      x = canyonCenterX(z) + (rng() - 0.5) * 90;
      h = Math.atan2(x - (rings.length ? rings[rings.length - 1].x : sx),
        z - (rings.length ? rings[rings.length - 1].z : sz));
      y = 145 + rng() * 120;
    } else {
      h += (rng() - 0.5) * 1.15;
      // keep the course from wandering to infinity: bend back toward origin
      const distHome = Math.hypot(x, z);
      if (distHome > 4200) {
        const home = Math.atan2(-x, -z);
        h += wrapAngle(home - h) * 0.55;
      }
      x += Math.sin(h) * step;
      z += Math.cos(h) * step;
      const floor = groundHeight(biomeId, x, z);
      y = clamp(y + (rng() - 0.5) * 190, floor + 130, floor + 520);
      if (biomeId === 'city') y = clamp(y, 285, 460);
    }
    rings.push({ x, y, z, heading: h, radius, id: i });
  }
  if (biomeId !== 'canyon') {
    let px = sx, pz = sz;
    for (const ring of rings) {
      let highest = groundHeight(biomeId, ring.x, ring.z);
      for (let t = 0.25; t < 1; t += 0.25) {
        highest = Math.max(highest,
          groundHeight(biomeId, px + (ring.x - px) * t, pz + (ring.z - pz) * t));
      }
      ring.y = Math.max(ring.y, highest + 115);
      px = ring.x; pz = ring.z;
    }
  }
  return rings;
}

export function makeStars(biomeId, seed, count, sx, sz, heading) {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const stars = [];
  let x = sx, z = sz, h = heading;
  for (let i = 0; i < count; i++) {
    h += (rng() - 0.5) * 1.3;
    const step = 520 + rng() * 420;
    x += Math.sin(h) * step; z += Math.cos(h) * step;
    if (Math.hypot(x, z) > 4600) { x *= 0.6; z *= 0.6; }
    const y = groundHeight(biomeId, x, z) + 150 + rng() * 320;
    stars.push({ x, y, z, id: i, taken: false });
  }
  return stars;
}

// --- city buildings & rooftop pads -----------------------------------------
const buildingCache = new Map();
export function buildingAt(gx, gz) {
  const key = gx + ',' + gz;
  if (buildingCache.has(key)) return buildingCache.get(key);
  const spacing = 118;
  const x = gx * spacing + (hash2(gx * 31, gz * 7) - 0.5) * 22;
  const z = gz * spacing + (hash2(gx * 5, gz * 37) - 0.5) * 22;
  let b = null;
  const d = Math.hypot(x * 0.92, z);
  const road = ((gx % 5) + 5) % 5 === 0 || ((gz % 5) + 5) % 5 === 0;
  if (!road && d < 2350 && terrainHeight('city', x, z) > 2) {
    const rf = runwayFrame('city', x, z);
    if (!(Math.abs(rf.along) < 900 && Math.abs(rf.lat) < 260)) {
      const downtown = clamp(1 - d / 2400, 0, 1);
      const hgt = 26 + hash2(gx * 41, gz * 43) * (40 + downtown * downtown * 190);
      b = {
        x, z, w: 44 + hash2(gx * 3, gz * 47) * 30, d: 44 + hash2(gx * 53, gz * 2) * 30,
        h: hgt, hue: hash2(gx * 59, gz * 61), gx, gz,
      };
    }
  }
  buildingCache.set(key, b);
  return b;
}
export function buildingsNear(x, z, radius) {
  const spacing = 118;
  const out = [];
  const gx0 = Math.floor((x - radius) / spacing), gx1 = Math.floor((x + radius) / spacing);
  const gz0 = Math.floor((z - radius) / spacing), gz1 = Math.floor((z + radius) / spacing);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const b = buildingAt(gx, gz);
      if (b && Math.hypot(b.x - x, b.z - z) < radius + 80) out.push(b);
    }
  }
  return out;
}
// Rooftop drop pads: tall-ish buildings spread over the city, seeded pick.
export function makeDropPads(seed, count) {
  const rng = mulberry32(seed ^ 0x51ab);
  const pads = [];
  let guard = 0;
  while (pads.length < count && guard++ < 4000) {
    const gx = Math.floor((rng() - 0.5) * 34);
    const gz = Math.floor((rng() - 0.5) * 34);
    const b = buildingAt(gx, gz);
    if (!b || b.h < 55) continue;
    if (pads.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < 700)) continue;
    pads.push({ x: b.x, y: b.h + 9, z: b.z, radius: 30, id: pads.length, done: false });
  }
  return pads;
}

// --- trees / balloons / boats (decorative, deterministic) ------------------
export function treesNear(biomeId, x, z, radius) {
  if (biomeId === 'city' || biomeId === 'canyon') return [];
  const spacing = 86;
  const out = [];
  const gx0 = Math.floor((x - radius) / spacing), gx1 = Math.floor((x + radius) / spacing);
  const gz0 = Math.floor((z - radius) / spacing), gz1 = Math.floor((z + radius) / spacing);
  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      if (hash2(gx * 67, gz * 71) < 0.45) continue;
      const tx = gx * spacing + (hash2(gx * 73, gz * 3) - 0.5) * 40;
      const tz = gz * spacing + (hash2(gx * 2, gz * 79) - 0.5) * 40;
      const h = terrainHeight(biomeId, tx, tz);
      if (h < WATER_Y[biomeId] + 3) continue;
      if (biomeId === 'alpine' && h > 430) continue;
      if (biomeId === 'fjord' && h > 300) continue;
      const rf = runwayFrame(biomeId, tx, tz);
      if (Math.abs(rf.along) < rf.field.length / 2 + 90 && Math.abs(rf.lat) < 120) continue;
      out.push({ x: tx, y: h, z: tz, s: 0.8 + hash2(gx * 83, gz * 89) * 0.9 });
    }
  }
  return out;
}

export const BALLOONS = [
  { biome: 'coast', x: -900, y: 340, z: 1500, c1: '#e4572e', c2: '#f2a03d' },
  { biome: 'coast', x: 1600, y: 430, z: 2600, c1: '#1b6ac9', c2: '#f4f6f8' },
  { biome: 'canyon', x: 300, y: 520, z: 1800, c1: '#c93a54', c2: '#ffd9a0' },
  { biome: 'alpine', x: -1400, y: 760, z: 900, c1: '#2e8b6e', c2: '#fbfbf7' },
];
export const BOATS = [
  { biome: 'coast', x: -1900, z: 600, heading: 0.4 },
  { biome: 'coast', x: -1500, z: -1400, heading: 2.6 },
  { biome: 'coast', x: -2400, z: 2100, heading: 1.2 },
  { biome: 'fjord', x: -200, z: -900, heading: 0.1 },
  { biome: 'city', x: -2100, z: -300, heading: 1.8 },
];
