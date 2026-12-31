// 3D World, Courses, Biomes, Lakes, Towns, Terrain Heightfield, Weather & Wing Specs

export const CLIFF_Z = 0;
export const CLIFF_Y = 115; // Default launch cliff height above floor (y = 0)
export const CLIFF_HALF_W = 140; // Flat cliff plateau width (x in [-140, 140])
export const CLIFF_BACK_Z = 160; // Plateau extends behind launch (z > 0)
export const CLOUD_Y = 340; // Cloudbase ceiling altitude
export const MAX_FLIGHT_Y = CLOUD_Y - 14; // Cannot fly above cloudbase
export const PROC_SPEED_SCALE = 0.72; // Calmer, more realistic flight pace on procedural courses
export const VALLEY_HALF_W = 460; // Playable valley corridor width
export const WORLD_HALF_W = 680; // Full terrain mesh half-width (canyon walls outside valley)

export const ROUTES = [
  { id: 'out_back', label: 'OUT & RETURN' },
  { id: 'one_way', label: 'OUT TO GOAL' },
  { id: 'triangle', label: 'FAI TRIANGLE', realOnly: true },
  { id: 'free', label: 'FREE FLIGHT' },
];

export const TIME_OF_DAY = [
  { id: 'midday', label: 'MIDDAY', thermalMult: 1.0, sinkMult: 1.0 },
  { id: 'golden', label: 'GOLDEN HOUR', thermalMult: 0.78, sinkMult: 0.72 },
];

export const WIND_LEVELS = [
  { id: 'light', label: 'LIGHT', mult: 0.65, gustAmp: 1.5 },
  { id: 'moderate', label: 'MODERATE', mult: 1.35, gustAmp: 3.0 },
  { id: 'strong', label: 'STRONG', mult: 2.15, gustAmp: 4.8 },
];

export const DIFFICULTIES = [
  {
    id: 'easy',
    label: 'EASY',
    sinkMultiplier: 0.78,
    sinkZoneDelta: -1,
    stormDelta: -2,
    initialThermalsDelta: 2,
    maxThermals: 11,
    thermalIntervalMin: 2.5,
  },
  {
    id: 'medium',
    label: 'MEDIUM',
    sinkMultiplier: 1.0,
    sinkZoneDelta: 0,
    stormDelta: 0,
    initialThermalsDelta: 0,
    maxThermals: 9,
    thermalIntervalMin: 3.5,
  },
  {
    id: 'hard',
    label: 'HARD',
    sinkMultiplier: 1.25,
    sinkZoneDelta: 2,
    stormDelta: 3,
    initialThermalsDelta: -2,
    maxThermals: 6,
    thermalIntervalMin: 5.0,
  },
];

// Flight characteristics per wing. Speeds are in MPH (also sim units/sec).
export const WINGS = {
  hang: {
    name: 'HANG GLIDER',
    trimSpeed: 25,
    glideRatio: 12,
    maxDiveBoost: 24,
    topSpeedSink: 8.9,
    stallSpeed: 18,
    stallTime: 2.5,
    buffetBoost: -5,
    thermalClimb: 1.0,
    stallRecovery: 1.0,
    stallDrop: 13.7,
    maxBank: (48 * Math.PI) / 180,
    rollRate: 2.5,
    turnAuthority: 38,
  },
  para: {
    name: 'PARAGLIDER',
    trimSpeed: 19,
    glideRatio: 10,
    maxDiveBoost: 14,
    topSpeedSink: 7.6,
    stallSpeed: 15,
    stallTime: 2.5,
    buffetBoost: -2.9,
    thermalClimb: 1.12,
    stallRecovery: 1.5,
    stallDrop: 18.0,
    maxBank: (36 * Math.PI) / 180,
    rollRate: 2.0,
    turnAuthority: 36,
  },
};

export function getPolarSink(wing, airspeed) {
  const bestSpeed = wing.bestGlideSpeed ?? wing.trimSpeed;
  const dv = airspeed - bestSpeed;
  const topSpeed = wing.trimSpeed + wing.maxDiveBoost;
  const curve = (wing.topSpeedSink - topSpeed / wing.glideRatio) / (topSpeed - bestSpeed) ** 2;
  return airspeed / wing.glideRatio + curve * dv * dv;
}

export const LEVELS = [
  {
    id: 1,
    name: 'RED DESERT',
    theme: 'desert',
    scenery: 'dunes',
    length: 2400,
    skyTop: 0x1b3a8a,
    skyHorizon: 0x9ec8e8,
    fogColor: 0xc9b49a,
    groundColor: 0xc2613a,
    duneColor: 0xd47a4c,
    rockColor: 0x8b4228,
    peakColor: 0xb86f4d,
    cliffTopColor: 0xcfa06e,
    sunColor: 0xfff3d1,
    baseSink: 2.08,
    stormCount: 4,
    mountainCount: 2,
    chargeDuration: 5.4,
  },
  {
    id: 2,
    name: 'SCORCHED FLATS',
    theme: 'desert',
    scenery: 'mesas',
    length: 2900,
    skyTop: 0x261d5c,
    skyHorizon: 0xd9876c,
    fogColor: 0xc98c72,
    groundColor: 0xb35232,
    duneColor: 0xc96b38,
    rockColor: 0x6e3123,
    peakColor: 0xa65336,
    cliffTopColor: 0xc98b5b,
    sunColor: 0xffc88a,
    baseSink: 2.08,
    stormCount: 6,
    mountainCount: 3,
    chargeDuration: 5.0,
  },
  {
    id: 3,
    name: 'SOLAR CANYON',
    theme: 'desert',
    scenery: 'canyon',
    length: 3400,
    skyTop: 0x104a7a,
    skyHorizon: 0x89d6de,
    fogColor: 0xb8c7c4,
    groundColor: 0xb86d3b,
    duneColor: 0xd49655,
    rockColor: 0x733d22,
    peakColor: 0xc28a59,
    cliffTopColor: 0xd6aa74,
    sunColor: 0xfff8de,
    baseSink: 2.08,
    stormCount: 8,
    mountainCount: 4,
    chargeDuration: 4.6,
  },
];

