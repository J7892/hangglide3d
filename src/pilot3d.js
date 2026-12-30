// 3D Virtual AI Pilot for 1P VS PILOT mode (Club / Sport / Comp)
// Flies the exact same wing and 3D physics using virtual keys (left, right, up, down)
// and fair limited-range perception (respecting Vario Mode birds/felt lift).

import {
  CLIFF_Y,
  MAX_FLIGHT_Y,
  getPolarSink,
  getWindAt,
  isPointOverWater,
  sampleTerrainHeight,
} from './world.js';

export const PILOT_SKILLS = [
  {
    id: 'club',
    label: 'CLUB',
    think: 0.45,
    climbTo: 225, // Leaves thermals at moderate altitude
    startGap: 38,
    margin: 22,
    reserve: 72,
    heightError: 10,
    stormLimit: 0.75,
    usesRidge: false,
    memory: 8,
    visionRange: 440,
  },
  {
    id: 'sport',
    label: 'SPORT',
    think: 0.28,
    climbTo: 262,
    startGap: 28,
    margin: 16,
    reserve: 85,
    heightError: 6,
    stormLimit: 0.65,
    usesRidge: true,
    memory: 14,
    visionRange: 520,
  },
  {
    id: 'comp',
    label: 'COMP',
    think: 0.14,
    climbTo: 298,
    startGap: 18,
    margin: 10,
    reserve: 92,
    heightError: 1.5,
    stormLimit: 0.7,
    usesRidge: true,
    memory: 20,
    visionRange: 600,
  },
];

function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function createPilot3D(skillIdx = 1) {
  return {
    skill: PILOT_SKILLS[skillIdx] || PILOT_SKILLS[1],
    keys: { left: false, right: false, up: false, down: false },
    clock: 0,
    thinkTimer: 0,
    error: 0,
    known: new Map(), // thermalId -> { x, z, radius, seenAt }
    felt: null,
    climbing: false,
    circleDir: Math.random() < 0.5 ? 1 : -1,
    targetX: 0,
    targetZ: -1000,
    wantDive: false,
    wantFlare: false,
    circleThermal: null,
  };
}

function lookAround(racer, level, varioMode) {
  const pilot = racer.ai;
  const isReal = Boolean(level.realSite);
  const range = isReal ? pilot.skill.visionRange * 4.5 : pilot.skill.visionRange;
  const spotted = new Set();

  for (const th of level.thermals) {
    if (!th.visible || th.reveal < 0.15) continue;
    const dist = Math.hypot(th.x - racer.x, th.z - racer.z);
    if (dist > range) continue;
    if (varioMode && !th.hasBird) continue;
    spotted.add(th.id);
    pilot.known.set(th.id, { x: th.x, z: th.z, radius: th.radius, seenAt: pilot.clock });
  }

  for (const [id, mem] of pilot.known) {
    if (spotted.has(id)) continue;
    const dist = Math.hypot(mem.x - racer.x, mem.z - racer.z);
    if (dist < range * 0.65 || pilot.clock - mem.seenAt > pilot.skill.memory) {
      pilot.known.delete(id);
    }
  }

  // Unmarked lift in Vario Mode can only be felt once inside
  if (racer.activeThermal && !spotted.has(racer.activeThermal.id)) {
    pilot.felt = {
      x: racer.activeThermal.x + (Math.random() - 0.5) * (isReal ? 45 : 14),
      z: racer.activeThermal.z + (Math.random() - 0.5) * (isReal ? 45 : 14),
      radius: racer.activeThermal.radius,
      at: pilot.clock,
    };
  } else if (pilot.felt && pilot.clock - pilot.felt.at > 4) {
    pilot.felt = null;
  }

  const thermals = [...pilot.known.values()];
  if (pilot.felt) thermals.push(pilot.felt);

  const storms = level.clouds.filter(
    (c) => c.isStorm && c.darkness >= 0.6 && Math.hypot(c.x - racer.x, c.z - racer.z) < range
  );
  const sinks = varioMode
    ? []
    : level.sinkZones.filter((s) => Math.hypot(s.x - racer.x, s.z - racer.z) < range);

  return { thermals, storms, sinks, wind: getWindAt(level, racer.z, racer.y) };
}

