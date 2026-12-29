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
    climbTo: 152, // Leaves thermals at moderate altitude
    startGap: 32,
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
    climbTo: 172,
    startGap: 22,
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
    climbTo: 192,
    startGap: 14,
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
  const range = pilot.skill.visionRange;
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
      x: racer.activeThermal.x + (Math.random() - 0.5) * 14,
      z: racer.activeThermal.z + (Math.random() - 0.5) * 14,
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

  return { thermals, storms, sinks, wind: getWindAt(level, racer.z) };
}

function getGlideSlope(wing, windZ, outbound) {
  // Height lost per unit of along-course distance
  const alongWind = outbound ? -windZ : windZ; // negative wz is tailwind outbound
  const gs = Math.max(5, wing.trimSpeed + alongWind);
  return getPolarSink(wing, wing.trimSpeed) / gs;
}

function decide(racer, level, wing, varioMode) {
  const pilot = racer.ai;
  const { skill } = pilot;
  const seen = lookAround(racer, level, varioMode);

  pilot.wantDive = false;
  pilot.wantFlare = false;
  pilot.circleThermal = null;

  // Finished: glide gently toward open valley floor to land
  if (racer.finished) {
    pilot.targetX = Math.max(-180, Math.min(180, racer.x));
    pilot.targetZ = level.oneWay ? racer.z - 250 : Math.min(-180, racer.z - 120);
    return;
  }

  pilot.error += ((Math.random() * 2 - 1) * skill.heightError - pilot.error) * 0.18;
  const estY = racer.y + pilot.error;

  const outbound = racer.leg === 'out';
  const goalX = outbound ? level.pylonX : level.finishX;
  const goalZ = outbound ? level.pylonZ : level.finishZ;
  const remaining = Math.hypot(goalX - racer.x, goalZ - racer.z);
  const slope = getGlideSlope(wing, seen.wind.wz, outbound);
  const finalLeg = level.oneWay || !outbound;
  const canGlideHome = finalLeg && estY > remaining * slope * 1.18 + 26;

  // Check if approaching a lake and need extra height to cross safely
  let needLakeHeight = false;
  let wantedAlt = skill.reserve;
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
  if (racer.staticCharge > 0.12 && racer.y >= CLIFF_Y) {
    const nearestStorm = seen.storms.sort(
      (a, b) => Math.hypot(a.x - racer.x, a.z - racer.z) - Math.hypot(b.x - racer.x, b.z - racer.z)
    )[0];
    if (nearestStorm) {
      const dx = racer.x - nearestStorm.x;
      const dz = racer.z - nearestStorm.z;
      const len = Math.hypot(dx, dz) || 1;
      pilot.targetX = racer.x + (dx / len) * 260;
      pilot.targetZ = racer.z + (dz / len) * 260;
      pilot.wantDive = true;
      pilot.climbing = false;
      return;
    }
  }

  // 2. Active or nearby thermal climbing
  const nearThermal = seen.thermals
    .filter((t) => Math.hypot(t.x - racer.x, t.z - racer.z) < t.radius + 30)
    .sort((a, b) => Math.hypot(a.x - racer.x, a.z - racer.z) - Math.hypot(b.x - racer.x, b.z - racer.z))[0];

  if (nearThermal) {
    const stormy = seen.storms.some((c) => Math.hypot(c.x - nearThermal.x, c.z - nearThermal.z) < 75);
    const topAlt = stormy ? Math.min(CLIFF_Y - 12, skill.climbTo) : Math.min(MAX_FLIGHT_Y - 10, skill.climbTo);
    const desiredTop = needLakeHeight ? Math.max(topAlt, Math.min(MAX_FLIGHT_Y - 8, wantedAlt + 18)) : topAlt;

    if (pilot.climbing) {
      pilot.climbing = estY < desiredTop && (!canGlideHome || needLakeHeight);
    } else {
      pilot.climbing =
        (estY < desiredTop - skill.startGap || needLakeHeight) && (!canGlideHome || needLakeHeight);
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
        // Prefer thermals somewhat in the direction of the goal
        const progA = outbound ? (racer.z - a.z) * 0.25 : (a.z - racer.z) * 0.25;
        const progB = outbound ? (racer.z - b.z) * 0.25 : (b.z - racer.z) * 0.25;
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

  // 4. Steer toward goal/pylon, sidestepping mountains, sink zones & storms
  let tx = goalX;
  let tz = goalZ;

  // Look 120u ahead along current course to dodge mountain peaks if too low
  const dirX = (tx - racer.x) / Math.max(1, remaining);
  const dirZ = (tz - racer.z) / Math.max(1, remaining);
  const probeX = racer.x + dirX * 130;
  const probeZ = racer.z + dirZ * 130;
  const groundAhead = sampleTerrainHeight(probeX, probeZ, level);
  if (racer.y - groundAhead < skill.margin + 14) {
    // Dodge toward valley center (x = 0) or open side
    const dodgeSign = racer.x > 0 ? -1 : 1;
    tx = racer.x + dodgeSign * 160;
    tz = racer.z + dirZ * 140;
  }

  // Opportunistic thermal detour if slightly off-track and below climbTo
  if (!canGlideHome && estY < skill.climbTo - 18) {
    const alongTh = seen.thermals.find((t) => {
      const dist = Math.hypot(t.x - racer.x, t.z - racer.z);
      const forward = outbound ? t.z < racer.z - 20 : t.z > racer.z + 20;
      return forward && dist < 240;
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
  const spareHeight = estY > wantedAlt + 28 && !needLakeHeight;
  if ((inSink && skill.id !== 'club') || canGlideHome || spareHeight) {
    if (racer.y - groundAhead > skill.margin + 28) {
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
  const fx = -Math.sin(racer.yaw);
  const fz = -Math.cos(racer.yaw);
  const aheadGround = sampleTerrainHeight(racer.x + fx * 38, racer.z + fz * 38, level);
  if (racer.y - aheadGround < 14 && aheadGround > 10) {
    keys.down = false;
    keys.left = racer.x > 0;
    keys.right = racer.x <= 0;
  }

  return keys;
}
