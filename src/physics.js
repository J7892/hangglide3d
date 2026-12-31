// 3D First-Person Aerodynamic Flight Physics, Thermaling, Hazards & Race Logic

import {
  CLIFF_Y,
  CLIFF_Z,
  CLIFF_HALF_W,
  MAX_FLIGHT_Y,
  PROC_SPEED_SCALE,
  VALLEY_HALF_W,
  WINGS,
  getPolarSink,
  getWindAt,
  getRidgeEffectAt,
  isOverWater,
  isPointOverWater,
  sampleLandingSurfaceHeight,
  sampleTerrainHeight,
} from './world.js';

const TAP_HOLD_DELAY = 0.25;
const SET_SPEED_RATE = 18;
const ZOOM_ENERGY = 0.019;

export function createRacer3D(offsetX = 0, cliffY = CLIFF_Y, level = null) {
  const hasReal = Boolean(level?.realSite);
  const isLandmark = Boolean(level?.realSite?.meta?.landmark);
  const lyaw = hasReal ? level.launchYaw : 0;
  const fx = -Math.sin(lyaw);
  const fz = -Math.cos(lyaw);
  const rx = Math.cos(lyaw);
  const rz = -Math.sin(lyaw);
  const fwd = isLandmark ? 22 : 0;
  const lx = hasReal ? level.launchX + fx * fwd + rx * offsetX : offsetX;
  const ly = (hasReal ? level.launchY : cliffY) + (isLandmark ? 3.5 : 4.5);
  const lz = hasReal ? level.launchZ + fz * fwd + rz * offsetX : CLIFF_Z + 8;
  return {
    x: lx,
    y: ly,
    z: lz,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: lyaw, // 0 = facing -Z (outbound toward Turn Pylon / Goal)
    pitch: 0,
    roll: 0,
    diveBoost: 0,
    stallTimer: 0,
    thermalCombo: 0,
    circlingTime: 0,
    staticCharge: 0,
    cloudCharges: new Map(),
    leg: 'out', // 'out' | 'back' | 'landing'
    state: 'ready', // 'ready' | 'flying' | 'running' | 'falling' | 'crashing' | 'landed' | 'crashed'
    splashed: false,
    lakeWarned: null,
    endReason: '',
    crashTimer: 0,
    crashDuration: 0.85,
    crashProgress: 0,
    tumblePitch: 0,
    tumbleRoll: 0,
    runoutSteps: 0,
    runoutPhase: 0,
    runoutStepAcc: 0,
    runoutSpeed: 0,
    runoutContext: '',
    runoutOnSkydome: false,
    runoutFlared: false,
    runoutWasHot: false,
    runoutNotFlared: 0,
    runoutSink: 0,
    runoutAirspeed: 0,
    stumbled: false,
    stumbleTimer: 0,
    finished: false,
    finishTime: null,
    maxReachDist: 0,
    wing: 'hang',
    setBoost: 0,
    speedKeyDir: 0,
    speedKeyHold: 0,
    speedKeyLock: false,
    activeThermal: null,
    activeSink: null,
    activeRidge: 0,
    leeRotor: 0,
    buffetAmount: 0,
    groundSpeed: 0,
    landingReport: null,
    track: [], // Breadcrumb XC trail [{ x, z, vy }]
    trackTimer: 0,
    ai: null,
  };
}

function evaluateLanding(racer, level, wind) {
  const wing = getWingSpecs(racer);
  const airspeed = getAirspeed(racer);
  const sink = Math.abs(Math.min(0, racer.vy));
  const fx = -Math.sin(racer.yaw);
  const fz = -Math.cos(racer.yaw);
  const headwind = -(wind.wx * fx + wind.wz * fz);
  const windSpd = Math.hypot(wind.wx, wind.wz);

  const flared = airspeed <= wing.trimSpeed - 1.2 || racer.pitch < -0.25;
  const softSink = sink <= 2.6;
  const intoWind = windSpd < 2.5 || headwind >= windSpd * 0.35;

  let score = 0;
  if (flared) score += 2;
  if (softSink) score += 2;
  else if (sink <= 5.0) score += 1;
  if (intoWind) score += 1;

  const notes = [];
  if (flared && softSink) notes.push('SMOOTH FLARE');
  else if (softSink) notes.push('GENTLE TOUCHDOWN');
  else notes.push('FAST APPROACH');

  if (windSpd >= 2.5) {
    notes.push(intoWind ? 'INTO WIND' : headwind < -2.5 ? 'DOWNWIND' : 'CROSSWIND');
  }

  if (level.realSite) {
    const lzDist = Math.round(Math.hypot(racer.x - level.finishX, racer.z - level.finishZ));
    if (lzDist <= 55) {
      notes.push(`LZ BULLSEYE (${lzDist}M)`);
      score += 2;
    } else if (lzDist <= 180) {
      notes.push(`ON LZ (${lzDist}M)`);
      score += 1;
    }
  }

  let grade = 'FIRM TOUCHDOWN';
  if (score >= 6) grade = 'BULLSEYE!';
  else if (score >= 5) grade = 'SMOOTH LANDING!';
  else if (score >= 3) grade = 'SOFT FLARE LANDING';
  else if (score >= 2) grade = 'SOLID LANDING';

  return { grade, detail: notes.join(' · ') };
}