// Courses offered on the main menu:
// 5 procedural courses ordered from easiest to hardest, followed by 3 curated real-world sites.
export const COURSES = [
  {
    id: 'alpine',
    label: 'ALPINE RIDGE',
    difficultyBadge: { label: 'EASY', tone: 'easy' },
    def: {
      name: 'ALPINE RIDGE',
      tagline: 'OUT AROUND THE PYLON AND BACK',
      theme: 'alpine',
      scenery: 'hills',
      singleCourse: true,
      cliffY: 150, // High alpine launch
      length: 4120,
      maxHeadwind: 7,
      maxTailwind: 7,
      mountainSpots: [
        [650, 900, 0.95, 1.0],
        [1400, 1700, 1.28, 1.25],
        [2250, 2500, 0.85, 1.0],
        [3050, 3350, 1.28, 1.25],
      ],
      towns: [{ d0: 1930, d1: 2110 }],
      tier: 3,
      cloudCount: 26,
      startThermals: 5,
      extraThermals: 8,
      thermalRate: 2.4,
      stormCount: 2,
      noDustDevils: true,
      skyTop: 0x15347a,
      skyHorizon: 0xa9cef2,
      fogColor: 0xc2d4e8,
      groundColor: 0x4d7d52,
      duneColor: 0x5f9162,
      rockColor: 0x6a727d,
      peakColor: 0xeaf1f7, // Snow-capped alpine peaks
      cliffTopColor: 0x7b8c76,
      sunColor: 0xffffff,
    },
  },
  {
    id: 'race',
    label: 'DESERT RACE',
    difficultyBadge: { label: 'EASY–MED', tone: 'moderate' },
  },
  {
    id: 'lake',
    label: 'LAKE CROSSING',
    difficultyBadge: { label: 'MEDIUM', tone: 'medium' },
    def: {
      name: 'LAKE CROSSING',
      tagline: 'STRAIGHT OUT TO GOAL, OVER THE LAKE',
      theme: 'valley',
      scenery: 'hills',
      singleCourse: true,
      oneWay: true,
      goalDist: 8000,
      length: 8500,
      // Outbound distance intervals [d0, d1] (z from -d1 to -d0)
      lakes: [{ d0: 5300, d1: 6100 }],
      towns: [{ d0: 5080, d1: 5260 }],
      maxHeadwind: 6,
      mountainSpots: [
        [650, 1000, 1.0, 1.0],
        [1700, 2150, 0.78, 0.95],
        [2950, 3400, 1.0, 1.0],
        [4100, 4500, 0.78, 0.95],
      ],
      tier: 5,
      cloudCount: 42,
      extraThermals: 7,
      thermalRate: 1.7,
      stormCount: 9,
      noDustDevils: true,
      skyTop: 0x164a8a,
      skyHorizon: 0x9be0ea,
      fogColor: 0xb7d4d6,
      groundColor: 0x4f8a4b,
      duneColor: 0x67a358,
      rockColor: 0x5c6b57,
      peakColor: 0x7f8f76,
      cliffTopColor: 0x6da35c,
      sunColor: 0xfff8de,
    },
  },
  {
    id: 'tour',
    label: 'ALPINE GRAND TOUR',
    difficultyBadge: { label: 'HARD', tone: 'hard' },
    def: {
      name: 'ALPINE GRAND TOUR',
      tagline: 'STRAIGHT OUT TO GOAL',
      theme: 'alpine',
      scenery: 'hills',
      singleCourse: true,
      oneWay: true,
      cliffY: 150,
      goalDist: 10000,
      length: 10500,
      lakes: [{ d0: 4700, d1: 5600 }],
      towns: [
        { d0: 4480, d1: 4660 },
        { d0: 9520, d1: 9700 },
      ],
      maxHeadwind: 5,
      mountainSpots: [
        [750, 1050, 0.95, 1.0],
        [1800, 2200, 1.28, 1.25],
        [3200, 3600, 0.85, 1.0],
        [6500, 6900, 1.28, 1.25],
        [8000, 8500, 0.95, 1.0],
      ],
      tier: 5,
      cloudCount: 52,
      startThermals: 10,
      extraThermals: 15,
      thermalRate: 3.6,
      stormCount: 10,
      noDustDevils: true,
      skyTop: 0x15347a,
      skyHorizon: 0xa9cef2,
      fogColor: 0xc2d4e8,
      groundColor: 0x4d7d52,
      duneColor: 0x5f9162,
      rockColor: 0x6a727d,
      peakColor: 0xeaf1f7,
      cliffTopColor: 0x7b8c76,
      sunColor: 0xffffff,
    },
  },
  {
    id: 'desert',
    label: 'DESERT DISTANCE',
    difficultyBadge: { label: 'EXPERT', tone: 'expert' },
    def: {
      name: 'DESERT DISTANCE',
      tagline: 'STRAIGHT OUT TO GOAL',
      theme: 'desert',
      scenery: 'mesas',
      singleCourse: true,
      oneWay: true,
      goalDist: 9000,
      length: 9500,
      maxHeadwind: 6,
      mountainSpots: [
        [900, 1400, 1.0, 1.0],
        [2600, 3200, 0.8, 0.9],
        [4500, 5200, 1.05, 1.0],
        [6700, 7400, 0.8, 0.95],
      ],
      tier: 5,
      cloudCount: 42,
      extraThermals: 4,
      thermalRate: 1.3,
      stormCount: 9,
      skyTop: 0x1b3a8a,
      skyHorizon: 0x9ec8e8,
      fogColor: 0xc9b49a,
      groundColor: 0xc2613a,
      duneColor: 0xd47a4c,
      rockColor: 0x8b4228,
      peakColor: 0xb86f4d,
      cliffTopColor: 0xcfa06e,
      sunColor: 0xfff3d1,
    },
  },
  {
    id: 'random',
    label: 'RANDOM COURSE',
    isRandom: true,
    difficultyBadge: { label: 'VARIED', tone: 'random' },
  },
  {
    id: 'mount7',
    label: 'MOUNT 7, GOLDEN BC (REAL)',
    realSiteId: 'mount7',
    def: {
      name: 'MOUNT 7, GOLDEN BC',
      tagline: 'REAL TOPOGRAPHY · COLUMBIA VALLEY XC',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 48,
      startThermals: 9,
      extraThermals: 12,
      thermalRate: 2.0,
      stormCount: 0,
      skyTop: 0x163d82,
      skyHorizon: 0xa6cff0,
      fogColor: 0xbcd1e3,
      groundColor: 0x3f5e42,
      sunColor: 0xfffaf0,
    },
  },
  {
    id: 'mont_st_pierre',
    label: 'MONT-SAINT-PIERRE, QC (REAL)',
    realSiteId: 'mont_st_pierre',
    def: {
      name: 'MONT-SAINT-PIERRE, QC',
      tagline: 'REAL TOPOGRAPHY · GASPÉ COASTAL CLIFFS',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 30,
      startThermals: 6,
      extraThermals: 8,
      thermalRate: 2.0,
      stormCount: 0,
      skyTop: 0x13427e,
      skyHorizon: 0x9fd0ee,
      fogColor: 0xbcd6e6,
      groundColor: 0x2c5c48,
      sunColor: 0xfffcf2,
    },
  },
  {
    id: 'annecy',
    label: 'LAKE ANNECY, FRANCE (REAL)',
    realSiteId: 'annecy',
    def: {
      name: 'LAKE ANNECY, FRANCE',
      tagline: 'REAL TOPOGRAPHY · COL DE LA FORCLAZ',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 34,
      startThermals: 6,
      extraThermals: 8,
      thermalRate: 2.0,
      stormCount: 0,
      skyTop: 0x16428c,
      skyHorizon: 0xa4d2f2,
      fogColor: 0xc2d8ea,
      groundColor: 0x3b6e4c,
      sunColor: 0xfffdf5,
    },
  },
  {
    id: 'oludeniz',
    label: 'BABADAĞ, ÖLÜDENİZ TURKEY (REAL)',
    realSiteId: 'oludeniz',
    def: {
      name: 'BABADAĞ, ÖLÜDENİZ TURKEY',
      tagline: 'REAL TOPOGRAPHY · MEDITERRANEAN COASTAL ALPINE',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 36,
      startThermals: 7,
      extraThermals: 9,
      thermalRate: 2.1,
      stormCount: 0,
      skyTop: 0x104a96,
      skyHorizon: 0x9cdbf2,
      fogColor: 0xbdd9ea,
      groundColor: 0x4b6e48,
      sunColor: 0xfffbe8,
    },
  },
  {
    id: 'toronto',
    label: 'CN TOWER, TORONTO (3D CITY)',
    realSiteId: 'toronto',
    def: {
      name: 'CN TOWER, TORONTO',
      tagline: '3D SKYLINE · LAUNCH OFF THE EDGEWALK (356M)',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 32,
      startThermals: 8,
      extraThermals: 10,
      thermalRate: 2.4,
      stormCount: 0,
      skyTop: 0x143e84,
      skyHorizon: 0x9ecdf0,
      fogColor: 0xbfd4e6,
      groundColor: 0x3c4b58,
      sunColor: 0xfffbf0,
    },
  },
  {
    id: 'nyc',
    label: 'EMPIRE STATE, NEW YORK (3D CITY)',
    realSiteId: 'nyc',
    def: {
      name: 'EMPIRE STATE, NEW YORK',
      tagline: '3D MANHATTAN · LAUNCH OFF 86TH FLOOR (320M)',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 34,
      startThermals: 8,
      extraThermals: 10,
      thermalRate: 2.4,
      stormCount: 0,
      skyTop: 0x143d82,
      skyHorizon: 0xa2cef0,
      fogColor: 0xc2d5e6,
      groundColor: 0x3d4854,
      sunColor: 0xfffaf0,
    },
  },
  {
    id: 'paris',
    label: 'EIFFEL TOWER, PARIS (3D CITY)',
    realSiteId: 'paris',
    def: {
      name: 'EIFFEL TOWER, PARIS',
      tagline: '3D PARIS · LAUNCH OFF THE SUMMIT DECK (276M)',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 34,
      startThermals: 8,
      extraThermals: 10,
      thermalRate: 2.4,
      stormCount: 0,
      skyTop: 0x1a428a,
      skyHorizon: 0xaad0ee,
      fogColor: 0xc6d5e4,
      groundColor: 0x4d565e,
      sunColor: 0xfffaf0,
    },
  },
  {
    id: 'rio',
    label: 'CORCOVADO, RIO DE JANEIRO (3D CITY)',
    realSiteId: 'rio',
    def: {
      name: 'CORCOVADO, RIO DE JANEIRO',
      tagline: '3D TOPOGRAPHY & SKYLINE · CHRIST THE REDEEMER TO SUGARLOAF',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 34,
      startThermals: 8,
      extraThermals: 10,
      thermalRate: 2.4,
      stormCount: 0,
      skyTop: 0x124b94,
      skyHorizon: 0x9cd8f0,
      fogColor: 0xbdd8e6,
      groundColor: 0x2d5e3a,
      sunColor: 0xfffbe8,
    },
  },
  {
    id: 'calgary_tower',
    label: 'CALGARY TOWER, CALGARY (3D CITY)',
    realSiteId: 'calgary_tower',
    def: {
      name: 'CALGARY TOWER, CALGARY',
      tagline: '3D SKYLINE · LAUNCH OFF THE CALGARY TOWER (191M)',
      theme: 'real',
      scenery: 'real',
      singleCourse: true,
      noDustDevils: true,
      tier: 3,
      cloudCount: 34,
      startThermals: 8,
      extraThermals: 10,
      thermalRate: 2.4,
      stormCount: 0,
      skyTop: 0x15448e,
      skyHorizon: 0xa6d2f2,
      fogColor: 0xc2d8ea,
      groundColor: 0x4d5d4e,
      sunColor: 0xfffaf0,
    },
  },
];