function getGlideSlope(wing, wind, dirX, dirZ) {
  // Height lost per unit of along-course distance along unit vector (dirX, dirZ)
  const alongWind = wind.wx * dirX + wind.wz * dirZ;
  const gs = Math.max(5, wing.trimSpeed + alongWind);
  return getPolarSink(wing, wing.trimSpeed) / gs;
}

function decide(racer, level, wing, varioMode) {
  const pilot = racer.ai;
  const { skill } = pilot;
  const isReal = Boolean(level.realSite);
  const maxFlightY = level.maxFlightY ?? MAX_FLIGHT_Y;
  const stormFloor = isReal ? (level.cloudY || 820) * 0.65 : CLIFF_Y;
  const altScale = maxFlightY / MAX_FLIGHT_Y;
  const seen = lookAround(racer, level, varioMode);

  pilot.wantDive = false;
  pilot.wantFlare = false;
  pilot.circleThermal = null;

  // Finished: glide gently toward official LZ (real sites) or open valley floor to land
  if (racer.finished) {
    if (isReal && !level.oneWay) {
      pilot.targetX = level.finishX;
      pilot.targetZ = level.finishZ;
    } else if (isReal) {
      pilot.targetX = level.pylonX;
      pilot.targetZ = level.pylonZ;
    } else {
      pilot.targetX = Math.max(-180, Math.min(180, racer.x));
      pilot.targetZ = level.oneWay ? racer.z - 250 : Math.min(-180, racer.z - 120);
    }
    return;
  }

  const errAmp = isReal ? skill.heightError * Math.max(1, altScale * 0.45) : skill.heightError;
  pilot.error += ((Math.random() * 2 - 1) * errAmp - pilot.error) * 0.18;
  const estY = racer.y + pilot.error;
  const groundHere = sampleTerrainHeight(racer.x, racer.z, level);

  // Active target waypoint: supports Out & Return, Out to Goal, FAI Triangle (tp2), and Free Flight
  let goalX;
  let goalZ;
  if (level.freeFlight) {
    // Cruise toward the distant turnpoint and back in Free Flight
    const dPylon = Math.hypot(level.pylonX - racer.x, level.pylonZ - racer.z);
    if (dPylon < (isReal ? 500 : 120)) pilot.freeFlip = !pilot.freeFlip;
    goalX = pilot.freeFlip ? level.finishX : level.pylonX;
    goalZ = pilot.freeFlip ? level.finishZ : level.pylonZ;
  } else if (racer.leg === 'out') {
    goalX = level.pylonX;
    goalZ = level.pylonZ;
  } else if (racer.leg === 'tp2') {
    goalX = level.pylon2X;
    goalZ = level.pylon2Z;
  } else {
    goalX = level.finishX;
    goalZ = level.finishZ;
  }

  const outbound = racer.leg === 'out';
  const remaining = Math.hypot(goalX - racer.x, goalZ - racer.z);
  const dirX = (goalX - racer.x) / Math.max(1, remaining);
  const dirZ = (goalZ - racer.z) / Math.max(1, remaining);
  const slope = getGlideSlope(wing, seen.wind, dirX, dirZ);
  const finalLeg = !level.freeFlight && (level.oneWay || racer.leg === 'back');
  const goalGroundY = isReal ? sampleTerrainHeight(goalX, goalZ, level) : 0;
  const canGlideHome = finalLeg && estY - goalGroundY > remaining * slope * 1.18 + (isReal ? 85 : 26);

  // Altitude targets adapted to either procedural scale or real-world site scale
  const climbTarget = isReal
    ? Math.min(maxFlightY - 60, Math.max(groundHere + 240, maxFlightY * (skill.climbTo / MAX_FLIGHT_Y)))
    : skill.climbTo;
  const baseReserve = isReal
    ? Math.max(groundHere + 165, (level.launchY || 400) * (skill.reserve / 120))
    : skill.reserve;
  const startGap = isReal ? skill.startGap * Math.max(1.5, altScale * 0.5) : skill.startGap;
  const terrainMargin = isReal ? skill.margin * 3.0 : skill.margin;

  // Check if approaching a procedural lake and need extra height to cross safely
  let needLakeHeight = false;
  let wantedAlt = baseReserve;
  const dNow = -racer.z;
  for (const lake of level.lakes || []) {
    const nearD = outbound ? lake.d0 : lake.d1;
    const farD = outbound ? lake.d1 : lake.d0;
    const toNear = outbound ? nearD - dNow : dNow - nearD;
    const toFar = outbound ? farD - dNow : dNow - farD;
    if (toFar > 0 && toNear < 650) {
      const needed = toFar * slope * 1.16 + 24;
      wantedAlt = Math.max(wantedAlt, needed);
      if (toNear > -20 && estY < needed) needLakeHeight = true;
    }
  }

  // 1. Storm escape: if charging under a storm cloud, dive away immediately
  if (racer.staticCharge > 0.12 && racer.y >= stormFloor) {
    const nearestStorm = seen.storms.sort(
      (a, b) => Math.hypot(a.x - racer.x, a.z - racer.z) - Math.hypot(b.x - racer.x, b.z - racer.z)
    )[0];
    if (nearestStorm) {
      const dx = racer.x - nearestStorm.x;
      const dz = racer.z - nearestStorm.z;
      const len = Math.hypot(dx, dz) || 1;
      const escapeDist = isReal ? 700 : 260;
      pilot.targetX = racer.x + (dx / len) * escapeDist;
      pilot.targetZ = racer.z + (dz / len) * escapeDist;
      pilot.wantDive = true;
      pilot.climbing = false;
      return;
    }
  }

  // 2. Active or nearby thermal climbing
  const nearThermal = seen.thermals
    .filter((t) => Math.hypot(t.x - racer.x, t.z - racer.z) < t.radius + (isReal ? 90 : 30))
    .sort((a, b) => Math.hypot(a.x - racer.x, a.z - racer.z) - Math.hypot(b.x - racer.x, b.z - racer.z))[0];

  if (nearThermal) {
    const stormCheckR = isReal ? 260 : 75;
    const stormy = seen.storms.some((c) => Math.hypot(c.x - nearThermal.x, c.z - nearThermal.z) < stormCheckR);
    const topAlt = stormy
      ? Math.min(stormFloor - (isReal ? 60 : 12), climbTarget)
      : Math.min(maxFlightY - (isReal ? 45 : 10), climbTarget);
    const desiredTop = needLakeHeight
      ? Math.max(topAlt, Math.min(maxFlightY - 8, wantedAlt + 18))
      : topAlt;

    if (pilot.climbing) {
      pilot.climbing = estY < desiredTop && (!canGlideHome || needLakeHeight);
    } else {
      pilot.climbing =
        (estY < desiredTop - startGap || needLakeHeight) && (!canGlideHome || needLakeHeight);
    }

    if (pilot.climbing) {
      pilot.circleThermal = nearThermal;
      pilot.targetX = nearThermal.x;
      pilot.targetZ = nearThermal.z;
      if (racer.diveBoost > 4 && skill.id !== 'club') pilot.wantFlare = true;
      return;
    }
  } else {
    pilot.climbing = false;
  }

  // 3. If low or needing lake altitude, steer toward best reachable thermal
  if (estY < wantedAlt || needLakeHeight) {
    const bestTh = seen.thermals
      .filter((t) => !isPointOverWater(level, t.x, t.z, 20))
      .sort((a, b) => {
        const da = Math.hypot(a.x - racer.x, a.z - racer.z);
        const db = Math.hypot(b.x - racer.x, b.z - racer.z);
        // Prefer thermals somewhat in the direction of the active goal vector
        const progA = ((a.x - racer.x) * dirX + (a.z - racer.z) * dirZ) * 0.25;
        const progB = ((b.x - racer.x) * dirX + (b.z - racer.z) * dirZ) * 0.25;
        return da - progA - (db - progB);
      })[0];

    if (bestTh) {
      pilot.targetX = bestTh.x;
      pilot.targetZ = bestTh.z;
      return;
    }

    // Sport/Comp: use windward slope of a nearby mountain if no thermal is visible
    if (skill.usesRidge && Math.hypot(seen.wind.wx, seen.wind.wz) >= 4) {
      const m = level.mountains.find((mt) => Math.hypot(mt.x - racer.x, mt.z - racer.z) < 340);
      if (m) {
        const wLen = Math.hypot(seen.wind.wx, seen.wind.wz) || 1;
        pilot.targetX = m.x - (seen.wind.wx / wLen) * m.rx * 0.65;
        pilot.targetZ = m.z - (seen.wind.wz / wLen) * m.rz * 0.65;
        return;
      }
    }
  }

  // 4. Steer toward goal/pylon, aiming for the lowest pass on cross-valley ridges
  let tx = goalX;
  let tz = goalZ;

  // On procedural cross-valley ridges, steer toward the carved saddle pass ahead
  if (!isReal && level.mountains?.length) {
    const goingOut = dirZ < 0;
    let nextRidge = null;
    let bestDist = Infinity;
    for (const m of level.mountains) {
      if (!m.isRidge) continue;
      const ahead = goingOut ? racer.z - m.z : m.z - racer.z;
      if (ahead > -m.rz * 0.4 && ahead < 460 && ahead < bestDist) {
        bestDist = ahead;
        nextRidge = m;
      }
    }
    if (nextRidge && estY < nextRidge.peakY + 26) {
      // If below the pass, search for a pre-ridge thermal to climb before crossing
      if (estY < nextRidge.passY + 28) {
        const preTh = seen.thermals
          .filter((t) => !isPointOverWater(level, t.x, t.z, 20))
          .sort((a, b) => Math.hypot(a.x - racer.x, a.z - racer.z) - Math.hypot(b.x - racer.x, b.z - racer.z))[0];
        if (preTh) {
          pilot.targetX = preTh.x;
          pilot.targetZ = preTh.z;
          return;
        }
      }
      tx = nextRidge.passX;
      tz = nextRidge.z + (goingOut ? -nextRidge.rz * 0.5 : nextRidge.rz * 0.5);
    }
  }

  // Look ahead along current course to dodge rising mountain ridges if too low
  const probeDist = isReal ? 260 : 130;
  const probeX = racer.x + dirX * probeDist;
  const probeZ = racer.z + dirZ * probeDist;
  const groundAhead = sampleTerrainHeight(probeX, probeZ, level);
  if (isReal && racer.y - groundAhead < terrainMargin + 45) {
    const sideX = -dirZ;
    const sideZ = dirX;
    const sideProbe = 300;
    const leftH = sampleTerrainHeight(probeX + sideX * sideProbe, probeZ + sideZ * sideProbe, level);
    const rightH = sampleTerrainHeight(probeX - sideX * sideProbe, probeZ - sideZ * sideProbe, level);
    const dodgeSign = leftH <= rightH ? 1 : -1;
    tx = probeX + sideX * sideProbe * dodgeSign;
    tz = probeZ + sideZ * sideProbe * dodgeSign;
  }

  // Opportunistic thermal detour if slightly off-track and below climbTarget
  const detourDist = isReal ? 950 : 240;
  if (!canGlideHome && estY < climbTarget - startGap * 0.6) {
    const alongTh = seen.thermals.find((t) => {
      const dist = Math.hypot(t.x - racer.x, t.z - racer.z);
      const forward = (t.x - racer.x) * dirX + (t.z - racer.z) * dirZ;
      return forward > (isReal ? 60 : 20) && dist < detourDist;
    });
    if (alongTh) {
      tx = alongTh.x;
      tz = alongTh.z;
    }
  }

  pilot.targetX = tx;
  pilot.targetZ = tz;

  // 5. Speed-to-fly: dive through sink or when comfortably high / final glide
  const inSink = Boolean(racer.activeSink);
  const spareHeight = estY > wantedAlt + (isReal ? 140 : 28) && !needLakeHeight;
  if ((inSink && skill.id !== 'club') || canGlideHome || spareHeight) {
    if (racer.y - groundAhead > terrainMargin + (isReal ? 85 : 28)) {
      pilot.wantDive = true;
    }
  }
}

