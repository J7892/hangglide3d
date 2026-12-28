// 3D World, Courses, Terrain Heightfield, Weather & Wing Specs

export const CLIFF_Z = 0;
export const CLIFF_Y = 115; // Launch cliff height above desert floor (y = 0)
export const CLIFF_HALF_W = 140; // Flat cliff plateau width (x in [-140, 140])
export const CLIFF_BACK_Z = 160; // Plateau extends behind launch (z > 0)
export const CLOUD_Y = 215; // Cloudbase ceiling altitude
export const MAX_FLIGHT_Y = CLOUD_Y - 12; // Cannot fly above cloudbase
export const VALLEY_HALF_W = 460; // Playable valley corridor width
export const WORLD_HALF_W = 680; // Full terrain mesh half-width (canyon walls outside valley)

export const DIFFICULTIES = [
  {
    id: 'easy',
    label: 'EASY',
    sinkMultiplier: 0.78,
    sinkZoneDelta: -1,
    stormDelta: -2,
    initialThermalsDelta: 2,
    maxThermals: 13,
    thermalIntervalMin: 2.5,
  },
  {
    id: 'medium',
    label: 'MEDIUM',
    sinkMultiplier: 1.0,
    sinkZoneDelta: 0,
    stormDelta: 0,
    initialThermalsDelta: 0,
    maxThermals: 10,
    thermalIntervalMin: 3.5,
  },
  {
    id: 'hard',
    label: 'HARD',
    sinkMultiplier: 1.25,
    sinkZoneDelta: 2,
    stormDelta: 3,
    initialThermalsDelta: -2,
    maxThermals: 7,
    thermalIntervalMin: 5.0,
  },
];

// Flight characteristics per wing. Speeds are in MPH (also sim units/sec).
// Still-air sink rate at trim = trimSpeed / glideRatio.
export const WINGS = {
  hang: {
    name: 'HANG GLIDER',
    trimSpeed: 25, // Hands-off airspeed (AS)
    glideRatio: 12, // Best glide 12:1
    maxDiveBoost: 24, // Top speed 49 MPH
    topSpeedSink: 8.9,
    stallSpeed: 18,
    stallTime: 2.5,
    buffetBoost: -5,
    thermalClimb: 1.0,
    stallRecovery: 1.0,
    stallDrop: 13.7,
    maxBank: (48 * Math.PI) / 180,
    rollRate: 2.5,
    turnAuthority: 38, // Comfortable 360° circling inside thermals
  },
  para: {
    name: 'PARAGLIDER',
    trimSpeed: 19,
    glideRatio: 10, // Best glide 10:1
    maxDiveBoost: 14, // Top speed 33 MPH
    topSpeedSink: 7.6,
    stallSpeed: 15,
    stallTime: 2.5,
    buffetBoost: -2.9,
    thermalClimb: 1.12, // 12% better thermal climb
    stallRecovery: 1.5,
    stallDrop: 18.0,
    maxBank: (36 * Math.PI) / 180,
    rollRate: 2.0,
    turnAuthority: 36, // Tighter turn radius due to lower airspeed
  },
};

export function getPolarSink(wing, airspeed) {
  const dv = airspeed - wing.trimSpeed;
  const topSpeed = wing.trimSpeed + wing.maxDiveBoost;
  const curve = (wing.topSpeedSink - topSpeed / wing.glideRatio) / wing.maxDiveBoost ** 2;
  return airspeed / wing.glideRatio + curve * dv * dv;
}

export const LEVELS = [
  {
    id: 1,
    name: 'RED DESERT',
    scenery: 'dunes',
    length: 1550,
    skyTop: 0x1b3a8a,
    skyHorizon: 0x9ec8e8,
    fogColor: 0xc9b49a,
    groundColor: 0xc2613a,
    duneColor: 0xd47a4c,
    rockColor: 0x8b4228,
    peakColor: 0xb86f4d,
    sunColor: 0xfff3d1,
    baseSink: 2.08,
    stormCount: 4,
    mountainCount: 2,
    chargeDuration: 2.0,
  },
  {
    id: 2,
    name: 'SCORCHED FLATS',
    scenery: 'mesas',
    length: 1900,
    skyTop: 0x261d5c,
    skyHorizon: 0xd9876c,
    fogColor: 0xc98c72,
    groundColor: 0xb35232,
    duneColor: 0xc96b38,
    rockColor: 0x6e3123,
    peakColor: 0xa65336,
    sunColor: 0xffc88a,
    baseSink: 2.08,
    stormCount: 6,
    mountainCount: 3,
    chargeDuration: 1.9,
  },
  {
    id: 3,
    name: 'SOLAR CANYON',
    scenery: 'canyon',
    length: 2250,
    skyTop: 0x104a7a,
    skyHorizon: 0x89d6de,
    fogColor: 0xb8c7c4,
    groundColor: 0xb86d3b,
    duneColor: 0xd49655,
    rockColor: 0x733d22,
    peakColor: 0xc28a59,
    sunColor: 0xfff8de,
    baseSink: 2.08,
    stormCount: 8,
    mountainCount: 4,
    chargeDuration: 1.8,
  },
];

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic 3D heightfield for the desert valley, launch cliff, mountains, and canyon walls.
 * Outbound course runs from z = 0 (cliff edge) toward z = -level.length (Turn Pylon).
 */