export const PROCEDURAL_COURSE_COUNT = 5;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * True when world z is over a procedural lake (or within margin of its shoreline).
 */
export function isOverWater(level, z, margin = 0) {
  if (!level?.lakes || level.lakes.length === 0) return false;
  const d = -z;
  return level.lakes.some((l) => d > l.d0 - margin && d < l.d1 + margin);
}

/**
 * Unified 2D water check across BOTH procedural lakes and real-world ocean/lakes (e.g. Lake Annecy, St. Lawrence).
 */
export function isPointOverWater(level, x, z, margin = 0) {
  if (isOverWater(level, z, margin)) return true;
  if (!level?.realSite?.meta) return false;

  const meta = level.realSite.meta;
  const h = sampleTerrainHeight(x, z, level);

  if (meta.hasOcean) {
    if (h < 1.8) return true;
    if (margin > 0) {
      return (
        sampleTerrainHeight(x + margin, z, level) < 1.8 ||
        sampleTerrainHeight(x - margin, z, level) < 1.8 ||
        sampleTerrainHeight(x, z + margin, level) < 1.8 ||
        sampleTerrainHeight(x, z - margin, level) < 1.8
      );
    }
    return false;
  }

  if (typeof meta.waterY === 'number') {
    const wy = meta.waterY;
    const tol = typeof meta.waterTol === 'number' ? meta.waterTol : 2.6;
    const isFlatLake = (px, pz) => {
      const ch = sampleTerrainHeight(px, pz, level);
      if (Math.abs(ch - wy) > tol) return false;
      const eps = 35;
      const d1 = Math.abs(sampleTerrainHeight(px + eps, pz, level) - ch);
      const d2 = Math.abs(sampleTerrainHeight(px - eps, pz, level) - ch);
      const d3 = Math.abs(sampleTerrainHeight(px, pz + eps, level) - ch);
      const d4 = Math.abs(sampleTerrainHeight(px, pz - eps, level) - ch);
      return Math.max(d1, d2, d3, d4) <= 2.4;
    };
    if (isFlatLake(x, z)) return true;
    if (margin > 0) {
      return (
        isFlatLake(x + margin, z) ||
        isFlatLake(x - margin, z) ||
        isFlatLake(x, z + margin) ||
        isFlatLake(x, z - margin)
      );
    }
  }
  return false;
}

/**
 * Deterministic 3D heightfield for the valley/desert/alpine terrain, launch cliff, lakes, mountains & canyon walls.
 */
export function sampleTerrainHeight(x, z, level) {
  // Real-world DEM heightmap: when meshGrid is built, use exact barycentric triangle interpolation
  // matching Three.js PlaneGeometry so collision height matches the rendered 3D mountains 1:1.
  if (level?.realSite?.meshGrid && level.realSite.meshSize) {
    const { meshGrid, meshSize, worldSpan } = level.realSite;
    const u = Math.max(0, Math.min(meshSize - 1.0001, (x / worldSpan + 0.5) * (meshSize - 1)));
    const v = Math.max(0, Math.min(meshSize - 1.0001, (z / worldSpan + 0.5) * (meshSize - 1)));
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = u - x0;
    const fy = v - y0;
    const i00 = y0 * meshSize + x0;
    const h00 = meshGrid[i00];
    const h10 = meshGrid[i00 + 1];
    const h01 = meshGrid[i00 + meshSize];
    const h11 = meshGrid[i00 + meshSize + 1];
    // Three.js PlaneGeometry splits each quad along (x0+1, y0) -- (x0, y0+1)
    if (fx + fy <= 1) {
      return h00 + (h10 - h00) * fx + (h01 - h00) * fy;
    }
    return h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fy);
  }
  if (level?.realSite?.heightGrid) {
    const { heightGrid, size, worldSpan } = level.realSite;
    const u = Math.max(0, Math.min(size - 1.001, (x / worldSpan + 0.5) * (size - 1)));
    const v = Math.max(0, Math.min(size - 1.001, (z / worldSpan + 0.5) * (size - 1)));
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const fx = u - x0;
    const fy = v - y0;
    const i00 = y0 * size + x0;
    const h00 = heightGrid[i00];
    const h10 = heightGrid[i00 + 1];
    const h01 = heightGrid[i00 + size];
    const h11 = heightGrid[i00 + size + 1];
    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return h0 + (h1 - h0) * fy;
  }

  const cliffY = level?.cliffY ?? CLIFF_Y;
  let h = 0;

  // Flat lake basin (water surface rendered at y = 1.6)
  if (isOverWater(level, z, 0)) {
    const absX = Math.abs(x);
    if (absX > 360) {
      const wallT = smoothstep(360, WORLD_HALF_W, absX);
      return wallT * 145 * (1 + 0.2 * Math.sin(z * 0.009));
    }
    return 0;
  }

  // Subtle floor undulations (kept gentle for safe landings; smoothly zeroed near lake shores)
  let shoreFade = 1;
  if (level?.lakes) {
    const d = -z;
    for (const l of level.lakes) {
      const distShore = Math.min(Math.abs(d - l.d0), Math.abs(d - l.d1));
      if (distShore < 70) shoreFade = Math.min(shoreFade, smoothstep(0, 70, distShore));
    }
  }
  const duneAmp = level?.scenery === 'dunes' ? 3.2 : 2.2;
  const floorNoise =
    (Math.sin(x * 0.014 + z * 0.011) * duneAmp +
      Math.cos(x * 0.028 - z * 0.019) * (duneAmp * 0.45)) *
    shoreFade;
  h = Math.max(0, floorNoise);

  // Launch cliff plateau: flat top at cliffY for z >= 0, steep escarpment dropping from z = 0 to z = -46
  if (z > -52) {
    const cliffSlope = smoothstep(-46, 0, z);
    const cliffHeight = cliffY * cliffSlope;
    if (cliffHeight > h) h = cliffHeight;
  }

  // Valley side canyon walls / bordering mountains outside |x| > 330
  const absX = Math.abs(x);
  if (absX > 330) {
    const wallT = smoothstep(330, WORLD_HALF_W, absX);
    const rimNoise =
      1 + 0.25 * Math.sin(z * 0.009 + (x > 0 ? 1.2 : 4.1)) + 0.15 * Math.cos(z * 0.023);
    const wallH = wallT * (level?.theme === 'alpine' ? 255 : 215) * rimNoise;
    if (wallH > h) h = wallH;
  }

  // Far back wall beyond the course end
  const farZ = -(level?.length || 2400) - 160;
  if (z < farZ) {
    const backT = smoothstep(farZ, farZ - 260, z);
    const backH = backT * 235 * (1 + 0.2 * Math.sin(x * 0.015));
    if (backH > h) h = backH;
  }

  // Procedural 3D cross-valley mountain ridges with a carved high pass (saddle)
  if (level?.mountains) {
    for (const m of level.mountains) {
      if (m.isRidge) {
        const dz = Math.abs(z - m.z) / m.rz;
        if (dz < 1) {
          // Multi-peak wall-to-wall ridgeline with a clear lower saddle at m.passX
          const crestNoise =
            0.92 +
            0.15 * Math.sin(x * 0.0115 + m.seed) +
            0.09 * Math.cos(x * 0.024 - m.seed * 1.7);
          const rawCrest = m.peakY * crestNoise;
          const passDx = (x - m.passX) / m.passWidth;
          const passDip = Math.exp(-(passDx * passDx));
          const crestY = rawCrest - Math.max(0, rawCrest - m.passY) * passDip;

          let profile = 1 - dz;
          if (m.flatTop) profile = Math.min(1, profile * 1.32);
          const my = Math.max(0, crestY * Math.pow(Math.max(0, profile), 1.22));
          if (my > h) h = my;
        }
      } else {
        const dx = (x - m.x) / m.rx;
        const dz = (z - m.z) / m.rz;
        const distSq = dx * dx + dz * dz;
        if (distSq < 1) {
          const dist = Math.sqrt(distSq);
          const flute = 1 + 0.08 * Math.sin(Math.atan2(dz, dx) * 5 + m.seed);
          let profile = (1 - dist) * flute;
          if (m.flatTop) profile = Math.min(1, profile * 1.25);
          const my = Math.max(0, m.peakY * Math.pow(Math.max(0, profile), 1.15));
          if (my > h) h = my;
        }
      }
    }
  }

  return h;
}