function finalizeRunoutLanding(racer, level, wind) {
  const prevVy = racer.vy;
  const prevPitch = racer.pitch;
  racer.vy = -racer.runoutSink;
  if (racer.runoutFlared) racer.pitch = Math.min(racer.pitch, -0.35);
  const report = evaluateLanding(racer, level, wind);
  racer.vy = prevVy;
  racer.pitch = prevPitch;

  const extra = [];
  if (racer.runoutContext) extra.push(racer.runoutContext);
  if (racer.stumbled) {
    report.grade = racer.runoutOnSkydome ? 'HOME RUN!' : 'STUMBLED — TOO FAST!';
    extra.push('STUMBLE ROLL');
  } else if (racer.runoutSteps === 0) {
    extra.push('NO-STEP STAND-UP!');
    if (!racer.runoutOnSkydome && report.grade === 'SMOOTH LANDING!') {
      report.grade = 'PERFECT STAND-UP!';
    }
  } else {
    extra.push(`${racer.runoutSteps} ${racer.runoutSteps === 1 ? 'STEP' : 'STEPS'}`);
  }
  if (racer.runoutOnSkydome) {
    report.grade = 'HOME RUN!';
  }
  report.detail = [...extra, report.detail].filter(Boolean).join(' · ');

  racer.landingReport = report;
  racer.vx = racer.vy = racer.vz = 0;
  racer.roll = 0;
  racer.pitch = 0;
  racer.groundSpeed = 0;
  racer.state = 'landed';
  racer.endReason =
    racer.runoutContext && !racer.runoutOnSkydome
      ? `${racer.runoutContext} · ${report.grade}`
      : report.grade;
}

function beginTouchdown(racer, level, wind, terrainY, opts = {}) {
  const wing = getWingSpecs(racer);
  const airspeed = getAirspeed(racer);
  const flared = airspeed <= wing.trimSpeed - 1.2 || racer.pitch < -0.25;
  const tdSpeed = Math.hypot(racer.vx, racer.vz);

  racer.y = terrainY + 3.0;
  racer.runoutSteps = 0;
  racer.runoutPhase = 0;
  racer.runoutStepAcc = 0.85; // Trigger immediate first footstep puff on touchdown
  racer.runoutSpeed = tdSpeed;
  racer.runoutContext = opts.context || '';
  racer.runoutOnSkydome = Boolean(opts.onSkydomeField);
  racer.runoutFlared = flared;
  racer.runoutWasHot = !flared && tdSpeed >= 22;
  racer.runoutNotFlared = 0;
  racer.runoutSink = Math.abs(Math.min(0, racer.vy));
  racer.runoutAirspeed = airspeed;
  racer.stumbled = false;
  racer.stumbleTimer = 0;
  racer.vy = 0;
  racer.roll = 0;

  // Instant no-step stand-up when smoothly flared into headwind (or AI pilot)
  if (racer.ai || (flared && tdSpeed <= 10.5)) {
    finalizeRunoutLanding(racer, level, wind);
    if (!racer.ai && opts.onFootstep) opts.onFootstep(racer.x, terrainY, racer.z, 0.35);
    return 'landed';
  }

  racer.state = 'running';
  if (opts.onFootstep) opts.onFootstep(racer.x, terrainY, racer.z, Math.min(1, tdSpeed / 28));
  return 'running';
}

function checkLandmarkCollision(racer, lm) {
  if (!lm) return null;
  const dx = racer.x - lm.x;
  const dz = racer.z - lm.z;
  const r = Math.hypot(dx, dz);
  const pad = 2.6;

  if (lm.type === 'cn_tower') {
    const s = lm.scale || 0.884;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 556) return null;
    let rad = 0;
    if (h <= 335) rad = (18.5 - (h / 335) * 9.5) * s;
    else if (h <= 368) rad = 24.5 * s;
    else if (h <= 446) rad = 8.5 * s;
    else if (h <= 460) rad = 11.5 * s;
    else rad = 4.2 * s;
    return r <= rad + pad ? 'CRASHED INTO CN TOWER!' : null;
  }

  if (lm.type === 'calgary_tower') {
    const s = lm.scale || 0.884;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 196) return null;
    let rad = 0;
    if (h <= 14) rad = 15.5 * s;
    else if (h <= 150) rad = (9.8 - ((h - 14) / 136) * 3.4) * s;
    else if (h <= 183) rad = 17.5 * s;
    else rad = 2.4 * s;
    return r <= rad + pad ? 'CRASHED INTO CALGARY TOWER!' : null;
  }

  if (lm.type === 'empire_state') {
    const s = lm.scale || 0.884;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 445) return null;
    const c = Math.cos(0.506);
    const sn = Math.sin(0.506);
    const lx = Math.abs(dx * c - dz * sn);
    const lz = Math.abs(dx * sn + dz * c);
    if (h <= 26) return lx <= 36 * s + pad && lz <= 58 * s + pad ? 'CRASHED INTO EMPIRE STATE!' : null;
    if (h <= 105) return lx <= 27 * s + pad && lz <= 44 * s + pad ? 'CRASHED INTO EMPIRE STATE!' : null;
    if (h <= 320) return lx <= 19 * s + pad && lz <= 30 * s + pad ? 'CRASHED INTO EMPIRE STATE!' : null;
    if (h <= 381) return r <= 14 * s + pad ? 'CRASHED INTO EMPIRE STATE!' : null;
    return r <= 4.5 * s + pad ? 'CRASHED INTO EMPIRE STATE!' : null;
  }

  if (lm.type === 'eiffel_tower') {
    const s = lm.scale || 0.884;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 332) return null;
    // Allow flying right through the lower arch!
    if (h < 42 && r < 22 * s) return null;
    let rad = 0;
    if (h <= 276) rad = (58 - (h / 276) * 48) * s;
    else if (h <= 302) rad = 10 * s;
    else rad = 3.2 * s;
    return r <= rad + pad ? 'CRASHED INTO EIFFEL TOWER!' : null;
  }

  if (lm.type === 'christ_redeemer') {
    const s = (lm.scale || 0.884) * 1.45;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 42) return null;
    if (h <= 9) return r <= 8.5 * s + pad ? 'CRASHED INTO CHRIST THE REDEEMER!' : null;
    if (h >= 27 && h <= 36) {
      const ang = -(lm.yaw ?? 0);
      const lx = Math.abs(dx * Math.cos(ang) - dz * Math.sin(ang));
      const lz = Math.abs(dx * Math.sin(ang) + dz * Math.cos(ang));
      if (lx <= 15.5 * s + pad && lz <= 3.5 * s + pad) return 'CRASHED INTO CHRIST THE REDEEMER!';
    }
    return r <= 5.5 * s + pad ? 'CRASHED INTO CHRIST THE REDEEMER!' : null;
  }

  if (lm.type === 'statue_of_liberty') {
    const s = (lm.scale || 0.884) * 1.5;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 99) return null;
    const rad = h <= 14 ? 28 * s : h <= 47 ? 12 * s : 7.5 * s;
    return r <= rad + pad ? 'CRASHED INTO STATUE OF LIBERTY!' : null;
  }

  if (lm.type === 'rogers_centre') {
    const s = lm.scale || 0.884;
    const h = (racer.y - lm.y) / s;
    if (h < -2 || h > 88 || r > 106 * s + pad) return null;
    // Retracted white roof shell stacked on the north end (dz in [-92s, -34s])
    if (dz <= -34 * s + pad && dz >= -94 * s - pad && h > 44) {
      const t = Math.min(1, (h - 44) / 42);
      const halfW = 96 * Math.sqrt(Math.max(0, 1 - t * t)) * s;
      if (Math.abs(dx) <= halfW + pad) return 'CRASHED INTO ROGERS CENTRE!';
    }
    // Open bowl: match the sloped inner seating wall (66m at field -> 86m at top rim) with generous clearance
    if (h <= 46 && h > 9) {
      const innerBowlR = (66 + (Math.max(0, h - 7) / 39) * 20) * s;
      if (r >= innerBowlR + 3) {
        return 'CRASHED INTO ROGERS CENTRE!';
      }
    }
    return null;
  }

  return null;
}