export function sampleTerrainHeight(x, z, level) {
  let h = 0;

  // Subtle desert floor undulations (kept flat enough for smooth landings)
  const duneAmp = level?.scenery === 'dunes' ? 3.2 : 2.0;
  const floorNoise =
    Math.sin(x * 0.014 + z * 0.011) * duneAmp +
    Math.cos(x * 0.028 - z * 0.019) * (duneAmp * 0.45);
  h = Math.max(0, floorNoise);

  // Launch cliff plateau: flat top at CLIFF_Y for z >= 0, steep escarpment dropping from z = 0 to z = -42
  if (z > -48) {
    const cliffSlope = smoothstep(-42, 0, z);
    const cliffHeight = CLIFF_Y * cliffSlope;
    if (cliffHeight > h) h = cliffHeight;
  }

  // Valley side canyon walls / bordering mesas outside |x| > 340
  const absX = Math.abs(x);
  if (absX > 330) {
    const wallT = smoothstep(330, WORLD_HALF_W, absX);
    const rimNoise =
      1 + 0.25 * Math.sin(z * 0.009 + (x > 0 ? 1.2 : 4.1)) + 0.15 * Math.cos(z * 0.023);
    const wallH = wallT * 145 * rimNoise;
    if (wallH > h) h = wallH;
  }

  // Far back wall beyond the Turn Pylon
  const farZ = -(level?.length || 1600) - 140;
  if (z < farZ) {
    const backT = smoothstep(farZ, farZ - 260, z);
    const backH = backT * 165 * (1 + 0.2 * Math.sin(x * 0.015));
    if (backH > h) h = backH;
  }

  // Procedural 3D desert mountains / ridges along the course
  if (level?.mountains) {
    for (const m of level.mountains) {
      const dx = (x - m.x) / m.rx;
      const dz = (z - m.z) / m.rz;
      const distSq = dx * dx + dz * dz;
      if (distSq < 1) {
        const dist = Math.sqrt(distSq);
        // Sculpted mesa/peak profile with subtle ridgeline flutes
        const flute = 1 + 0.08 * Math.sin(Math.atan2(dz, dx) * 5 + m.seed);
        let profile = (1 - dist) * flute;
        if (m.flatTop) {
          profile = Math.min(1, profile * 1.25);
        }
        const my = Math.max(0, m.peakY * Math.pow(Math.max(0, profile), 1.15));
        if (my > h) h = my;
      }
    }
  }

  return h;
}

/**
 * Wind vector (wx, wz) at position z.
 * Primary wind blows along the course (wz < 0 = tailwind outbound, wz > 0 = headwind outbound),
 * with a gentle crosswind component wx.
 */
export function getWindAt(level, z) {
  const baseZ = level.windZ || 0;
  const baseX = level.windX || 0;
  const seed = level.windSeed || 0;
  const gustZ = Math.sin(z * 0.0045 + seed) * 3.5;
  const gustX = Math.cos(z * 0.0032 + seed * 1.7) * 2.0;
  return {
    wx: Math.max(-6, Math.min(6, baseX + gustX)),
    wz: Math.max(-12, Math.min(12, baseZ + gustZ)),
  };
}

/**
 * Ridge lift (+vy) on windward mountain slopes and mild leeward sink (-vy) downwind.
 * Note: In 3D, +vy is UP (climb), -vy is DOWN (sink).
 */