/**
 * Landable ground surface height at (x, z), accounting for elevated landable landmarks
 * such as the open Rogers Centre / SkyDome baseball field.
 */
export function sampleLandingSurfaceHeight(x, z, level) {
  const extraLms = level?.realSite?.meta?.extraLandmarks;
  if (Array.isArray(extraLms)) {
    for (let i = 0; i < extraLms.length; i++) {
      const lm = extraLms[i];
      if (lm.type === 'rogers_centre') {
        const s = lm.scale || 0.884;
        if (Math.hypot(x - lm.x, z - lm.z) < 72 * s) {
          return lm.y + 8.3 * s;
        }
      }
    }
  }
  return sampleTerrainHeight(x, z, level);
}

/**
 * Wind vector (wx, wz) at position (z, y, elapsed), with:
 * - User-selected wind strength multiplier (LIGHT / MODERATE / STRONG)
 * - Altitude wind gradient (calmer near ground, stronger aloft near ridges/cloudbase)
 * - Smooth spatial + temporal gusts
 */
export function getWindAt(level, z, y = null, elapsed = 0) {
  const baseZ = level.windZ || 0;
  const baseX = level.windX || 0;
  const seed = level.windSeed || 0;
  const gustAmp = level.windGustAmp ?? 3.0;

  // Spatial + time-varying gust
  const gustZ =
    Math.sin(z * 0.0045 + seed + elapsed * 0.28) * (gustAmp * 0.72) +
    Math.cos(elapsed * 0.65 + seed * 1.3) * (gustAmp * 0.28);
  const gustX =
    Math.cos(z * 0.0032 + seed * 1.7 + elapsed * 0.24) * (gustAmp * 0.55) +
    Math.sin(elapsed * 0.52 + seed) * (gustAmp * 0.25);

  // Altitude wind gradient: 0.70x near valley floor -> 1.24x high aloft
  let altMult = 1.0;
  if (typeof y === 'number') {
    const refTop = level.maxFlightY ?? MAX_FLIGHT_Y;
    const altNorm = Math.max(0, Math.min(1, y / Math.max(100, refTop)));
    altMult = 0.7 + altNorm * 0.54;
  }

  const maxHead = level.maxHeadwind ?? 20;
  const maxTail = level.maxTailwind ?? 20;
  const maxCross = 18;
  return {
    wx: Math.max(-maxCross, Math.min(maxCross, (baseX + gustX) * altMult)),
    wz: Math.max(-maxTail, Math.min(maxHead, (baseZ + gustZ) * altMult)),
  };
}

/**
 * Ridge lift (+vy) on windward mountain slopes and mild leeward sink (-vy) downwind.
 */
export function getRidgeEffectAt(level, x, y, z) {
  const wind = getWindAt(level, z);
  const windSpeed = Math.hypot(wind.wx, wind.wz);
  if (windSpeed < 1.2) return 0;

  // Real-world topography: compute true 3D terrain slope gradient via finite differences
  if (level?.realSite?.heightGrid) {
    const h0 = sampleTerrainHeight(x, z, level);
    const agl = y - h0;
    const ridgeCeiling = 260;
    if (agl < 0 || agl > ridgeCeiling) return 0;
    const eps = 65;
    const dhdx = (sampleTerrainHeight(x + eps, z, level) - sampleTerrainHeight(x - eps, z, level)) / (2 * eps);
    const dhdz = (sampleTerrainHeight(x, z + eps, level) - sampleTerrainHeight(x, z - eps, level)) / (2 * eps);
    // Wind blowing UPHILL (positive dot with elevation gradient) produces ridge lift!
    const upslope = wind.wx * dhdx + wind.wz * dhdz;
    const prox = Math.max(0, 1 - agl / ridgeCeiling);
    if (upslope > 0.05) return Math.min(11.5, upslope * 4.5 * prox);
    if (upslope < -0.05) return Math.max(-5.5, upslope * 1.8 * prox);
    return 0;
  }

  if (!level.mountains || level.mountains.length === 0) return 0;

  // True slope-gradient ridge lift & lee-side rotor sink on procedural cross-valley ridges
  const h0 = sampleTerrainHeight(x, z, level);
  const agl = y - h0;
  if (h0 < 12 || agl < 0 || agl > 110) return 0;

  const eps = 18;
  const dhdx = (sampleTerrainHeight(x + eps, z, level) - sampleTerrainHeight(x - eps, z, level)) / (2 * eps);
  const dhdz = (sampleTerrainHeight(x, z + eps, level) - sampleTerrainHeight(x, z - eps, level)) / (2 * eps);
  // Wind blowing UPHILL (positive dot with terrain elevation gradient) produces ridge lift;
  // Wind blowing DOWNHILL produces lee-side sink & rotor turbulence (stronger in Moderate/Strong wind).
  const upslope = wind.wx * dhdx + wind.wz * dhdz;
  if (upslope > 0.15 && agl <= 85) {
    const prox = Math.max(0, 1 - agl / 85);
    return Math.min(10.5, upslope * 2.2 * prox);
  }
  if (upslope < -0.15) {
    const windId = level.windLevelId || 'moderate';
    if (windId === 'light') {
      if (agl > 75) return 0;
      const prox = Math.max(0, 1 - agl / 75);
      return Math.max(-2.5, upslope * 0.6 * prox);
    }
    const leeCeiling = windId === 'strong' ? 110 : 95;
    if (agl > leeCeiling) return 0;
    const prox = Math.max(0, 1 - agl / leeCeiling);
    const mult = windId === 'strong' ? 1.35 : 1.15;
    const cap = windId === 'strong' ? -8.2 : -6.2;
    return Math.max(cap, upslope * mult * prox);
  }
  return 0;
}

export function createThermalAt(x, z, level, strength = 11.5, radius = 78, immediate = false) {
  const groundY = sampleTerrainHeight(x, z, level);
  const topY = level?.maxFlightY ?? MAX_FLIGHT_Y;
  return {
    id: Math.random().toString(36).slice(2, 9),
    x: Math.round(x),
    z: Math.round(z),
    radius,
    bottomY: groundY,
    topY,
    strength,
    phase: Math.random() * Math.PI * 2,
    whooshDelay: immediate ? 0 : 1.15,
    visible: immediate,
    reveal: immediate ? 1 : 0,
    life: 22 + Math.random() * 8,
    hasBird: Math.random() < (level?.realSite ? 0.65 : 0.5),
    birdPhase: Math.random() * Math.PI * 2,
    birdAlt: 0.25 + Math.random() * 0.5,
  };
}