export function getWingSpecs(racer) {
  if (racer.wingSpecs) return racer.wingSpecs;
  return WINGS[racer.wing === 'para' ? 'para' : 'hang'];
}

export function getAirspeed(racer) {
  const w = getWingSpecs(racer);
  return Math.max(w.stallSpeed, w.trimSpeed + racer.diveBoost);
}

export function getThermalCoreFactor(racer, th) {
  const dist = Math.hypot(racer.x - th.x, racer.z - th.z);
  const normDist = Math.min(1, dist / (th.radius + 4));
  // 1.38x in center core, tapering smoothly to 0.48x at outer edge
  return 1.38 - normDist * 0.9;
}

function updateSetSpeed(racer, ctrlKeys, wing, slowRange, dt) {
  if (ctrlKeys.up && ctrlKeys.down) {
    racer.setBoost = 0;
    racer.speedKeyLock = true;
  } else if (!ctrlKeys.up && !ctrlKeys.down) {
    racer.speedKeyLock = false;
  }

  const analogPitch = typeof ctrlKeys.pitchAxis === 'number' ? ctrlKeys.pitchAxis : 0;
  if (Math.abs(analogPitch) > 0.01) {
    // Analog stick Set Speed: proportional ramp rate, holds chosen speed when stick centers
    const slowSide = racer.setBoost < 0 || (racer.setBoost === 0 && analogPitch < 0);
    const rate = slowSide ? (2 * slowRange) / wing.stallTime : SET_SPEED_RATE;
    racer.setBoost += analogPitch * rate * dt;
  } else {
    const dir = racer.speedKeyLock ? 0 : (ctrlKeys.down ? 1 : 0) - (ctrlKeys.up ? 1 : 0);
    if (dir !== racer.speedKeyDir) {
      racer.speedKeyDir = dir;
      racer.speedKeyHold = 0;
    } else if (dir !== 0) {
      racer.speedKeyHold += dt;
      if (racer.speedKeyHold > TAP_HOLD_DELAY) {
        const slowSide = racer.setBoost < 0 || (racer.setBoost === 0 && dir < 0);
        const rate = slowSide ? (2 * slowRange) / wing.stallTime : SET_SPEED_RATE;
        racer.setBoost += dir * rate * dt;
      }
    }
  }

  // Banking inside a thermal returns set speed to trim automatically
  if (racer.activeThermal && Math.abs(racer.roll) > 0.22) {
    racer.setBoost = 0;
  }
  racer.setBoost = Math.max(-slowRange, Math.min(wing.maxDiveBoost, racer.setBoost));

  const accel = Math.max(-20, Math.min(20, (racer.setBoost - racer.diveBoost) * 6));
  racer.diveBoost += accel * dt;

  const attitude =
    racer.diveBoost >= 0 ? racer.diveBoost / wing.maxDiveBoost : racer.diveBoost / slowRange;
  racer.pitch += (attitude - racer.pitch) * Math.min(1, dt * 5.5);
  return accel;
}

/**
 * Step one human-controlled 3D glider/paraglider.
 * Callbacks allow triggering audio, banners, lightning bolts, and impact puffs cleanly.
 */