export function getRidgeEffectAt(level, x, y, z) {
  if (!level.mountains || level.mountains.length === 0) return 0;
  const wind = getWindAt(level, z);
  const windSpeed = Math.hypot(wind.wx, wind.wz);
  if (windSpeed < 1.2) return 0;

  const wnx = wind.wx / windSpeed;
  const wnz = wind.wz / windSpeed;

  for (const m of level.mountains) {
    const dx = x - m.x;
    const dz = z - m.z;
    const normDist = Math.hypot(dx / m.rx, dz / m.rz);
    if (normDist > 1.05) continue;

    const terrainY = sampleTerrainHeight(x, z, level);
    const agl = y - terrainY;
    if (agl < 0 || agl > 55 || y > m.peakY + 42) continue;

    // Outward normal from mountain center to glider
    const dist = Math.hypot(dx, dz) || 1;
    const nx = dx / dist;
    const nz = dz / dist;

    // Wind blowing INTO the slope means dot(windDir, outwardNormal) < 0 (windward)
    const dot = -(wnx * nx + wnz * nz);
    const prox = Math.max(0, 1 - agl / 55);
    const slopeStrength = 0.45 + 0.55 * (1 - Math.min(1, normDist));

    if (dot > 0.1) {
      // Windward updraft (+vy)
      return (2.2 + windSpeed * 0.95) * dot * prox * slopeStrength;
    }
    if (dot < -0.1) {
      // Leeward sink (-vy)
      return (0.9 + windSpeed * 0.4) * dot * prox * slopeStrength;
    }
  }
  return 0;
}

export function createThermalAt(x, z, level, strength = 11.5, radius = 78, immediate = false) {
  const groundY = sampleTerrainHeight(x, z, level);
  return {
    id: Math.random().toString(36).slice(2, 9),
    x: Math.round(x),
    z: Math.round(z),
    radius,
    bottomY: groundY,
    topY: MAX_FLIGHT_Y,
    strength,
    phase: Math.random() * Math.PI * 2,
    whooshDelay: immediate ? 0 : 1.15,
    visible: immediate,
    reveal: immediate ? 1 : 0,
    life: 26 + Math.random() * 12,
    hasBird: Math.random() < 0.55,
    birdPhase: Math.random() * Math.PI * 2,
    birdAlt: 0.25 + Math.random() * 0.5,
  };
}

export function clearOfSinkZone(tx, tz, radius, level) {
  for (const sz of level.sinkZones) {
    const dist = Math.hypot(tx - sz.x, tz - sz.z);
    if (dist < radius * 0.75 + sz.radius + 10) {
      return false;
    }
  }
  return true;
}

export function buildLevel(levelIndex, diff = DIFFICULTIES[1]) {
  const baseDef = LEVELS[levelIndex % LEVELS.length];
  const extra = Math.max(0, levelIndex - 2);
  const def = {
    ...baseDef,
    id: levelIndex + 1,
    length: Math.min(3200, baseDef.length + extra * 250),
    stormCount: baseDef.stormCount + Math.min(5, extra),
    mountainCount: Math.min(5, baseDef.mountainCount + Math.floor(extra / 2)),
  };

  const pylonZ = -(def.length - 100); // Turn Pylon far outbound
  const finishZ = -70; // Start/Finish Pylon just ahead of the cliff

  // Random wind: mostly along-course (windZ), slight crosswind (windX)
  const windDir = Math.random() < 0.5 ? -1 : 1;
  const windSpeed = 2 + Math.floor(Math.random() * 7); // 2..8 MPH
  const windZ = windDir * windSpeed;
  const windX = (Math.random() - 0.5) * 3.5;
  const windSeed = Math.random() * Math.PI * 2;

  // 3D Mountains along the valley corridor
  const mountains = [];
  const mCount = def.mountainCount;
  const mSpan = Math.abs(pylonZ) - 420;
  for (let i = 0; i < mCount; i++) {
    const segStart = -240 - (i / mCount) * mSpan;
    const mz = Math.round(segStart - Math.random() * (mSpan / mCount) * 0.7);
    // Alternate left/right side of valley so pilot can choose ridge-soaring or open valley
    const side = i % 2 === 0 ? 1 : -1;
    const mx = Math.round(side * (65 + Math.random() * 145));
    mountains.push({
      x: mx,
      z: mz,
      rx: 95 + Math.floor(Math.random() * 45),
      rz: 105 + Math.floor(Math.random() * 55),
      peakY: 78 + Math.floor(Math.random() * 42),
      flatTop: def.scenery === 'mesas' && Math.random() < 0.55,
      seed: Math.random() * Math.PI * 2,
    });
  }

  // Clouds across the valley at CLOUD_Y, including a 3-cloud aligned "cloud street"
  const clouds = [];
  const totalClouds = 18 + levelIndex * 3;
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

  for (let i = 0; i < totalClouds; i++) {
    const inStreet = streetSet.has(i);
    const cz = inStreet
      ? streetAnchorZ - (i - streetStartIdx) * 115
      : -130 - i * spacingZ + (Math.random() - 0.5) * spacingZ * 0.6;
    const cx = inStreet
      ? streetX + (Math.random() - 0.5) * 28
      : (Math.random() - 0.5) * 440;
    const isStorm = stormSet.has(i);
    clouds.push({
      id: i,
      x: Math.round(cx),
      y: CLOUD_Y + (isStorm ? 4 : (Math.random() - 0.5) * 6),
      z: Math.round(Math.max(pylonZ + 50, Math.min(-110, cz))),
      radius: (inStreet ? 52 : 44) + Math.floor(Math.random() * 18),
      speedX: (Math.random() - 0.5) * 2.5,
      speedZ: (Math.random() - 0.5) * 2.5,
      isStorm,
      inStreet,
      darkness: isStorm ? 0.25 + Math.random() * 0.3 : 0,
      maturity: inStreet ? 0.92 : 0.45 + Math.random() * 0.55,
      cycleSpeed: isStorm ? 0.06 + Math.random() * 0.05 : 0.03 + Math.random() * 0.025,
      phase: Math.random() * Math.PI * 2,
      preStrike: false,
      dangerRadius: 58,
    });
  }

  return {
    ...def,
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
    pylonRadius: 52, // Rounding cylinder radius for Turn/Finish pylons
  };
}