export function clearOfSinkZone(tx, tz, radius, level) {
  if (isPointOverWater(level, tx, tz, 45)) return false;
  for (const sz of level.sinkZones) {
    const dist = Math.hypot(tx - sz.x, tz - sz.z);
    if (dist < radius * 0.75 + sz.radius + 10) return false;
  }
  return true;
}

/**
 * Score how strong a thermal trigger a real-world DEM point (x, z) is:
 * favors sun-facing slopes (S/SW at midday, W/SW at golden hour) and convex ridge crests/spurs.
 */
export function scoreRealThermalSpot(x, z, level) {
  if (!level?.realSite?.heightGrid) return { score: 1, strengthMult: 1 };
  if (isPointOverWater(level, x, z, 55)) return { score: -1, strengthMult: 0 };

  const h0 = sampleTerrainHeight(x, z, level);
  const eps = 90;
  const dhdx = (sampleTerrainHeight(x + eps, z, level) - sampleTerrainHeight(x - eps, z, level)) / (2 * eps);
  const dhdz = (sampleTerrainHeight(x, z + eps, level) - sampleTerrainHeight(x, z - eps, level)) / (2 * eps);

  // Outward terrain surface normal (-dhdx, 1, -dhdz) normalized
  const nLen = Math.hypot(dhdx, 1, dhdz) || 1;
  const nx = -dhdx / nLen;
  const ny = 1 / nLen;
  const nz = -dhdz / nLen;

  // Northern-hemisphere solar heating vector (+Z = South, -X = West, +Y = Up)
  // Midday heats S/SW slopes; Golden Hour hits W/SW faces (like Mount 7 & Forclaz)
  const isGolden = level.timeOfDay === 'golden';
  const sunX = isGolden ? -0.78 : -0.28;
  const sunY = isGolden ? 0.34 : 0.72;
  const sunZ = isGolden ? 0.52 : 0.63;
  const sunDot = Math.max(0, nx * sunX + ny * sunY + nz * sunZ);

  // Convex ridge crests / spurs release thermals far more reliably than shaded gullies
  const r = 220;
  const avgNeighbors =
    (sampleTerrainHeight(x + r, z, level) +
      sampleTerrainHeight(x - r, z, level) +
      sampleTerrainHeight(x, z + r, level) +
      sampleTerrainHeight(x, z - r, level)) *
    0.25;
  const convexity = h0 - avgNeighbors;
  const slopeMag = Math.hypot(dhdx, dhdz);

  const score =
    sunDot * 1.45 +
    Math.min(0.6, slopeMag * 1.1) +
    Math.max(-0.3, Math.min(0.7, convexity / 65));
  const strengthMult = Math.max(0.88, Math.min(1.24, 0.85 + score * 0.16));
  return { score, strengthMult };
}

/**
 * Sample candidate points in a sector around (centerX, centerZ), biased along (fwdX, fwdZ),
 * and return the best sun-facing / ridge-crest thermal trigger clear of water, sink, and existing thermals.
 */
export function pickBestRealThermalSpot(
  level,
  centerX,
  centerZ,
  {
    minR = 650,
    maxR = 4000,
    fwdX = 0,
    fwdZ = 0,
    fwdBias = 900,
    samples = 10,
    radius = 210,
    minSpacing = 480,
  } = {}
) {
  const b = level.bounds;
  const pad = 450;
  const minX = b ? b.minX + pad : centerX - maxR;
  const maxX = b ? b.maxX - pad : centerX + maxR;
  const minZ = b ? b.minZ + pad : centerZ - maxR;
  const maxZ = b ? b.maxZ - pad : centerZ + maxR;

  let best = null;
  for (let i = 0; i < samples; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = minR + Math.sqrt(Math.random()) * Math.max(100, maxR - minR);
    const cx = Math.max(minX, Math.min(maxX, centerX + fwdX * fwdBias + Math.cos(ang) * dist));
    const cz = Math.max(minZ, Math.min(maxZ, centerZ + fwdZ * fwdBias + Math.sin(ang) * dist));

    if (!clearOfSinkZone(cx, cz, radius, level)) continue;
    if (level.thermals.some((th) => Math.hypot(th.x - cx, th.z - cz) < minSpacing)) continue;

    const evalSpot = scoreRealThermalSpot(cx, cz, level);
    if (evalSpot.score <= 0) continue;
    if (!best || evalSpot.score > best.score) {
      best = { x: cx, z: cz, score: evalSpot.score, strengthMult: evalSpot.strengthMult };
    }
  }
  return best;
}

function createSeededRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RANDOM_BIOMES = [
  {
    theme: 'desert',
    scenery: 'canyon',
    prefixes: ['CRIMSON', 'SOLAR', 'OCHRE', 'MESA', 'CANYON'],
    suffixes: ['GORGE', 'RUN', 'SPIRAL', 'BADLANDS', 'DRIFT'],
    cliffRange: [95, 115],
    allowLake: false,
    noDustDevils: false,
    skyTop: 0x164280,
    skyHorizon: 0x96cedf,
    fogColor: 0xc5b8a4,
    groundColor: 0xb8683a,
    duneColor: 0xd48c4f,
    rockColor: 0x783a22,
    peakColor: 0xc28052,
    cliffTopColor: 0xd6a670,
    sunColor: 0xfff5d6,
  },
  {
    theme: 'desert',
    scenery: 'mesas',
    prefixes: ['AMBER', 'SUNSET', 'COPPER', 'SCORCHED', 'DUST'],
    suffixes: ['FLATS', 'BASIN', 'CORRIDOR', 'MESAS', 'DASH'],
    cliffRange: [100, 125],
    allowLake: false,
    noDustDevils: false,
    skyTop: 0x261f5e,
    skyHorizon: 0xd98a6c,
    fogColor: 0xc99278,
    groundColor: 0xb35534,
    duneColor: 0xcc6e3d,
    rockColor: 0x6e3123,
    peakColor: 0xa85838,
    cliffTopColor: 0xcc8e5e,
    sunColor: 0xffce8f,
  },
  {
    theme: 'valley',
    scenery: 'hills',
    prefixes: ['EMERALD', 'CEDAR', 'RIVER', 'MEADOW', 'VERDANT'],
    suffixes: ['VALLEY', 'CROSSING', 'GLIDE', 'BASIN', 'REACH'],
    cliffRange: [100, 130],
    allowLake: true,
    noDustDevils: true,
    skyTop: 0x164c8c,
    skyHorizon: 0x9be0ea,
    fogColor: 0xb8d6d8,
    groundColor: 0x4b874a,
    duneColor: 0x63a056,
    rockColor: 0x586955,
    peakColor: 0x7e9178,
    cliffTopColor: 0x6aa05a,
    sunColor: 0xfff9e2,
  },
  {
    theme: 'alpine',
    scenery: 'hills',
    prefixes: ['GLACIER', 'ALPINE', 'SUMMIT', 'CREST', 'FROST'],
    suffixes: ['RIDGE', 'PEAKS', 'PASS', 'TOUR', 'CHALLENGE'],
    cliffRange: [135, 160],
    allowLake: true,
    noDustDevils: true,
    skyTop: 0x14357c,
    skyHorizon: 0xa9cff4,
    fogColor: 0xc2d5e8,
    groundColor: 0x4a7b52,
    duneColor: 0x5d8f62,
    rockColor: 0x68727d,
    peakColor: 0xedf3f8,
    cliffTopColor: 0x788a75,
    sunColor: 0xffffff,
  },
  {
    theme: 'alpine',
    scenery: 'hills',
    prefixes: ['SIERRA', 'GRANITE', 'TIMBER', 'CASCADE', 'EAGLE'],
    suffixes: ['SPINE', 'TRAVERSE', 'RUN', 'VALLEY', 'XC'],
    cliffRange: [120, 148],
    allowLake: true,
    noDustDevils: true,
    skyTop: 0x183f7d,
    skyHorizon: 0xb4d6eb,
    fogColor: 0xc7d6df,
    groundColor: 0x607a49,
    duneColor: 0x7c8e58,
    rockColor: 0x7a7b7e,
    peakColor: 0xd8dfe6,
    cliffTopColor: 0x8d9571,
    sunColor: 0xfff9e8,
  },
];

/**
 * Generate a fresh, distinct procedural course definition from a numeric seed.
 */
