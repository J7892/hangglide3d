// Translucent First-Person Cockpit HUD (Canvas 2D Overlay)

import { MAX_FLIGHT_Y, getPolarSink, getWindAt, sampleTerrainHeight } from './world.js';
import { getAirspeed, getWingSpecs } from './physics.js';
import { worldToLatLon } from './realsite.js';

const KMH_PER_MPH = 1.609344;

function normalizeAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function formatTime(secs) {
  if (secs == null) return 'DNF';
  const total = Math.floor(secs);
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export class FlightHud {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = w;
    this.height = h;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  formatSpeed(mph, units) {
    const val = Math.round(Math.abs(mph) * (units === 'kmh' ? KMH_PER_MPH : 1));
    return String(val).padStart(2, '0');
  }

  render(opts) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.clearRect(0, 0, W, H);

    const {
      state,
      level,
      racer,
      remoteRacer,
      showRemote,
      elapsedTime,
      lives,
      gameMode,
      turnPlayer,
      pilotSkillLabel,
      varioMode,
      controlMode,
      invertedPitch,
      speedUnits,
      simSpeed,
      difficulty,
      bannerMsg,
      bannerTimer,
      lightningFlash,
      cameraMode,
    } = opts;

    // Lightning flash screen overlay
    if (lightningFlash > 0) {
      ctx.fillStyle = `rgba(235, 248, 255, ${Math.min(0.85, lightningFlash * 2.2)})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (state === 'title') return;

    // Cloudbase mist veil when skimming the top cloud ceiling
    const maxY = level.maxFlightY ?? MAX_FLIGHT_Y;
    const mistBand = level.realSite ? 65 : 24;
    const cloudProx = Math.max(0, Math.min(1, (racer.y - (maxY - mistBand)) / mistBand));
    if (cloudProx > 0.02 && racer.state === 'flying') {
      const grad = ctx.createRadialGradient(W * 0.5, H * 0.5, H * 0.12, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
      grad.addColorStop(0, `rgba(232, 242, 252, ${(cloudProx * 0.28).toFixed(3)})`);
      grad.addColorStop(1, `rgba(240, 247, 255, ${(cloudProx * 0.68).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    const flying = racer.state === 'flying';
    const unitLabel = speedUnits === 'kmh' ? 'KM/H' : 'MPH';
    const airspeed = flying ? getAirspeed(racer) : 0;
    const groundspeed = flying ? racer.groundSpeed : 0;
    const isMetric = speedUnits === 'kmh';
    const altUnit = isMetric ? 'M' : 'FT';
    const terrainY = sampleTerrainHeight(racer.x, racer.z, level);
    let altMeters;
    let aglMeters;
    if (level.realSite?.meta) {
      const m = level.realSite.meta;
      const metersPerUnit = (m.maxElevM - m.minElevM) / (m.worldMaxH || 680);
      altMeters = Math.max(0, m.minElevM + racer.y * metersPerUnit);
      aglMeters = Math.max(0, (racer.y - terrainY) * metersPerUnit);
    } else {
      altMeters = Math.max(0, racer.y);
      aglMeters = Math.max(0, racer.y - terrainY);
    }
    const altScale = isMetric ? 1 : 3.28084;
    const altDisplay = Math.round(altMeters * altScale);
    const aglDisplay = Math.round(aglMeters * altScale);

    // --- 1. TOP COMPASS TAPE & PYLON BEARING ---
    const tapeW = Math.min(360, W * 0.44);
    const tapeX = (W - tapeW) * 0.5;
    const tapeY = 12;

    ctx.fillStyle = 'rgba(12, 16, 26, 0.58)';
    ctx.fillRect(tapeX, tapeY, tapeW, 30);
    ctx.strokeStyle = 'rgba(120, 105, 196, 0.65)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tapeX, tapeY, tapeW, 30);

    // Compass heading: yaw=0 -> 0° (N), yaw=-PI/2 -> 90° (E), yaw=PI -> 180° (S), yaw=+PI/2 -> 270° (W)
    const headingDeg = (((-racer.yaw * 180) / Math.PI) % 360 + 360) % 360;
    const pxPerDeg = tapeW / 120; // 120° visible span

    ctx.save();
    ctx.beginPath();
    ctx.rect(tapeX + 2, tapeY, tapeW - 4, 30);
    ctx.clip();

    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    const startDeg = Math.floor((headingDeg - 65) / 15) * 15;
    for (let d = startDeg; d <= headingDeg + 65; d += 15) {
      const norm = ((d % 360) + 360) % 360;
      const sx = W * 0.5 + (d - headingDeg) * pxPerDeg;
      const isCard = norm % 90 === 0;
      ctx.strokeStyle = isCard ? '#bfce72' : 'rgba(215, 208, 195, 0.45)';
      ctx.beginPath();
      ctx.moveTo(sx, tapeY + (isCard ? 18 : 22));
      ctx.lineTo(sx, tapeY + 29);
      ctx.stroke();

      if (norm % 45 === 0) {
        const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
        ctx.fillStyle = isCard ? '#bfce72' : '#cfc6b6';
        ctx.fillText(labels[norm], sx, tapeY + 14);
      }
    }

    // Target Pylon bearing chevron on compass tape (hidden in Free Flight)
    const isFree = Boolean(level.freeFlight);
    const targetX = racer.leg === 'out' ? level.pylonX : level.finishX;
    const targetZ = racer.leg === 'out' ? level.pylonZ : level.finishZ;
    const dxT = targetX - racer.x;
    const dzT = targetZ - racer.z;
    const distToTarget = Math.round(Math.hypot(dxT, dzT));
    const targetColor = racer.leg === 'out' ? '#67b6bd' : '#94e089';

    if (!isFree) {
      const targetYaw = Math.atan2(-dxT, -dzT);
      const relYaw = normalizeAngle(racer.yaw - targetYaw);
      const relDeg = (relYaw * 180) / Math.PI;
      const clampedDeg = Math.max(-58, Math.min(58, relDeg));
      const markerX = W * 0.5 + clampedDeg * pxPerDeg;

      ctx.fillStyle = targetColor;
      ctx.beginPath();
      ctx.moveTo(markerX, tapeY + 28);
      ctx.lineTo(markerX - 6, tapeY + 18);
      ctx.lineTo(markerX + 6, tapeY + 18);
      ctx.closePath();
      ctx.fill();
    }

    // Opponent pip on compass tape in Network 2P / 1P vs Pilot
    if (showRemote && remoteRacer && remoteRacer.state !== 'crashed') {
      const oppYaw = Math.atan2(-(remoteRacer.x - racer.x), -(remoteRacer.z - racer.z));
      const oppRelDeg = Math.max(-58, Math.min(58, (normalizeAngle(racer.yaw - oppYaw) * 180) / Math.PI));
      const ox = W * 0.5 + oppRelDeg * pxPerDeg;
      ctx.fillStyle = '#bfce72';
      ctx.fillRect(ox - 2, tapeY + 2, 4, 6);
    }

    // Ground-track / crosswind crab-angle diamond on compass tape
    if (flying && racer.groundSpeed > 1.5) {
      const trackYaw = Math.atan2(-racer.vx, -racer.vz);
      const driftDeg = Math.max(-56, Math.min(56, (normalizeAngle(racer.yaw - trackYaw) * 180) / Math.PI));
      if (Math.abs(driftDeg) > 1.5) {
        const tx = W * 0.5 + driftDeg * pxPerDeg;
        ctx.fillStyle = '#94e089';
        ctx.beginPath();
        ctx.moveTo(tx, tapeY + 19);
        ctx.lineTo(tx + 4, tapeY + 23);
        ctx.lineTo(tx, tapeY + 27);
        ctx.lineTo(tx - 4, tapeY + 23);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // Center heading lubber triangle
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, tapeY + 30);
    ctx.lineTo(W * 0.5 - 4, tapeY + 36);
    ctx.lineTo(W * 0.5 + 4, tapeY + 36);
    ctx.closePath();
    ctx.fill();

    // Waypoint distance & leg pill below compass
    const isOneWay = Boolean(level.oneWay);
    const legLabel = isFree
      ? 'FREE FLIGHT'
      : racer.leg === 'out'
        ? isOneWay
          ? `GOAL  ${distToTarget}M`
          : `TURN PYLON  ${distToTarget}M`
        : racer.leg === 'back'
          ? `FINISH PYLON  ${distToTarget}M`
          : isOneWay
            ? 'GOAL REACHED — LAND IN FIELD'
            : 'TIME STOPPED — LAND SAFELY';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = isFree ? '#67b6bd' : isOneWay ? '#94e089' : targetColor;
    ctx.fillText(legLabel, W * 0.5, tapeY + 49);

    // Leg progress bar (hidden in Free Flight)
    if (!isFree) {
      const totalOut = level.realSite
        ? Math.max(1, Math.hypot(level.pylonX - level.launchX, level.pylonZ - level.launchZ))
        : Math.abs(level.pylonZ);
      const totalBack = level.realSite
        ? Math.max(1, Math.hypot(level.finishX - level.pylonX, level.finishZ - level.pylonZ))
        : Math.abs(level.pylonZ - level.finishZ);
      let legProgress = 0;
      if (level.realSite) {
        if (racer.leg === 'out') {
          const rem = Math.hypot(level.pylonX - racer.x, level.pylonZ - racer.z);
          legProgress = Math.max(0, Math.min(1, 1 - rem / totalOut)) * 0.5;
        } else if (racer.leg === 'back') {
          const rem = Math.hypot(level.finishX - racer.x, level.finishZ - racer.z);
          legProgress = 0.5 + Math.max(0, Math.min(1, 1 - rem / totalBack)) * 0.5;
        } else {
          legProgress = 1;
        }
      } else if (isOneWay) {
        legProgress = Math.max(0, Math.min(1, -racer.z / totalOut));
      } else if (racer.leg === 'out') {
        legProgress = Math.max(0, Math.min(1, -racer.z / totalOut)) * 0.5;
      } else if (racer.leg === 'back') {
        legProgress = 0.5 + Math.max(0, Math.min(1, (racer.z - level.pylonZ) / totalBack)) * 0.5;
      } else {
        legProgress = 1;
      }
      ctx.fillStyle = 'rgba(20, 24, 34, 0.72)';
      ctx.fillRect(tapeX, tapeY + 55, tapeW, 5);

      if (level.lakes && level.lakes.length > 0) {
        ctx.fillStyle = '#2d93b8';
        for (const lake of level.lakes) {
          const f0 = Math.max(0, Math.min(1, lake.d0 / totalOut)) * (isOneWay ? 1 : 0.5);
          const f1 = Math.max(0, Math.min(1, lake.d1 / totalOut)) * (isOneWay ? 1 : 0.5);
          ctx.fillRect(tapeX + tapeW * f0, tapeY + 55, Math.max(3, tapeW * (f1 - f0)), 5);
        }
      }

      ctx.fillStyle = isOneWay ? '#94e089' : targetColor;
      ctx.fillRect(tapeX, tapeY + 55, tapeW * legProgress, 5);
      if (!isOneWay) {
        ctx.fillStyle = '#bfce72';
        ctx.fillRect(tapeX + tapeW * 0.5 - 1, tapeY + 53, 2, 9);
      }
    }

    // --- 2. LEFT INSTRUMENT PANEL (AS / GS / L/D / WIND) ---
    const panelW = 180;
    const panelH = 112;
    const leftX = 14;
    const topY = 12;

    this.drawPanelBox(ctx, leftX, topY, panelW, panelH);
    ctx.textAlign = 'left';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillStyle = '#9f9f9f';
    ctx.fillText(`AS (${unitLabel})`, leftX + 10, topY + 18);
    ctx.fillText('GS', leftX + 94, topY + 18);

    ctx.font = '700 22px ui-monospace, monospace';
    ctx.fillStyle = racer.stallTimer > 0 || racer.buffetAmount > 0.35 ? '#e04838' : '#ffffff';
    ctx.fillText(this.formatSpeed(airspeed, speedUnits), leftX + 10, topY + 40);
    ctx.fillStyle = '#94e089';
    ctx.fillText(this.formatSpeed(groundspeed, speedUnits), leftX + 94, topY + 40);

    const wing = getWingSpecs(racer);
    // Wind vector arrow relative to pilot heading (with live altitude gradient & gusts)
    const wind = getWindAt(level, racer.z, racer.y, elapsedTime);
    const windSpd = Math.hypot(wind.wx, wind.wz);
    const windWorldYaw = Math.atan2(-wind.wx, -wind.wz);
    const windRelAngle = normalizeAngle(racer.yaw - windWorldYaw);

    // Headwind component (>0 = headwind, <0 = tailwind)
    const fx = -Math.sin(racer.yaw);
    const fz = -Math.cos(racer.yaw);
    const headwind = -(wind.wx * fx + wind.wz * fz);

    // Compute optimal headwind Speed-to-Fly from polar when gliding into a noticeable headwind
    let stfCue = '';
    if (flying && headwind > 4.5 && racer.vy < -0.5 && !racer.activeThermal) {
      let bestV = wing.trimSpeed;
      let bestLd = -Infinity;
      const topV = wing.trimSpeed + wing.maxDiveBoost;
      for (let v = wing.trimSpeed; v <= topV; v += 1) {
        const gsTest = v - headwind;
        if (gsTest <= 0.5) continue;
        const ldTest = gsTest / Math.max(0.2, getPolarSink(wing, v));
        if (ldTest > bestLd) {
          bestLd = ldTest;
          bestV = v;
        }
      }
      if (bestV > airspeed + 2.5) {
        const diveKey = invertedPitch ? '↑' : '↓';
        stfCue = `STF ${this.formatSpeed(bestV, speedUnits)} (${diveKey} DIVE)`;
      }
    }

    // Set Speed target readout or STF headwind cue
    ctx.font = '700 10px ui-monospace, monospace';
    if (stfCue) {
      ctx.fillStyle = '#bfce72';
      ctx.fillText(stfCue, leftX + 10, topY + 55);
    } else if (controlMode === 'set' && flying) {
      const targetSpd = wing.trimSpeed + racer.setBoost;
      ctx.fillStyle = '#67b6bd';
      ctx.fillText(`SET:${this.formatSpeed(targetSpd, speedUnits)} (T:TRIM)`, leftX + 10, topY + 55);
    } else {
      ctx.fillStyle = '#bfce72';
      ctx.fillText(wing.name, leftX + 10, topY + 55);
    }

    // Live ground glide ratio (L/D)
    const ldText = !flying
      ? 'L/D --'
      : racer.vy >= -0.25
        ? 'L/D CLIMB'
        : `L/D ${Math.min(99, groundspeed / -racer.vy).toFixed(1)}`;
    ctx.fillStyle = !flying ? '#9f9f9f' : racer.vy >= -0.25 ? '#94e089' : '#e6dfd3';
    ctx.fillText(ldText, leftX + 10, topY + 72);

    ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillStyle = '#67b6bd';
    ctx.fillText(`WND ${this.formatSpeed(windSpd, speedUnits)}`, leftX + 10, topY + 95);

    // Wind direction dial
    const dialX = leftX + 132;
    const dialY = topY + 86;
    ctx.strokeStyle = 'rgba(103, 182, 189, 0.5)';
    ctx.beginPath();
    ctx.arc(dialX, dialY, 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(dialX, dialY);
    ctx.rotate(windRelAngle);
    ctx.strokeStyle = '#67b6bd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.lineTo(0, -9);
    ctx.lineTo(-4, -3);
    ctx.moveTo(0, -9);
    ctx.lineTo(4, -3);
    ctx.stroke();
    ctx.restore();

    // --- 3. RIGHT INSTRUMENT PANEL (ALT / VSI / TIME) ---
    const rightX = W - panelW - 14;
    this.drawPanelBox(ctx, rightX, topY, panelW, panelH);

    ctx.textAlign = 'left';
    ctx.font = '700 11px ui-monospace, monospace';
    ctx.fillStyle = '#9f9f9f';
    ctx.fillText(`ALT (${altUnit})`, rightX + 10, topY + 18);
    ctx.fillStyle = '#bfce72';
    ctx.textAlign = 'right';
    ctx.fillText(formatTime(elapsedTime), rightX + panelW - 10, topY + 18);

    ctx.textAlign = 'left';
    ctx.font = '700 22px ui-monospace, monospace';
    ctx.fillStyle = aglMeters < 14 && flying ? '#e04838' : '#ffffff';
    ctx.fillText(String(altDisplay).padStart(4, ' '), rightX + 10, topY + 40);

    ctx.font = '700 10px ui-monospace, monospace';
    ctx.fillStyle = '#cfc6b6';
    ctx.fillText(`AGL ${aglDisplay} ${altUnit}`, rightX + 10, topY + 54);

    // Lives / Mode / Difficulty
    ctx.textAlign = 'right';
    const statusTag = isFree
      ? 'FREE'
      : gameMode === '1p_time'
        ? `GLD:${lives}`
        : gameMode === '1p_pilot'
          ? `VS ${pilotSkillLabel || 'AI'}`
          : gameMode === '2p_turn'
            ? `P${turnPlayer}`
            : '2P RACE';
    ctx.fillStyle = '#94e089';
    ctx.fillText(statusTag, rightX + panelW - 10, topY + 54);

    // Vertical Speed Indicator (hidden in Vario Mode)
    ctx.textAlign = 'left';
    if (varioMode) {
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#bfce72';
      ctx.fillText('VARIO: AUDIO ONLY', rightX + 10, topY + 78);
    } else {
      const vs = flying ? racer.vy : 0;
      const vsColor =
        vs >= 1.0 ? '#94e089' : vs > -2.5 ? '#67b6bd' : vs <= -5.0 ? '#e04838' : '#bfce72';
      const sign = vs >= 0.3 ? '+' : vs <= -0.3 ? '-' : ' ';
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.fillStyle = vsColor;
      ctx.fillText(`VS ${sign}${String(Math.round(Math.abs(vs))).padStart(2, '0')}`, rightX + 10, topY + 78);

      // Mini VSI bar
      const barX = rightX + 66;
      const barY = topY + 71;
      const barW = 70;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(barX, barY, barW, 8);
      const mid = barX + barW * 0.5;
      const norm = Math.max(-1, Math.min(1, vs / 14));
      ctx.fillStyle = vsColor;
      if (norm >= 0) ctx.fillRect(mid, barY, norm * barW * 0.5, 8);
      else ctx.fillRect(mid + norm * barW * 0.5, barY, -norm * barW * 0.5, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(mid - 0.5, barY - 1, 1, 10);
    }

    ctx.font = '700 9px ui-monospace, monospace';
    ctx.fillStyle = '#9f9f9f';
    const diffShort = difficulty.id === 'medium' ? 'MED' : difficulty.label;
    const spdTag = simSpeed && simSpeed !== 1 ? ` · ${simSpeed}x` : '';
    ctx.fillText(
      `${level.name} · ${diffShort} · ${cameraMode.toUpperCase()}${spdTag}`,
      rightX + 10,
      topY + 92,
      panelW - 18
    );

    // --- 4. SUBTLE HORIZON PIP & BANK INDICATOR ---
    if (flying && cameraMode === 'fpv') {
      const cx = W * 0.5;
      const cy = H * 0.5;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy);
      ctx.lineTo(cx - 6, cy);
      ctx.moveTo(cx + 6, cy);
      ctx.lineTo(cx + 18, cy);
      ctx.stroke();
    }

    // --- 5. DYNAMIC ALERTS & STATUS BARS ---
    let alertY = tapeY + 80;
    ctx.textAlign = 'center';

    if (racer.staticCharge > 0.08 && flying) {
      const cw = 200;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillRect(W * 0.5 - cw * 0.5, alertY, cw, 14);
      ctx.fillStyle = racer.staticCharge > 0.65 ? '#e04838' : '#bfce72';
      ctx.fillRect(W * 0.5 - cw * 0.5 + 2, alertY + 2, (cw - 4) * racer.staticCharge, 10);
      ctx.font = '700 10px ui-monospace, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('⚡ LIGHTNING CHARGE — DIVE!', W * 0.5, alertY + 11);
      alertY += 22;
    }

    if (racer.stallTimer > 0) {
      ctx.font = '700 16px ui-monospace, monospace';
      ctx.fillStyle = '#e04838';
      ctx.fillText('STALL — RECOVERING!', W * 0.5, alertY + 12);
      alertY += 24;
    } else if (racer.buffetAmount > 0.35 && flying) {
      ctx.font = '700 13px ui-monospace, monospace';
      ctx.fillStyle = '#bfce72';
      ctx.fillText('LOW AIRSPEED — BUFFET', W * 0.5, alertY + 10);
      alertY += 20;
    }

    if (cloudProx > 0.55 && flying) {
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.fillStyle = '#e8f4ff';
      ctx.fillText('CLOUDBASE', W * 0.5, alertY + 10);
      alertY += 18;
    }

    if (!varioMode && flying && racer.activeThermal) {
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.fillStyle = '#aef2ff';
      const tip = Math.abs(racer.roll) > 0.18 ? `THERMAL CORE x${racer.thermalCombo || 1}` : 'IN THERMAL — BANK TO CIRCLE!';
      ctx.fillText(tip, W * 0.5, alertY + 10);
      alertY += 18;
    } else if (!varioMode && flying && racer.activeRidge > 1.2) {
      ctx.font = '700 12px ui-monospace, monospace';
      ctx.fillStyle = '#94e089';
      ctx.fillText('RIDGE LIFT', W * 0.5, alertY + 10);
      alertY += 18;
    }

    // Launch prompt or transient banner (with dark pill backdrop for contrast)
    if (state === 'playing' && racer.state === 'ready') {
      const blink = Math.floor(performance.now() / 350) % 2 === 0;
      const boxW = Math.min(440, W - 32);
      const boxH = 56;
      const boxX = (W - boxW) * 0.5;
      const boxY = H * 0.42 - 22;
      ctx.fillStyle = 'rgba(10, 12, 22, 0.72)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = 'rgba(120, 105, 196, 0.65)';
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      ctx.font = '700 17px ui-monospace, monospace';
      ctx.fillStyle = blink ? '#bfce72' : '#ffffff';
      ctx.fillText('PRESS SPACE TO LAUNCH FROM CLIFF', W * 0.5, boxY + 24);
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.fillStyle = '#67b6bd';
      const hint =
        controlMode === 'set'
          ? '←/→ BANK   ↑/↓ SET SPEED   T: TRIM   V: CAMERA'
          : invertedPitch
            ? '←/→ BANK   ↑ DIVE   ↓ FLARE   V: CAMERA'
            : '←/→ BANK   ↓ DIVE   ↑ FLARE   V: CAMERA';
      ctx.fillText(hint, W * 0.5, boxY + 44);
    } else if (bannerTimer > 0 && bannerMsg) {
      ctx.font = '700 15px ui-monospace, monospace';
      const tw = ctx.measureText(bannerMsg).width + 26;
      ctx.fillStyle = 'rgba(10, 12, 22, 0.68)';
      ctx.fillRect(W * 0.5 - tw * 0.5, H * 0.32 - 17, tw, 26);
      ctx.fillStyle = '#bfce72';
      ctx.fillText(bannerMsg, W * 0.5, H * 0.32);
    }

    // Live WGS84 GPS coordinates pill at bottom-left on real-world sites
    if (level.realSite?.meta) {
      const gps = worldToLatLon(racer.x, racer.z, level.realSite.meta);
      if (gps) {
        const latHem = gps.lat >= 0 ? 'N' : 'S';
        const lonHem = gps.lon >= 0 ? 'E' : 'W';
        const gpsText = `GPS ${Math.abs(gps.lat).toFixed(4)}°${latHem}  ${Math.abs(gps.lon).toFixed(4)}°${lonHem}`;
        ctx.font = '700 11px ui-monospace, monospace';
        const gw = ctx.measureText(gpsText).width + 16;
        ctx.fillStyle = 'rgba(12, 16, 26, 0.62)';
        ctx.fillRect(12, H - 28, gw, 20);
        ctx.strokeStyle = 'rgba(103, 182, 189, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(12, H - 28, gw, 20);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#67b6bd';
        ctx.fillText(gpsText, 20, H - 14);
      }
    }

    // Subtle real-site data attribution at bottom-right
    if (level.attribution) {
      ctx.font = '600 10px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(235, 235, 235, 0.75)';
      ctx.fillText(level.attribution, W - 12, H - 8);
    }
  }

  drawPanelBox(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(12, 16, 26, 0.58)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(120, 105, 196, 0.65)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, w, h);
  }
}