export function updateRacer3D(racer, ctrlKeys, level, controlMode, elapsedTime, dt, callbacks = {}) {
  const {
    onLightning = () => {},
    onStaticTick = () => {},
    onDustDevil = () => {},
    onThermalBoost = () => {},
    onRoundPylon = () => {},
    onCrossFinish = () => {},
    onCrashImpact = () => {},
    onSplash = () => {},
    onLakeAhead = () => {},
    onFootstep = () => {},
    onStumble = () => {},
  } = callbacks;

  // Detect active thermal (3D cylinder)
  racer.activeThermal = null;
  for (const th of level.thermals) {
    if (!th.visible) continue;
    const dist = Math.hypot(racer.x - th.x, racer.z - th.z);
    if (dist <= th.radius + 4 && racer.y >= th.bottomY && racer.y <= th.topY) {
      racer.activeThermal = th;
      break;
    }
  }
  if (!racer.activeThermal) {
    racer.thermalCombo = 0;
    racer.circlingTime = 0;
  }

  // Detect active sink zone (3D cylinder)
  racer.activeSink = null;
  for (const sz of level.sinkZones) {
    const dist = Math.hypot(racer.x - sz.x, racer.z - sz.z);
    if (dist <= sz.radius + 3 && racer.y >= sz.bottomY && racer.y <= sz.topY) {
      racer.activeSink = sz;
      break;
    }
  }

  if (racer.state !== 'flying') {
    racer.leeRotor = 0;
  }

  if (racer.state === 'flying') {
    const wing = getWingSpecs(racer);
    const slowRange = wing.trimSpeed - wing.stallSpeed;
    const wind = getWindAt(level, racer.z, racer.y, elapsedTime);
    const windSpd = Math.hypot(wind.wx, wind.wz);

    // Steering -> smooth bank angle (roll) -> coordinated yaw turn (supports digital keys + analog stick)
    const digitalSteer = (ctrlKeys.right ? 1 : 0) - (ctrlKeys.left ? 1 : 0);
    const analogSteer = typeof ctrlKeys.rollAxis === 'number' ? ctrlKeys.rollAxis : 0;
    const steerInput = Math.abs(analogSteer) > Math.abs(digitalSteer) ? analogSteer : digitalSteer;
    const targetRoll = steerInput * wing.maxBank;
    const rollSpeed = Math.abs(steerInput) > 0.02 ? wing.rollRate : wing.rollRate * 1.45;
    racer.roll += (targetRoll - racer.roll) * Math.min(1, dt * rollSpeed * 2.4);
    // Subtle gust & lee-side mountain rotor roll tug (especially low downwind of tall ridges in Mod/Strong wind)
    if (windSpd > 7 || racer.leeRotor > 0.05) {
      const gustIntensity = Math.max(0, (windSpd - 7) / 14) * 0.22;
      const gustTurb =
        Math.sin(elapsedTime * 3.7 + racer.x * 0.02 + racer.z * 0.02) *
        Math.cos(elapsedTime * 2.3 - racer.y * 0.03) *
        gustIntensity;
      // Distinct layered lee-rotor wing-roll tug (asymmetric puffs that gently tip the wing)
      const rotorWave =
        Math.sin(elapsedTime * 4.9 + racer.x * 0.035 - racer.z * 0.028) * 0.65 +
        Math.sin(elapsedTime * 8.3 + racer.y * 0.05) * 0.35;
      const rotorTug = racer.leeRotor * rotorWave * 0.48;
      const totalRollNudge = (gustTurb + rotorTug) * dt * 2.2;
      racer.roll = Math.max(-wing.maxBank * 1.08, Math.min(wing.maxBank * 1.08, racer.roll + totalRollNudge));
    }

    // Real-world Thermal Wing-Tip Bump: brushing a thermal lifts the wingtip closer to the core
    // (rolling you gently AWAY from the core, signaling to bank TOWARD the lifted wing!)
    const rx = Math.cos(racer.yaw);
    const rz = -Math.sin(racer.yaw);
    for (const th of level.thermals) {
      if (!th.visible || racer.y < th.bottomY || racer.y > th.topY) continue;
      const dx = th.x - racer.x;
      const dz = th.z - racer.z;
      const dist = Math.hypot(dx, dz);
      const outerReach = th.radius + 26;
      if (dist > 8 && dist < outerReach) {
        const sideDot = (dx * rx + dz * rz) / dist; // +1 = thermal to right -> lifts right wing -> rolls left (-)
        const edgeBell = Math.sin((dist / outerReach) * Math.PI);
        const bumpRate = -sideDot * edgeBell * 0.52;
        racer.roll = Math.max(-wing.maxBank, Math.min(wing.maxBank, racer.roll + bumpRate * dt));
        break;
      }
    }

    if (steerInput === 0 && Math.abs(racer.roll) < 0.005) racer.roll = 0;

    if (racer.stallTimer > 0) {
      // Stalled nose-drop recovery
      racer.stallTimer = Math.max(0, racer.stallTimer - dt);
      racer.pitch += (1.0 - racer.pitch) * Math.min(1, dt * 8);
      racer.diveBoost = Math.min(3, racer.diveBoost + 9.0 * dt);
      racer.buffetAmount = 0.6;

      const airspeed = wing.trimSpeed + racer.diveBoost;
      const fx = -Math.sin(racer.yaw);
      const fz = -Math.cos(racer.yaw);
      racer.vx += (fx * airspeed + wind.wx - racer.vx) * Math.min(1, dt * 4.5);
      racer.vz += (fz * airspeed + wind.wz - racer.vz) * Math.min(1, dt * 4.5);
      // In 3D, +vy is UP, so stalling sinks strongly (-wing.stallDrop)
      racer.vy += (-wing.stallDrop - racer.vy) * Math.min(1, dt * 5.5);
    } else {
      const setSpeed = controlMode === 'set' && !racer.ai;
      let setAccel = 0;

      if (setSpeed) {
        setAccel = updateSetSpeed(racer, ctrlKeys, wing, slowRange, dt);
      } else {
        const analogPitch = typeof ctrlKeys.pitchAxis === 'number' ? ctrlKeys.pitchAxis : 0;
        let targetPitch = 0;
        if (Math.abs(analogPitch) > 0.01) targetPitch = analogPitch; // -1 (flare) .. +1 (dive)
        else if (ctrlKeys.up) targetPitch = -1;
        else if (ctrlKeys.down) targetPitch = 1;

        const pitchRate = targetPitch === 0 ? 2.8 : 5.5;
        racer.pitch += (targetPitch - racer.pitch) * Math.min(1, dt * pitchRate);
        if (targetPitch === 0 && Math.abs(racer.pitch) < 0.01) racer.pitch = 0;

        if (targetPitch > 0.01) {
          // Proportional target dive speed for analog stick; full dive for digital key
          const desiredDive = targetPitch * wing.maxDiveBoost;
          if (racer.diveBoost < desiredDive) {
            racer.diveBoost = Math.min(
              desiredDive,
              racer.diveBoost + (racer.diveBoost < 0 ? 15 : 9.5) * Math.max(0.4, targetPitch) * dt
            );
          } else {
            racer.diveBoost = Math.max(desiredDive, racer.diveBoost - 6.5 * dt);
          }
        } else if (targetPitch < -0.01) {
          const mag = -targetPitch;
          const desiredSlow = -mag * slowRange;
          if (racer.diveBoost > desiredSlow) {
            const decel = racer.diveBoost > 0 ? 16 : (slowRange / wing.stallTime) * Math.max(0.45, mag);
            racer.diveBoost = Math.max(desiredSlow, racer.diveBoost - decel * dt);
          } else {
            racer.diveBoost = Math.min(desiredSlow, racer.diveBoost + (slowRange / 1.9) * dt);
          }
        } else if (racer.diveBoost > 0) {
          racer.diveBoost = Math.max(0, racer.diveBoost - 6.5 * dt);
        } else if (racer.diveBoost < 0) {
          racer.diveBoost = Math.min(0, racer.diveBoost + (slowRange / 1.9) * dt);
        }
      }

      const airspeed = getAirspeed(racer);

      // Coordinated turn rate from bank angle (banking right -> roll > 0 -> yaw decreases)
      const turnRate = (wing.turnAuthority * Math.tan(racer.roll)) / Math.max(12, airspeed);
      racer.yaw -= turnRate * dt;

      // Forward direction from yaw
      const fx = -Math.sin(racer.yaw);
      const fz = -Math.cos(racer.yaw);

      const targetVx = fx * airspeed + wind.wx;
      const targetVz = fz * airspeed + wind.wz;
      racer.vx += (targetVx - racer.vx) * Math.min(1, dt * 4.8);
      racer.vz += (targetVz - racer.vz) * Math.min(1, dt * 4.8);

      // Banking adds realistic induced sink (1/cos(roll) - 1)
      const bankSinkPenalty = (1 / Math.max(0.65, Math.cos(racer.roll)) - 1) * 2.4;

      // Pitch/polar sink (positive = sinking)
      const trimSink = getPolarSink(wing, wing.trimSpeed);
      let pitchSink;
      if (setSpeed) {
        pitchSink =
          getPolarSink(wing, airspeed) -
          trimSink +
          ZOOM_ENERGY * airspeed * setAccel;
      } else if (racer.pitch >= 0) {
        pitchSink = racer.pitch * (4.0 + racer.diveBoost * 0.12);
      } else if (racer.diveBoost >= 0) {
        pitchSink = racer.pitch * (2.8 + racer.diveBoost * 0.73);
      } else {
        const slowness = (-racer.diveBoost / slowRange) * 14;
        pitchSink = racer.pitch * 2.8 * Math.max(0, 1 - slowness / 12) + slowness * 0.28;
      }

      const baseSink = trimSink + pitchSink + bankSinkPenalty;
      const ridgeLift = getRidgeEffectAt(level, racer.x, racer.y, racer.z);
      racer.activeRidge = ridgeLift;

      // Track smoothed lee-side mountain rotor turbulence (Moderate / Strong wind, low downwind of ridge)
      const isLeeWind = level.windLevelId ? level.windLevelId !== 'light' : windSpd >= 4.2;
      const aglNow = Math.max(0, racer.y - sampleTerrainHeight(racer.x, racer.z, level));
      const maxLeeAgl = level.realSite ? 180 : 110;
      const leeThreshold = level.windLevelId === 'strong' ? -1.1 : -1.35;
      if (isLeeWind && ridgeLift < leeThreshold && aglNow < maxLeeAgl && !racer.activeThermal) {
        const windFactor = level.windLevelId === 'strong' ? 1.2 : 0.9;
        const targetRotor = Math.min(1, ((-ridgeLift - 0.8) / 4.2) * windFactor);
        racer.leeRotor += (targetRotor - racer.leeRotor) * Math.min(1, dt * 4.5);
      } else {
        racer.leeRotor = Math.max(0, racer.leeRotor - dt * 2.5);
      }

      // Vertical velocity (+vy is UP!)
      let targetVy = -baseSink + ridgeLift;

      if (racer.activeThermal) {
        const coreFactor = getThermalCoreFactor(racer, racer.activeThermal);
        const isCircling = Math.abs(racer.roll) > 0.18;
        if (isCircling) {
          const prevCombo = racer.thermalCombo;
          racer.circlingTime += dt;
          racer.thermalCombo = Math.min(6, 1 + Math.floor(racer.circlingTime / 1.5));
          if (racer.thermalCombo > prevCombo) {
            onThermalBoost(racer.thermalCombo);
          }
        }
        // Passive lift when flying straight through; strong core lift when circling/banking inside
        const climbBonus = isCircling ? racer.activeThermal.strength * 0.95 : racer.activeThermal.strength * 0.42;
        targetVy = (2.2 + climbBonus) * coreFactor * wing.thermalClimb + ridgeLift - bankSinkPenalty * 0.35;
        if (setSpeed) targetVy -= Math.max(0, pitchSink);
      } else if (racer.activeSink) {
        targetVy -= racer.activeSink.strength;
      }

      racer.vy += (targetVy - racer.vy) * Math.min(1, dt * 3.8);

      // Wing buffet warning near stall speed
      if (racer.diveBoost < wing.buffetBoost) {
        racer.buffetAmount = Math.min(
          1,
          (wing.buffetBoost - racer.diveBoost) / Math.max(1, slowRange + wing.buffetBoost)
        );
      } else {
        racer.buffetAmount = 0;
      }

      // Trigger stall
      if (airspeed <= wing.stallSpeed + 0.2) {
        racer.stallTimer = wing.stallRecovery;
        racer.setBoost = 0;
        racer.pitch = 1.0;
        racer.diveBoost = -4;
        racer.vy = Math.min(racer.vy, -wing.stallDrop * 0.85);
      }
    }

    const moveScale = level.realSite?.meta?.speedScale ?? PROC_SPEED_SCALE;
    racer.x += racer.vx * moveScale * dt;
    racer.y += racer.vy * moveScale * dt;
    racer.z += racer.vz * moveScale * dt;
    racer.groundSpeed = Math.hypot(racer.vx, racer.vz);

    // Record breadcrumb XC flight trail for Mini XC Map
    if (!racer.ai) {
      racer.trackTimer -= dt;
      if (racer.trackTimer <= 0) {
        racer.trackTimer = 0.9;
        const last = racer.track[racer.track.length - 1];
        if (!last || Math.hypot(racer.x - last.x, racer.z - last.z) >= 14) {
          racer.track.push({ x: racer.x, z: racer.z, vy: racer.vy });
          if (racer.track.length > 650) racer.track.shift();
        }
      }
    }

    // Keep within valley / real-site bounds gently
    if (level.bounds) {
      racer.x = Math.max(level.bounds.minX, Math.min(level.bounds.maxX, racer.x));
      racer.z = Math.max(level.bounds.minZ, Math.min(level.bounds.maxZ, racer.z));
    } else {
      const maxX = VALLEY_HALF_W - 15;
      if (racer.x < -maxX) {
        racer.x = -maxX;
        racer.vx = Math.max(0, racer.vx);
      } else if (racer.x > maxX) {
        racer.x = maxX;
        racer.vx = Math.min(0, racer.vx);
      }

      const minZ = -(level.length + 120);
      const maxZ = 150;
      racer.z = Math.max(minZ, Math.min(maxZ, racer.z));
    }

    // Cloudbase ceiling
    const maxFlightY = level.maxFlightY ?? MAX_FLIGHT_Y;
    if (racer.y > maxFlightY) {
      racer.y = maxFlightY;
      racer.vy = Math.min(0, racer.vy);
    }

    // Track furthest distance from launch
    const distFromLaunch = level.realSite
      ? Math.hypot(racer.x - level.launchX, racer.z - level.launchZ)
      : Math.max(0, -racer.z);
    if (racer.leg === 'out' && distFromLaunch > racer.maxReachDist) {
      racer.maxReachDist = distFromLaunch;
    }

    // "LAKE AHEAD" warning within 550 units of a lake shore
    if (level.lakes && level.lakes.length > 0 && !racer.finished) {
      const back = racer.leg === 'back';
      const d = -racer.z;
      const lake = level.lakes.find((l) => {
        const toShore = back ? d - l.d1 : l.d0 - d;
        return toShore > 0 && toShore < 550;
      });
      const tag = lake && `${lake.d0}_${back}`;
      if (lake && racer.lakeWarned !== tag) {
        racer.lakeWarned = tag;
        onLakeAhead(lake);
      }
    }

    // Dust devils hazard
    for (const dd of level.dustDevils) {
      const groundY = sampleTerrainHeight(dd.x, dd.z, level);
      const dist = Math.hypot(racer.x - dd.x, racer.z - dd.z);
      if (dist < dd.radius + 4 && racer.y <= groundY + dd.height) {
        racer.state = 'falling';
        racer.endReason = 'CAUGHT IN A DUST DEVIL!';
        racer.vy = 26;
        racer.vx = (racer.x >= dd.x ? 1 : -1) * 16;
        racer.vz = (racer.z >= dd.z ? 1 : -1) * 16;
        onDustDevil(dd);
        return 'ok';
      }
    }

    // Storm clouds & lightning (upper sky beneath dark storm clouds)
    let nearestStorm = null;
    let nearestDist = Infinity;
    const stormFloor = level.realSite ? (level.cloudY || 820) * 0.65 : CLIFF_Y;
    if (racer.y >= stormFloor) {
      for (const cloud of level.clouds) {
        if (!cloud.isStorm || cloud.darkness < 0.72) continue;
        const d = Math.hypot(racer.x - cloud.x, racer.z - cloud.z);
        if (d <= cloud.dangerRadius && d < nearestDist) {
          nearestDist = d;
          nearestStorm = cloud;
        }
      }
    }

    let maxRemainingCharge = 0;
    for (const [cloud, chg] of racer.cloudCharges.entries()) {
      if (cloud === nearestStorm) continue;
      const decayed = chg - dt * 0.85;
      if (decayed <= 0) {
        racer.cloudCharges.delete(cloud);
      } else {
        racer.cloudCharges.set(cloud, decayed);
        if (decayed > maxRemainingCharge) maxRemainingCharge = decayed;
      }
    }

    if (nearestStorm) {
      const nextCharge = (racer.cloudCharges.get(nearestStorm) || 0) + dt / level.chargeDuration;
      racer.cloudCharges.set(nearestStorm, nextCharge);
      racer.staticCharge = Math.min(1, nextCharge);

      if (racer.staticCharge >= 0.6) {
        nearestStorm.preStrike = true;
      }
      onStaticTick(racer.staticCharge);

      if (racer.staticCharge >= 1) {
        racer.staticCharge = 1;
        racer.state = 'falling';
        racer.endReason = 'STRUCK BY LIGHTNING!';
        racer.vy = -16;
        racer.vx *= 0.3;
        racer.vz *= 0.3;
        onLightning(nearestStorm, racer);
        return 'ok';
      }
    } else {
      racer.staticCharge = Math.min(1, maxRemainingCharge);
    }

    // Race checkpoints (skipped completely in Free Flight simulator mode)
    if (!level.freeFlight) {
      if (level.oneWay && racer.leg === 'out') {
        const hitGoal = level.realSite
          ? Math.hypot(racer.x - level.pylonX, racer.z - level.pylonZ) <= level.pylonRadius
          : racer.z <= level.pylonZ;
        if (hitGoal) {
          racer.leg = 'landing';
          racer.finished = true;
          racer.finishTime = elapsedTime;
          onCrossFinish();
          return 'crossed_finish';
        }
      } else if (racer.leg === 'out') {
        const distPylon = Math.hypot(racer.x - level.pylonX, racer.z - level.pylonZ);
        if (distPylon <= level.pylonRadius || (!level.realSite && racer.z <= level.pylonZ - 10)) {
          racer.leg = level.triangle ? 'tp2' : 'back';
          onRoundPylon(level.triangle ? 'TP1' : 'TURN');
        }
      } else if (racer.leg === 'tp2') {
        const distTp2 = Math.hypot(racer.x - level.pylon2X, racer.z - level.pylon2Z);
        if (distTp2 <= level.pylonRadius) {
          racer.leg = 'back';
          onRoundPylon('TP2');
        }
      } else if (racer.leg === 'back') {
        const distFinish = Math.hypot(racer.x - level.finishX, racer.z - level.finishZ);
        if (distFinish <= level.pylonRadius + 10 || (!level.realSite && racer.z >= level.finishZ + 8)) {
          racer.leg = 'landing';
          racer.finished = true;
          racer.finishTime = elapsedTime;
          onCrossFinish();
          return 'crossed_finish';
        }
      }
    }

    // Custom 3D Landmark collision (CN Tower, Calgary Tower, Empire State, Eiffel Tower, Christ the Redeemer, Statue of Liberty)
    if (elapsedTime > 1.5 && level.realSite?.meta) {
      const meta = level.realSite.meta;
      const landmarks = [];
      if (meta.landmark) landmarks.push(meta.landmark);
      if (Array.isArray(meta.extraLandmarks)) landmarks.push(...meta.extraLandmarks);
      for (let i = 0; i < landmarks.length; i++) {
        const hitReason = checkLandmarkCollision(racer, landmarks[i]);
        if (hitReason) {
          racer.vx = racer.vy = racer.vz = 0;
          racer.state = 'crashing';
          racer.splashed = false;
          racer.crashDuration = 0.85;
          racer.crashTimer = 0.85;
          racer.crashProgress = 0;
          racer.endReason = hitReason;
          onCrashImpact(racer.x, racer.y, racer.z);
          return 'ok';
        }
      }
    }

    // 3D City Skyscraper collision on urban sites (fast AABB check)
    const bBoxes = level.realSite?.buildingBoxes;
    if (bBoxes && elapsedTime > 1.0 && racer.y <= (level.realSite.maxBuildingTopY || 0) + 3.5) {
      const pad = 2.4;
      for (let i = 0; i < bBoxes.length; i++) {
        const b = bBoxes[i];
        if (
          racer.x >= b.minX - pad &&
          racer.x <= b.maxX + pad &&
          racer.z >= b.minZ - pad &&
          racer.z <= b.maxZ + pad &&
          racer.y - 2.2 <= b.topY
        ) {
          racer.vx = racer.vy = racer.vz = 0;
          racer.state = 'crashing';
          racer.splashed = false;
          racer.crashDuration = 0.85;
          racer.crashTimer = 0.85;
          racer.crashProgress = 0;
          racer.endReason = 'CRASHED INTO SKYSCRAPER!';
          onCrashImpact(racer.x, racer.y, racer.z);
          return 'ok';
        }
      }
    }

    // Terrain / Water collision & landing (plus landable Rogers Centre baseball field!)
    const cliffY = level.cliffY ?? CLIFF_Y;
    let terrainY = sampleTerrainHeight(racer.x, racer.z, level);
    let onSkydomeField = false;
    const extraLms = level.realSite?.meta?.extraLandmarks;
    if (Array.isArray(extraLms)) {
      for (let i = 0; i < extraLms.length; i++) {
        const lm = extraLms[i];
        if (lm.type === 'rogers_centre') {
          const s = lm.scale || 0.884;
          const dist = Math.hypot(racer.x - lm.x, racer.z - lm.z);
          if (dist < 72 * s) {
            terrainY = lm.y + 8.3 * s;
            onSkydomeField = true;
          }
        }
      }
    }
    const overLake = isOverWater(level, racer.z, 0) && terrainY < 1.5;
    const surfaceY = overLake ? 1.6 : terrainY;

    if (racer.y - 3.2 <= surfaceY) {
      if (overLake) {
        racer.y = 1.6;
        racer.vx = racer.vy = racer.vz = 0;
        racer.state = 'crashing';
        racer.splashed = true;
        racer.crashDuration = 0.85;
        racer.crashTimer = 0.85;
        racer.crashProgress = 0;
        racer.endReason = 'SPLASHED INTO THE LAKE!';
        onSplash(racer.x, 1.6, racer.z);
        return 'ok';
      }

      if (level.realSite) {
        // Coastal or lake real sites (e.g. Mont-Saint-Pierre, Lake Annecy): touching down on water splashes down
        if (isPointOverWater(level, racer.x, racer.z, 0)) {
          const metaWaterY = level.realSite.meta?.waterY;
          const wy = typeof metaWaterY === 'number' ? metaWaterY : 1.2;
          racer.y = wy;
          racer.vx = racer.vy = racer.vz = 0;
          racer.state = 'crashing';
          racer.splashed = true;
          racer.crashDuration = 0.85;
          racer.crashTimer = 0.85;
          racer.crashProgress = 0;
          racer.endReason = 'SPLASHED INTO THE WATER!';
          onSplash(racer.x, wy, racer.z);
          return 'ok';
        }
        // Real terrain: safe landing on flat valley floor / beach LZ (low slope), crash on steep cliffs
        const eps = 10;
        const slope = Math.hypot(
          (sampleTerrainHeight(racer.x + eps, racer.z, level) - sampleTerrainHeight(racer.x - eps, racer.z, level)) / (2 * eps),
          (sampleTerrainHeight(racer.x, racer.z + eps, level) - sampleTerrainHeight(racer.x, racer.z - eps, level)) / (2 * eps)
        );
        if ((onSkydomeField || slope < 0.24) && racer.stallTimer <= 0 && racer.vy > -12) {
          return beginTouchdown(racer, level, wind, terrainY, {
            onSkydomeField,
            context: onSkydomeField ? 'ROGERS CENTRE FIELD' : '',
            onFootstep,
          });
        }
      }

      const onFlatCliffTop =
        racer.z >= CLIFF_Z + 2 &&
        Math.abs(racer.x) <= CLIFF_HALF_W &&
        Math.abs(terrainY - cliffY) < 2 &&
        racer.stallTimer <= 0 &&
        racer.vy > -11;

      const onFlatFloor = terrainY < 6.5 && racer.stallTimer <= 0 && racer.vy > -12;

      if (onFlatCliffTop) {
        return beginTouchdown(racer, level, wind, terrainY, {
          onSkydomeField: false,
          context: 'CLIFF TOP',
          onFootstep,
        });
      }

      if (onFlatFloor) {
        return beginTouchdown(racer, level, wind, terrainY, {
          onSkydomeField: false,
          context: level.oneWay && racer.finished ? 'GOAL FIELD' : '',
          onFootstep,
        });
      }

      // Crashed into mountain, cliff face, or hard stalled impact
      racer.y = terrainY + 1.5;
      racer.vx = racer.vy = racer.vz = 0;
      racer.state = 'crashing';
      racer.splashed = false;
      racer.crashDuration = 0.85;
      racer.crashTimer = 0.85;
      racer.crashProgress = 0;
      racer.endReason =
        racer.stallTimer > 0
          ? 'STALLED INTO GROUND!'
          : racer.z > -55
            ? 'CRASHED INTO LAUNCH CLIFF!'
            : 'CRASHED INTO MOUNTAIN!';
      onCrashImpact(racer.x, terrainY, racer.z);
      return 'ok';
    }
  } else if (racer.state === 'running') {
    const moveScale = level.realSite?.meta?.speedScale ?? PROC_SPEED_SCALE;
    const curSpd = Math.hypot(racer.vx, racer.vz);
    const holdingFlare = Boolean(
      ctrlKeys.up || (typeof ctrlKeys.pitchAxis === 'number' && ctrlKeys.pitchAxis < -0.2)
    );
    const flareTarget = holdingFlare ? -0.75 : -0.18;
    racer.pitch += (flareTarget - racer.pitch) * Math.min(1, dt * 8);
    racer.roll *= Math.max(0, 1 - dt * 6);

    if (racer.stumbled) {
      racer.stumbleTimer = Math.max(0, racer.stumbleTimer - dt);
    } else if (racer.runoutWasHot && !holdingFlare) {
      racer.runoutNotFlared += dt;
      if (racer.runoutNotFlared > 0.35 && curSpd > 17) {
        racer.stumbled = true;
        racer.stumbleTimer = 0.72;
        onStumble(racer.x, racer.y - 2.2, racer.z);
      }
    }

    const decel = racer.stumbled ? 18.5 : holdingFlare ? 23.0 : 10.5;
    const nextSpd = Math.max(0, curSpd - decel * dt);
    if (curSpd > 0.01) {
      const ratio = nextSpd / curSpd;
      racer.vx *= ratio;
      racer.vz *= ratio;
    }

    const nx = racer.x + racer.vx * moveScale * dt;
    const nz = racer.z + racer.vz * moveScale * dt;
    const curGround = sampleLandingSurfaceHeight(racer.x, racer.z, level);
    const nextGround = sampleLandingSurfaceHeight(nx, nz, level);
    const blockedEdge =
      (racer.runoutContext === 'CLIFF TOP' && nz < CLIFF_Z + 2) ||
      (racer.runoutOnSkydome && nextGround < curGround - 1.5) ||
      (isOverWater(level, nz, 0) && sampleTerrainHeight(nx, nz, level) < 1.5) ||
      (level.realSite && isPointOverWater(level, nx, nz, 0));

    if (!blockedEdge) {
      racer.x = nx;
      racer.z = nz;
    } else {
      racer.vx = racer.vz = 0;
    }
    const groundY = sampleLandingSurfaceHeight(racer.x, racer.z, level);
    racer.y = groundY + 3.0;
    racer.groundSpeed = blockedEdge ? 0 : nextSpd;

    if (!racer.stumbled && nextSpd > 1.2) {
      const stepFreq = 2.6 + (nextSpd / 28) * 3.4;
      racer.runoutPhase += dt * stepFreq;
      racer.runoutStepAcc += dt * stepFreq;
      if (racer.runoutStepAcc >= 1) {
        racer.runoutStepAcc -= 1;
        racer.runoutSteps += 1;
        onFootstep(racer.x, groundY, racer.z, Math.min(1, nextSpd / 28));
      }
    }

    if ((blockedEdge || nextSpd <= 1.2) && (!racer.stumbled || racer.stumbleTimer <= 0)) {
      const wind = getWindAt(level, racer.z, racer.y, elapsedTime);
      finalizeRunoutLanding(racer, level, wind);
      return 'landed';
    }
  } else if (racer.state === 'falling') {
    const moveScale = level.realSite?.meta?.speedScale ?? PROC_SPEED_SCALE;
    racer.vy = Math.max(-85, racer.vy - 95 * dt);
    racer.x += racer.vx * moveScale * dt;
    racer.y += racer.vy * moveScale * dt;
    racer.z += racer.vz * moveScale * dt;
    racer.tumblePitch += 5.5 * dt;
    racer.tumbleRoll += 7.2 * dt;

    const terrainY = sampleTerrainHeight(racer.x, racer.z, level);
    const overProcLake = isOverWater(level, racer.z, 0) && terrainY < 1.5;
    const overRealWater = Boolean(level.realSite) && isPointOverWater(level, racer.x, racer.z, 0);
    const overWater = overProcLake || overRealWater;
    const waterSurfaceY = overRealWater
      ? typeof level.realSite.meta?.waterY === 'number'
        ? level.realSite.meta.waterY
        : 1.2
      : 1.6;
    const surfaceY = overWater ? waterSurfaceY : terrainY;
    if (racer.y - 2.5 <= surfaceY) {
      racer.y = surfaceY + (overWater ? 0 : 1.5);
      racer.vx = racer.vy = racer.vz = 0;
      racer.state = 'crashing';
      racer.splashed = overWater;
      racer.crashDuration = 0.75;
      racer.crashTimer = 0.75;
      racer.crashProgress = 0;
      racer.endReason = overWater
        ? overRealWater
          ? 'SPLASHED INTO THE WATER!'
          : 'SPLASHED INTO THE LAKE!'
        : racer.endReason || 'CRASHED!';
      if (overWater) onSplash(racer.x, waterSurfaceY, racer.z);
      else onCrashImpact(racer.x, terrainY, racer.z);
    }
  } else if (racer.state === 'crashing') {
    racer.crashTimer -= dt;
    racer.crashProgress = Math.min(1, 1 - racer.crashTimer / Math.max(0.01, racer.crashDuration));
    if (racer.crashTimer <= 0) {
      racer.crashProgress = 1;
      racer.state = 'crashed';
      return 'crashed';
    }
  }

  return 'ok';
}