export function generateRandomCourseDef(seed = Math.floor(Math.random() * 1e9)) {
  const rng = createSeededRng(seed);
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const biome = pick(RANDOM_BIOMES);
  const name = `${pick(biome.prefixes)} ${pick(biome.suffixes)}`;

  const isOneWay = rng() < 0.55;
  const cliffY = Math.round(biome.cliffRange[0] + rng() * (biome.cliffRange[1] - biome.cliffRange[0]));
  const length = isOneWay
    ? Math.round((5600 + rng() * 4400) / 100) * 100
    : Math.round((2700 + rng() * 2300) / 100) * 100;
  const goalDist = isOneWay ? length - 450 : length - 120;

  // Optional lake + lakeside town on non-desert biomes when course is long enough
  const lakes = [];
  const towns = [];
  if (biome.allowLake && length >= 4000 && rng() < 0.58) {
    const lakeW = Math.round((620 + rng() * 340) / 20) * 20;
    const lakeStart = Math.round((length * (0.42 + rng() * 0.22)) / 20) * 20;
    lakes.push({ d0: lakeStart, d1: lakeStart + lakeW });
    towns.push({ d0: Math.max(400, lakeStart - 220), d1: Math.max(580, lakeStart - 40) });
  } else if (biome.allowLake && rng() < 0.55) {
    const t0 = Math.round((length * (0.35 + rng() * 0.35)) / 20) * 20;
    towns.push({ d0: t0, d1: t0 + 180 });
  }

  // Distribute 3-6 mountain ridges cleanly, avoiding lakes
  const mCount = 3 + Math.floor(rng() * (length > 6500 ? 4 : 3));
  const mountainSpots = [];
  const spanM = goalDist - 900;
  for (let i = 0; i < mCount; i++) {
    const d0 = Math.round(620 + (i / mCount) * spanM);
    const d1 = Math.round(d0 + Math.min(480, (spanM / mCount) * 0.55));
    const hitsLake = lakes.some((l) => d1 > l.d0 - 240 && d0 < l.d1 + 240);
    if (hitsLake) continue;
    const hScale = Number((0.82 + rng() * 0.52).toFixed(2));
    const wScale = Number((0.88 + rng() * 0.38).toFixed(2));
    mountainSpots.push([d0, d1, hScale, wScale]);
  }

  const tier = Math.min(5, Math.max(2, Math.round(length / 1800)));
  const stormCount = Math.round(2 + rng() * (tier + 3));
  const cloudCount = Math.round(24 + (length / 10000) * 28);
  const startThermals = Math.round(3 + (length / 10000) * 7);
  const extraThermals = Math.round(4 + (length / 10000) * 10);
  const thermalRate = Number((1.4 + (length / 10000) * 1.6 + rng() * 0.4).toFixed(2));

  return {
    name,
    tagline: isOneWay ? 'GENERATED XC · STRAIGHT OUT TO GOAL' : 'GENERATED XC · OUT AND RETURN',
    theme: biome.theme,
    scenery: biome.scenery,
    singleCourse: true,
    oneWay: isOneWay,
    cliffY,
    goalDist,
    length,
    lakes,
    towns,
    maxHeadwind: Math.round(5 + rng() * 3),
    maxTailwind: Math.round(5 + rng() * 3),
    mountainSpots,
    tier,
    cloudCount,
    startThermals,
    extraThermals,
    thermalRate,
    stormCount,
    noDustDevils: biome.noDustDevils,
    skyTop: biome.skyTop,
    skyHorizon: biome.skyHorizon,
    fogColor: biome.fogColor,
    groundColor: biome.groundColor,
    duneColor: biome.duneColor,
    rockColor: biome.rockColor,
    peakColor: biome.peakColor,
    cliffTopColor: biome.cliffTopColor,
    sunColor: biome.sunColor,
    randomSeed: seed,
  };
}