export function seedHazardsAndThermals(level, levelIndex, diff) {
  const usableMinZ = level.pylonZ + 90;
  const usableMaxZ = -130;
  const usableSpan = usableMaxZ - usableMinZ;

  // Sink zones
  level.sinkZones = [];
  const sinkCount = Math.max(2, 3 + levelIndex + diff.sinkZoneDelta);
  for (let i = 0; i < sinkCount; i++) {
    const segStart = usableMaxZ - (i / sinkCount) * usableSpan;
    const sz = segStart - Math.random() * (usableSpan / sinkCount) * 0.8;
    const sx = (Math.random() - 0.5) * 340;
    level.sinkZones.push({
      id: i,
      x: Math.round(sx),
      z: Math.round(sz),
      radius: 36 + Math.floor(Math.random() * 10),
      bottomY: sampleTerrainHeight(sx, sz, level),
      topY: MAX_FLIGHT_Y - 10,
      strength: 8.2 * diff.sinkMultiplier,
      phase: Math.random() * Math.PI * 2,
    });
  }

  // Dust devils
  level.dustDevils = [];
  const devilCount = 3 + levelIndex;
  for (let i = 0; i < devilCount; i++) {
    const segStart = usableMaxZ - (i / devilCount) * usableSpan;
    const dz = segStart - Math.random() * (usableSpan / devilCount) * 0.85;
    let dx = (Math.random() - 0.5) * 340;
    // Keep dust devils off steep mountain peaks
    if (sampleTerrainHeight(dx, dz, level) > 14) {
      dx = -dx * 0.5;
    }
    level.dustDevils.push({
      id: i,
      x: Math.round(dx),
      z: Math.round(dz),
      height: 46,
      radius: 16,
      phase: Math.random() * Math.PI * 2,
    });
  }

  // Seed thermals (~75% under clouds, ~25% blue thermals)
  level.thermals = [];
  const targetCount = Math.max(4, 7 + levelIndex + diff.initialThermalsDelta);
  const eligibleClouds = level.clouds
    .filter((c) => c.z <= usableMaxZ && c.z >= usableMinZ && (c.isStorm || c.inStreet || c.maturity >= 0.55))
    .sort((a, b) => (b.inStreet ? 1 : 0) - (a.inStreet ? 1 : 0) || Math.random() - 0.5);

  const cloudThermalTarget = Math.min(eligibleClouds.length, Math.max(3, Math.round(targetCount * 0.78)));
  for (let i = 0; i < cloudThermalTarget; i++) {
    const c = eligibleClouds[i];
    const radius = c.isStorm ? 92 : c.inStreet ? 84 : 78;
    if (!clearOfSinkZone(c.x, c.z, radius, level)) continue;
    const str = c.isStorm ? 16.5 : c.inStreet ? 13.0 : 11.5;
    level.thermals.push(createThermalAt(c.x, c.z, level, str, radius, true));
  }

  // Always guarantee one welcoming thermal near launch so player can climb right away
  if (!level.thermals.some((th) => th.z > -320 && Math.abs(th.x) < 130)) {
    level.thermals.push(createThermalAt((Math.random() - 0.5) * 90, -210, level, 12.0, 84, true));
  }

  let attempts = 0;
  while (level.thermals.length < targetCount && attempts < 60) {
    attempts++;
    const rz = usableMinZ + Math.random() * usableSpan;
    const rx = (Math.random() - 0.5) * 380;
    if (!clearOfSinkZone(rx, rz, 76, level)) continue;
    level.thermals.push(createThermalAt(rx, rz, level, 11.0, 76, true));
  }
}