/**
 * Step the 3D Virtual AI Pilot and return its virtual flight keys { left, right, up, down }.
 */
export function updatePilot3D(racer, level, wing, varioMode, dt) {
  const pilot = racer.ai;
  pilot.clock += dt;
  pilot.thinkTimer -= dt;
  if (pilot.thinkTimer <= 0) {
    pilot.thinkTimer = pilot.skill.think * (0.82 + Math.random() * 0.36);
    decide(racer, level, wing, varioMode);
  }

  const keys = pilot.keys;
  keys.left = false;
  keys.right = false;
  keys.up = pilot.wantFlare;
  keys.down = pilot.wantDive;

  if (pilot.circleThermal) {
    // Circle smoothly inside the 3D thermal cylinder
    const dx = pilot.circleThermal.x - racer.x;
    const dz = pilot.circleThermal.z - racer.z;
    const dist = Math.hypot(dx, dz);
    if (dist > pilot.circleThermal.radius * 0.55) {
      // Steer back into the core
      const desiredYaw = Math.atan2(-dx, -dz);
      const err = normalizeAngle(desiredYaw - racer.yaw);
      if (err > 0.1) keys.left = true;
      else if (err < -0.1) keys.right = true;
    } else {
      // Steady banked 360° circle
      if (pilot.circleDir > 0) keys.right = true;
      else keys.left = true;
    }
    return keys;
  }

  // Steer toward (targetX, targetZ)
  const dx = pilot.targetX - racer.x;
  const dz = pilot.targetZ - racer.z;
  if (Math.hypot(dx, dz) > 8) {
    const desiredYaw = Math.atan2(-dx, -dz);
    const err = normalizeAngle(desiredYaw - racer.yaw);
    // In our yaw convention: positive yaw = Left (West), negative yaw = Right (East)
    if (err > 0.12) keys.left = true;
    else if (err < -0.12) keys.right = true;
  }

  // Emergency terrain pull-away if very close to rising ground directly ahead
  const isReal = Boolean(level.realSite);
  const fx = -Math.sin(racer.yaw);
  const fz = -Math.cos(racer.yaw);
  const rx = Math.cos(racer.yaw);
  const rz = -Math.sin(racer.yaw);
  const lookDist = isReal ? 95 : 38;
  const aheadGround = sampleTerrainHeight(racer.x + fx * lookDist, racer.z + fz * lookDist, level);
  const minClear = isReal ? 36 : 14;
  if (racer.y - aheadGround < minClear && aheadGround > (isReal ? 20 : 10)) {
    keys.down = false;
    const leftGround = sampleTerrainHeight(racer.x - rx * lookDist, racer.z - rz * lookDist, level);
    const rightGround = sampleTerrainHeight(racer.x + rx * lookDist, racer.z + rz * lookDist, level);
    keys.left = leftGround <= rightGround;
    keys.right = rightGround < leftGround;
  }

  return keys;
}