export function buildLevel(
  levelIndex,
  diff = DIFFICULTIES[1],
  course = COURSES[0],
  realSiteData = null,
  routeMode = null,
  windLevel = WIND_LEVELS[1],
  timeOfDay = TIME_OF_DAY[0],
  randomSeed = null
) {
  const windMult = windLevel?.mult ?? 1.35;
  const windGustAmp = windLevel?.gustAmp ?? 3.0;
  const tod = timeOfDay || TIME_OF_DAY[0];
  const isGolden = tod.id === 'golden';
  const generatedDef = course?.isRandom
    ? generateRandomCourseDef(typeof randomSeed === 'number' ? randomSeed : Math.floor(Math.random() * 1e9))
    : null;
  const single = generatedDef || course?.def;
  const baseDef = single || LEVELS[levelIndex % LEVELS.length];
  const extra = single ? 0 : Math.max(0, levelIndex - 2);
  let resolvedRoute = routeMode || (baseDef.oneWay ? 'one_way' : 'out_back');
  if (resolvedRoute === 'triangle' && !course?.realSiteId) resolvedRoute = 'out_back';
  const isOneWay = resolvedRoute === 'one_way';
  const isFreeFlight = resolvedRoute === 'free';
  const isTriangle = resolvedRoute === 'triangle' && Boolean(course?.realSiteId);
  const baseLen = single ? (single.length ?? 2600) : Math.min(4800, baseDef.length + extra * 300);
  const goalDist = baseDef.goalDist ?? baseLen - 120;
  const def = {
    ...baseDef,
    id: levelIndex + 1,
    tier: single ? single.tier : levelIndex,
    cliffY: baseDef.cliffY ?? CLIFF_Y,
    oneWay: isOneWay,
    freeFlight: isFreeFlight,
    triangle: isTriangle,
    routeMode: resolvedRoute,
    goalDist,
    length: isOneWay && !baseDef.oneWay ? goalDist + 480 : baseLen,
    stormCount: baseDef.stormCount + Math.min(6, extra),
    mountainCount: Math.min(4, (baseDef.mountainCount || 2) + Math.floor(extra / 2)),
    chargeDuration: baseDef.chargeDuration ?? 5.0,
    windGustAmp,
    windLevelId: windLevel?.id || 'moderate',
    timeOfDay: tod.id,
    thermalMult: tod.thermalMult,
    sinkMult: tod.sinkMult,
    // Golden hour warm alpenglow sky & fog overrides (bright late-afternoon sunlight)
    ...(isGolden
      ? {
          skyTop: 0x3e4c8a,
          skyHorizon: 0xffbe88,
          fogColor: 0xe8b896,
          sunColor: 0xffca80,
        }
      : {}),
  };

  // Real-world topography site (e.g. Mount 7, Mont-Saint-Pierre, Lake Annecy)
  if (course?.realSiteId && realSiteData) {
    const meta = realSiteData.meta;
    const halfSpan = realSiteData.worldSpan * 0.48;
    const cloudY = meta.cloudY || 2250;
    const maxFlightY = meta.maxFlightY || 2180;
    // Use site's prevailing wind scaled by chosen Wind Strength
    const rawWx = meta.prevailingWind
      ? meta.prevailingWind.wx + (Math.random() - 0.5) * 2.0
      : 4.5 + Math.random() * 3.0;
    const rawWz = meta.prevailingWind
      ? meta.prevailingWind.wz + (Math.random() - 0.5) * 2.0
      : (Math.random() - 0.5) * 4.0;
    const windX = rawWx * windMult;
    const windZ = rawWz * windMult;
    const windSeed = Math.random() * Math.PI * 2;

    const clouds = [];
    const totalClouds = def.cloudCount || 36;
    // No storm clouds or lightning on real-world and 3D city sites
    const stormTarget = 0;
    const tempReal = { realSite: realSiteData };
    for (let i = 0; i < totalClouds; i++) {
      const cx = Math.round((Math.random() - 0.5) * realSiteData.worldSpan * 0.72);
      const cz = Math.round((Math.random() - 0.5) * realSiteData.worldSpan * 0.72);
      const overWater = isPointOverWater(tempReal, cx, cz, 50);
      const isStorm = i > 2 && i < 3 + stormTarget && !overWater;
      clouds.push({
        id: i,
        x: cx,
        y: cloudY + (isStorm ? 25 : (Math.random() - 0.5) * 45),
        z: cz,
        radius: 260 + Math.floor(Math.random() * 110),
        speedX: (Math.random() - 0.5) * 2.5,
        speedZ: (Math.random() - 0.5) * 2.5,
        isStorm,
        inStreet: i >= 10 && i <= 12 && !overWater,
        darkness: isStorm ? 0.25 + Math.random() * 0.3 : 0,
        maturity: overWater ? 0.22 : 0.55 + Math.random() * 0.45,
        cycleSpeed: isStorm ? 0.06 : 0.035,
        phase: Math.random() * Math.PI * 2,
        preStrike: false,
        dangerRadius: 290,
      });
    }

    return {
      ...def,
      realSite: realSiteData,
      attribution: meta.attribution || '',
      cloudY,
      maxFlightY,
      cliffY: meta.launch.y,
      launchX: meta.launch.x,
      launchY: meta.launch.y,
      launchZ: meta.launch.z,
      launchYaw: meta.launch.yaw,
      pylonX: meta.turnPylon.x,
      pylonZ: meta.turnPylon.z,
      pylon2X: meta.turnPylon2?.x ?? meta.turnPylon.x,
      pylon2Z: meta.turnPylon2?.z ?? meta.turnPylon.z,
      finishX: meta.finishPylon.x,
      finishZ: meta.finishPylon.z,
      pylonRadius: 240,
      bounds: { minX: -halfSpan, maxX: halfSpan, minZ: -halfSpan, maxZ: halfSpan },
      lakes: [],
      towns: [],
      mountains: [],
      windX,
      windZ,
      windSeed,
      clouds,
      thermals: [],
      sinkZones: [],
      dustDevils: [],
    };
  }

  const pylonZ = def.oneWay ? -def.goalDist : -(def.length - 100);
  const finishZ = -70;

  // Wind with per-course headwind/tailwind caps & chosen wind strength
  const windDir = Math.random() < 0.5 ? -1 : 1; // +1 = headwind outbound, -1 = tailwind outbound
  const windLimit = windDir > 0 ? def.maxHeadwind : def.maxTailwind;
  const windSpan = windLimit ? Math.min(4, Math.max(2, windLimit - 1)) : 7;
  const windSpeed = (2.5 + Math.random() * windSpan) * windMult;
  const windZ = windDir * windSpeed;
  const windX = (Math.random() - 0.5) * 5.0 * windMult;
  const windSeed = Math.random() * Math.PI * 2;

  // Lakes with dependable pre-lake thermal position (and far shore if out-and-back)
  const lakes = (def.lakes || []).map((l) => ({
    ...l,
    thermalZ: -(l.d0 - 150 - Math.random() * 340),
    ...(def.oneWay ? {} : { farThermalZ: -(l.d1 + 140 + Math.random() * 340) }),
  }));

  // 3D Cross-Valley Mountain Ridges with carved high passes (must climb or find the saddle!)
  const mountains = [];
  const mCount = def.mountainSpots ? def.mountainSpots.length : def.mountainCount;
  const mSpan = Math.abs(pylonZ) - 460;
  const tierFactor = Math.min(1.22, 0.88 + (def.tier || 0) * 0.065);
  for (let i = 0; i < mCount; i++) {
    const spot = def.mountainSpots?.[i];
    const mz = spot
      ? -Math.round(spot[0] + Math.random() * (spot[1] - spot[0]))
      : Math.round(-290 - (i / mCount) * mSpan - Math.random() * (mSpan / mCount) * 0.55);
    const side = i % 2 === 0 ? 1 : -1;
    const passX = Math.round(side * (70 + Math.random() * 145));
    const hScale = spot?.[2] ?? 1;
    const wScale = spot?.[3] ?? 1;
    const peakY = Math.min(
      272,
      Math.round((158 + Math.floor(Math.random() * 44)) * hScale * tierFactor)
    );
    const passRatio = 0.6 + Math.random() * 0.08;
    const passY = Math.max(92, Math.min(198, Math.round(peakY * passRatio)));
    mountains.push({
      isRidge: true,
      x: passX,
      passX,
      passWidth: Math.round((105 + Math.floor(Math.random() * 30)) * wScale),
      passY,
      z: mz,
      rx: WORLD_HALF_W,
      rz: Math.round((145 + Math.floor(Math.random() * 48)) * wScale),
      peakY,
      flatTop: def.scenery === 'mesas' && Math.random() < 0.55,
      high: peakY > 210,
      seed: Math.random() * Math.PI * 2,
    });
  }

  // Clouds across the valley at CLOUD_Y, skipping storms over lakes
  const clouds = [];
  const totalClouds = def.cloudCount ?? 18 + levelIndex * 3;
  const spacingZ = (Math.abs(pylonZ) - 140) / totalClouds;

  const streetStartIdx = 2 + Math.floor(Math.random() * Math.max(2, totalClouds - 6));
  const streetSet = new Set([streetStartIdx, streetStartIdx + 1, streetStartIdx + 2]);
  const streetX = (Math.random() - 0.5) * 180;
  const streetAnchorZ = -130 - streetStartIdx * spacingZ;

  const candidateIndices = [];
  for (let i = 1; i < totalClouds; i++) {
    if (!streetSet.has(i)) candidateIndices.push(i);
  }
  for (let i = candidateIndices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidateIndices[i], candidateIndices[j]] = [candidateIndices[j], candidateIndices[i]];
  }
  const stormTarget = Math.max(2, Math.min(candidateIndices.length, def.stormCount + diff.stormDelta));
  const stormSet = new Set(candidateIndices.slice(0, stormTarget));

  const tempLevel = { lakes };
  for (let i = 0; i < totalClouds; i++) {
    const inStreet = streetSet.has(i);
    const cz = Math.round(
      Math.max(
        pylonZ + 50,
        Math.min(
          -110,
          inStreet
            ? streetAnchorZ - (i - streetStartIdx) * 115
            : -130 - i * spacingZ + (Math.random() - 0.5) * spacingZ * 0.6
        )
      )
    );
    const cx = Math.round(
      inStreet ? streetX + (Math.random() - 0.5) * 28 : (Math.random() - 0.5) * 440
    );
    const overLake = isOverWater(tempLevel, cz, 50);
    const isStorm = stormSet.has(i) && !overLake;
    clouds.push({
      id: i,
      x: cx,
      y: CLOUD_Y + (isStorm ? 4 : (Math.random() - 0.5) * 6),
      z: cz,
      radius: (inStreet ? 52 : 44) + Math.floor(Math.random() * 18),
      speedX: (Math.random() - 0.5) * 2.5,
      speedZ: (Math.random() - 0.5) * 2.5,
      isStorm,
      inStreet: inStreet && !overLake,
      darkness: isStorm ? 0.25 + Math.random() * 0.3 : 0,
      maturity: overLake ? 0.25 : inStreet ? 0.92 : 0.45 + Math.random() * 0.55,
      cycleSpeed: isStorm ? 0.06 + Math.random() * 0.05 : 0.03 + Math.random() * 0.025,
      phase: Math.random() * Math.PI * 2,
      preStrike: false,
      dangerRadius: 58,
    });
  }

  return {
    ...def,
    lakes,
    towns: def.towns || [],
    windX,
    windZ,
    windSeed,
    mountains,
    clouds,
    thermals: [],
    sinkZones: [],
    dustDevils: [],
    finishX: 0,
    finishZ,
    pylonX: 0,
    pylonZ,
    pylonRadius: 56,
  };
}

export function seedHazardsAndThermals(level, levelIndex, diff) {
  if (level.realSite) {
    const span = level.realSite.worldSpan * 0.68;
    const topY = level.maxFlightY ?? MAX_FLIGHT_Y;
    level.sinkZones = [];
    const sinkCount = Math.max(2, 4 + diff.sinkZoneDelta);
    for (let i = 0; i < sinkCount; i++) {
      const sx = Math.round((Math.random() - 0.5) * span);
      const sz = Math.round((Math.random() - 0.5) * span);
      if (isPointOverWater(level, sx, sz, 45)) continue;
      level.sinkZones.push({
        id: i,
        x: sx,
        z: sz,
        radius: 42 + Math.floor(Math.random() * 12),
        bottomY: sampleTerrainHeight(sx, sz, level),
        topY: topY - 12,
        strength: 7.5 * diff.sinkMultiplier,
        phase: Math.random() * Math.PI * 2,
      });
    }
    level.dustDevils = [];
    level.thermals = [];

    // Iconic "House Thermal" right out in front of launch (skip if launch faces directly over water)
    const tMult = level.thermalMult ?? 1.0;
    const sMult = level.sinkMult ?? 1.0;
    for (const sz of level.sinkZones) sz.strength *= sMult;
    const lx = level.launchX - Math.sin(level.launchYaw) * 520;
    const lz = level.launchZ - Math.cos(level.launchYaw) * 520;
    if (!isPointOverWater(level, lx, lz, 40)) {
      const house = createThermalAt(lx, lz, level, 13.5 * tMult, 220, true);
      house.life = 999;
      level.thermals.push(house);
    }

    const targetCount = Math.max(10, 14 + diff.initialThermalsDelta);
    // 1) Seed half of initial thermals on best sunny ridge triggers near launch & along active corridor
    const localTarget = Math.min(targetCount, Math.max(6, Math.round(targetCount * 0.55)));
    const fx = -Math.sin(level.launchYaw || 0);
    const fz = -Math.cos(level.launchYaw || 0);
    for (let i = 0; i < localTarget && level.thermals.length < localTarget; i++) {
      // Alternate between launch/ridge sector and mid-corridor toward TP1/LZ
      const anchorX = i % 2 === 0 ? level.launchX : (level.launchX + level.pylonX) * 0.5;
      const anchorZ = i % 2 === 0 ? level.launchZ : (level.launchZ + level.pylonZ) * 0.5;
      const spot = pickBestRealThermalSpot(level, anchorX, anchorZ, {
        minR: 550,
        maxR: 4400,
        fwdX: fx,
        fwdZ: fz,
        fwdBias: i % 2 === 0 ? 900 : 0,
        samples: 12,
        radius: 210,
        minSpacing: 620,
      });
      if (spot) {
        level.thermals.push(createThermalAt(spot.x, spot.z, level, 12.2 * spot.strengthMult * tMult, 210, true));
      }
    }

    // 2) Fill remaining initial thermals under best sun-exposed valley clouds
    const scoredClouds = level.clouds
      .filter((c) => !isPointOverWater(level, c.x, c.z, 50))
      .map((c) => ({ c, evalSpot: scoreRealThermalSpot(c.x, c.z, level) }))
      .filter((item) => item.evalSpot.score > 0)
      .sort((a, b) => b.evalSpot.score - a.evalSpot.score);

    for (const { c, evalSpot } of scoredClouds) {
      if (level.thermals.length >= targetCount) break;
      if (!clearOfSinkZone(c.x, c.z, 210, level)) continue;
      if (level.thermals.some((th) => Math.hypot(th.x - c.x, th.z - c.z) < 550)) continue;
      const baseStr = c.isStorm ? 16.0 : 12.0 * evalSpot.strengthMult;
      level.thermals.push(createThermalAt(c.x, c.z, level, baseStr * tMult, 210, true));
    }
    return;
  }

  const usableMinZ = level.pylonZ + 90;
  const usableMaxZ = -130;
  const usableSpan = usableMaxZ - usableMinZ;
  const tier = level.tier ?? levelIndex;
  const tMult = level.thermalMult ?? 1.0;
  const sMult = level.sinkMult ?? 1.0;

  // Sink zones (never over water)
  level.sinkZones = [];
  const sinkCount = Math.max(2, 3 + tier + diff.sinkZoneDelta);
  for (let i = 0; i < sinkCount; i++) {
    const segStart = usableMaxZ - (i / sinkCount) * usableSpan;
    const sz = Math.round(segStart - Math.random() * (usableSpan / sinkCount) * 0.8);
    if (isOverWater(level, sz, 45)) continue;
    const sx = Math.round((Math.random() - 0.5) * 340);
    level.sinkZones.push({
      id: i,
      x: sx,
      z: sz,
      radius: 38 + Math.floor(Math.random() * 10),
      bottomY: sampleTerrainHeight(sx, sz, level),
      topY: MAX_FLIGHT_Y - 10,
      strength: 8.2 * diff.sinkMultiplier * sMult,
      phase: Math.random() * Math.PI * 2,
    });
  }

  // Dust devils (desert courses only, strictly on flat desert floor — never on mountain ridges or over water)
  level.dustDevils = [];
  if (!level.noDustDevils) {
    const devilCount = 3 + tier;
    for (let i = 0; i < devilCount; i++) {
      const segStart = usableMaxZ - (i / devilCount) * usableSpan;
      let dz = Math.round(segStart - Math.random() * (usableSpan / devilCount) * 0.85);
      const dx = Math.round((Math.random() - 0.5) * 320);
      // Push off any cross-valley mountain ridge onto the nearest flat valley floor
      const hitRidge = (level.mountains || []).find((m) => Math.abs(dz - m.z) <= m.rz + 35);
      if (hitRidge) {
        dz = Math.round(dz >= hitRidge.z ? hitRidge.z + hitRidge.rz + 45 : hitRidge.z - hitRidge.rz - 45);
      }
      if (dz > usableMaxZ || dz < usableMinZ) continue;
      if (isOverWater(level, dz, 40)) continue;
      if (sampleTerrainHeight(dx, dz, level) > 10) continue;
      level.dustDevils.push({
        id: i,
        x: dx,
        z: dz,
        height: 46,
        radius: 16,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  // Seed thermals (~75% under clouds, ~25% blue thermals; none over water)
  level.thermals = [];

  // Dependable pre-lake thermal(s) so crossings are always fair
  for (const lake of level.lakes || []) {
    if (lake.thermalZ != null) {
      const lx = Math.round((Math.random() - 0.5) * 160);
      const th = createThermalAt(lx, lake.thermalZ, level, 13.0 * tMult, 86, true);
      th.life = 999; // Dependable shore thermal
      level.thermals.push(th);
    }
    if (lake.farThermalZ != null) {
      const lx = Math.round((Math.random() - 0.5) * 160);
      const th = createThermalAt(lx, lake.farThermalZ, level, 13.0 * tMult, 86, true);
      th.life = 999;
      level.thermals.push(th);
    }
  }

  // Dependable pre-ridge trigger thermals so pilots arriving low can climb over each barrier
  for (const m of level.mountains || []) {
    if (!m.isRidge) continue;
    const preZ = m.z + m.rz + 72;
    if (preZ < -100 && !isOverWater(level, preZ, 50)) {
      const rx = Math.max(-240, Math.min(240, m.passX + Math.round((Math.random() - 0.5) * 140)));
      const th = createThermalAt(rx, preZ, level, 13.5 * tMult, 88, true);
      th.life = 999;
      level.thermals.push(th);
    }
  }

  const targetCount = Math.max(
    2,
    5 + tier + (level.startThermals || 0) + diff.initialThermalsDelta
  );
  const eligibleClouds = level.clouds
    .filter(
      (c) =>
        c.z <= usableMaxZ &&
        c.z >= usableMinZ &&
        !isOverWater(level, c.z, 45) &&
        (c.isStorm || c.inStreet || c.maturity >= 0.55)
    )
    .sort((a, b) => (b.inStreet ? 1 : 0) - (a.inStreet ? 1 : 0) || Math.random() - 0.5);

  const cloudThermalTarget = Math.min(eligibleClouds.length, Math.max(3, Math.round(targetCount * 0.78)));
  for (let i = 0; i < cloudThermalTarget && level.thermals.length < targetCount; i++) {
    const c = eligibleClouds[i];
    const radius = c.isStorm ? 92 : c.inStreet ? 84 : 78;
    if (!clearOfSinkZone(c.x, c.z, radius, level)) continue;
    const str = (c.isStorm ? 16.5 : c.inStreet ? 13.0 : 11.5) * tMult;
    level.thermals.push(createThermalAt(c.x, c.z, level, str, radius, true));
  }

  let attempts = 0;
  while (level.thermals.length < targetCount && attempts < 90) {
    attempts++;
    const rz = usableMinZ + Math.random() * usableSpan;
    const rx = (Math.random() - 0.5) * 380;
    if (!clearOfSinkZone(rx, rz, 76, level)) continue;
    level.thermals.push(createThermalAt(rx, rz, level, 11.0 * tMult, 76, true));
  }
}
