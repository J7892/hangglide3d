// XC Sky Race 3D — Main Game Loop, Input, State Machine, UI & Multiplayer
import * as THREE from 'three';
import { sidAudio } from './audio.js';
import { netManager } from './net.js';
import {
  CLIFF_Y,
  CLIFF_Z,
  COURSES,
  DIFFICULTIES,
  LEVELS,
  PROCEDURAL_COURSE_COUNT,
  PROC_SPEED_SCALE,
  ROUTES,
  TIME_OF_DAY,
  WIND_LEVELS,
  VALLEY_HALF_W,
  buildLevel,
  clearOfSinkZone,
  createThermalAt,
  getWindAt,
  isOverWater,
  isPointOverWater,
  pickBestRealThermalSpot,
  sampleTerrainHeight,
  scoreRealThermalSpot,
  seedHazardsAndThermals,
} from './world.js';
import {
  createRacer3D,
  getAirspeed,
  getWingSpecs,
  updateRacer3D,
} from './physics.js';
import { PILOT_SKILLS, createPilot3D, updatePilot3D } from './pilot3d.js';
import { getWingCatalog } from './gliders.js';
import { loadRealSite, getCachedRealSite } from './realsite.js';
import { gamepadManager } from './gamepad.js';
import { Renderer3D } from './renderer3d.js';
import { FlightHud, formatTime } from './hud.js';

// DOM Elements
const glCanvas = document.getElementById('gl-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const overlayCard = document.getElementById('overlay-card');
const overlayTitle = document.getElementById('overlay-title');
const overlayBody = document.getElementById('overlay-body');
const btnStart = document.getElementById('btn-start');
const btnPause = document.getElementById('btn-pause');
const btnMenu = document.getElementById('btn-menu');
const btnWing = document.getElementById('btn-wing');
const btnCam = document.getElementById('btn-cam');
const btnMap = document.getElementById('btn-map');
const btnUnits = document.getElementById('btn-units');
const btnSpeed = document.getElementById('btn-speed');
const btnTouchMode = document.getElementById('btn-touch-mode');
const btnFull = document.getElementById('btn-full');
const btnSound = document.getElementById('btn-sound');
const btnGuide = document.getElementById('btn-guide');
const srStatus = document.getElementById('sr-status');

const touchControlsEl = document.getElementById('touch-controls');
const touchStickZone = document.getElementById('touch-stick-zone');
const touchStickBase = document.getElementById('touch-stick-base');
const touchStickKnob = document.getElementById('touch-stick-knob');
const touchTrim = document.getElementById('touch-trim');
const touchAction = document.getElementById('touch-action');

const mobileBtnPause = document.getElementById('mobile-btn-pause');
const mobileBtnCam = document.getElementById('mobile-btn-cam');
const mobileBtnMenu = document.getElementById('mobile-btn-menu');
const mobileDrawer = document.getElementById('mobile-drawer');
const mobCloseX = document.getElementById('mob-close-x');
const mobCam = document.getElementById('mob-cam');
const mobTouch = document.getElementById('mob-touch');
const mobMap = document.getElementById('mob-map');
const mobUnits = document.getElementById('mob-units');
const mobSpeed = document.getElementById('mob-speed');
const mobWing = document.getElementById('mob-wing');
const mobSound = document.getElementById('mob-sound');
const mobGuide = document.getElementById('mob-guide');
const mobRestart = document.getElementById('mob-restart');
const mobMainMenu = document.getElementById('mob-main-menu');
const mobResume = document.getElementById('mob-resume');

const netDialog = document.getElementById('net-dialog');
const btnNetCloseX = document.getElementById('btn-net-close-x');
const netStepRole = document.getElementById('net-step-role');
const netStepHost = document.getElementById('net-step-host');
const netStepGuest = document.getElementById('net-step-guest');
const btnNetChooseHost = document.getElementById('btn-net-choose-host');
const btnNetChooseJoin = document.getElementById('btn-net-choose-join');
const btnNetCancel = document.getElementById('btn-net-cancel');
const netRoomCodeEl = document.getElementById('net-room-code');
const btnNetCopy = document.getElementById('btn-net-copy');
const netHostSettings = document.getElementById('net-host-settings');
const netHostStatus = document.getElementById('net-host-status');
const btnNetHostBack = document.getElementById('btn-net-host-back');
const btnNetHostCancel = document.getElementById('btn-net-host-cancel');
const netCodeInput = document.getElementById('net-code-input');
const btnNetJoin = document.getElementById('btn-net-join');
const netGuestSettings = document.getElementById('net-guest-settings');
const netGuestStatus = document.getElementById('net-guest-status');
const btnNetGuestBack = document.getElementById('btn-net-guest-back');
const btnNetGuestCancel = document.getElementById('btn-net-guest-cancel');
let activeNetStep = 'role';

const guideDialog = document.getElementById('guide-dialog');
const btnGuideClose = document.getElementById('btn-guide-close');
const btnGuideCloseTop = document.getElementById('btn-guide-close-top');

// Persistent preferences
const WING_KEY = 'hangglider3d_wing';
const UNITS_KEY = 'hangglider3d_units';
const CONTROLS_KEY = 'hangglider3d_controls';
const INVERTED_KEY = 'hangglider3d_inverted';
const DIFF_KEY = 'hangglider3d_diff';
const WIND_KEY = 'hangglider3d_wind';
const TIME_KEY = 'hangglider3d_time';
const VARIO_KEY = 'hangglider3d_vario';
const TOUCH_SIDE_KEY = 'hangglider3d_stick_side';

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, val) {
  try {
    localStorage.setItem(key, String(val));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

function readIndexStorage(key, maxLen, fallback) {
  const raw = readStorage(key);
  if (raw === null) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n >= 0 && n < maxLen ? n : fallback;
}

const GAME_MODES = [
  { id: '1p_time', label: '1P ELAPSED TIME' },
  { id: '1p_pilot', label: '1P VS COMPUTER' },
  { id: 'net_2p', label: 'NETWORK 2P RACE' },
  { id: '2p_turn', label: '2P TURN MATCH-UP' },
];

// Core Engines
const renderer3d = new Renderer3D(glCanvas);
const hud = new FlightHud(hudCanvas);

window.addEventListener('resize', () => {
  renderer3d.resize();
  hud.resize();
});

// Input state
const keys = { left: false, right: false, up: false, down: false, glanceL: false, glanceR: false, glanceU: false, glanceD: false };
let pointerDragging = false;
let dragPointerId = null;
let dragStartX = 0;
let dragStartY = 0;
let dragYaw = 0;
let dragPitch = 0;
let stickPointerId = null;
let stickOriginX = 0;
let stickOriginY = 0;
let touchStickX = 0; // -1 (left) .. +1 (right)
let touchStickY = 0; // -1 (up) .. +1 (down)
let gpState = null;

gamepadManager.onConnect = (name) => {
  const short = name.split('(')[0].trim().slice(0, 24) || 'CONTROLLER';
  showBanner(`GAMEPAD CONNECTED: ${short.toUpperCase()}`, 2.6);
  gamepadManager.pulseRumble(0.25, 0.25, 110);
};
gamepadManager.onDisconnect = () => {
  showBanner('GAMEPAD DISCONNECTED', 2.0);
};

// Game State
let state = 'title'; // 'title' | 'playing' | 'paused' | 'turn_handoff' | 'flight_summary' | 'level_clear' | 'game_over' | 'victory'
let selectedModeIdx = 0;
let menuFocusIdx = 0;
let gameMode = GAME_MODES[0].id;
const SIM_SPEEDS = [1, 1.25, 1.5, 2, 3];
let simSpeedIdx = 0;

function getSimSpeed() {
  if (gameMode === 'net_2p') return 1;
  return SIM_SPEEDS[simSpeedIdx % SIM_SPEEDS.length];
}
const SERIES_OPTIONS = [
  { id: 'single', label: 'SINGLE', count: 1 },
  { id: '3race', label: '3-RACE', count: 3 },
  { id: '4race', label: '4-RACE', count: 4 },
  { id: '5race', label: '5-RACE', count: 5 },
  { id: 'endless', label: 'ENDLESS', count: Infinity },
];

let selectedDiffIdx = readIndexStorage(DIFF_KEY, DIFFICULTIES.length, 1);
let selectedWindIdx = readIndexStorage(WIND_KEY, WIND_LEVELS.length, 1); // 0: LIGHT, 1: MODERATE, 2: STRONG
let selectedTimeIdx = readIndexStorage(TIME_KEY, TIME_OF_DAY.length, 0); // 0: MIDDAY, 1: GOLDEN HOUR
let selectedCourseIdx = 0;
let selectedRouteIdx = 0; // 0: OUT & RETURN, 1: OUT TO GOAL, 2: FREE FLIGHT
let selectedPilotIdx = 1; // 0: CLUB, 1: SPORT, 2: COMP
let selectedSeriesIdx = 1; // Defaults to 3-RACE when first course is selected
let currentRandomSeed = Math.floor(Math.random() * 1e9);
let varioMode = readStorage(VARIO_KEY) === 'true';
let wingId = readStorage(WING_KEY) || 'hang';
let speedUnits = readStorage(UNITS_KEY) === 'kmh' ? 'kmh' : 'mph';

function getSelectedWing() {
  const catalog = getWingCatalog();
  return catalog.find((w) => w.id === wingId) || catalog[0];
}

function applyWingToRacer(racer, wingEntry) {
  const w = wingEntry || getSelectedWing();
  racer.wing = w.baseWing;
  racer.wingSpecs = w.specs;
  racer.wingColors = w.colors;
  racer.wingLabel = w.label;
}
let controlMode = readStorage(CONTROLS_KEY) === 'set' ? 'set' : 'classic';
// Default to inverted pitch (Up = Dive, Down = Flare)
let invertedPitch = readStorage(INVERTED_KEY) !== 'false';
let touchStickSide = readStorage(TOUCH_SIDE_KEY) === 'left' ? 'left' : 'right';
let showMiniMap = true;

let levelIndex = 0;
let level = buildLevel(
  0,
  DIFFICULTIES[selectedDiffIdx],
  COURSES[0],
  null,
  null,
  WIND_LEVELS[selectedWindIdx],
  TIME_OF_DAY[selectedTimeIdx]
);
seedHazardsAndThermals(level, 0, DIFFICULTIES[selectedDiffIdx]);
renderer3d.buildWorld(level);

const glider = createRacer3D(0);
const racer2 = createRacer3D(8);

let lives = 3;
let elapsed = 0;
let elapsedTime = 0;
let stateTimer = 0;
let thermalSpawnTimer = 2.5;
let varioBeepTimer = 0;
let staticBeepTimer = 0;
let lightningFlash = 0;
let bannerMsg = '';
let bannerTimer = 0;
let netSyncTimer = 0;

// Summary & 2P Turn / Network Match state
let summaryTitle = '';
let summaryReason = '';
let summaryTone = 'accent';
let turnPlayer = 1;
let p1TurnTime = null;
let p2TurnTime = null;
let p1TurnDist = 0;
let p2TurnDist = 0;
let matchWinnerText = '';
let raceWinner = 0;
let matchWins = [0, 0]; // [host/P1 wins, guest/P2 wins] across a series
let netResult = null; // Unified Network 2P result packet
let pausedBy = null; // null | 'host' | 'guest' in Network 2P

function isNetGuest() {
  return gameMode === 'net_2p' && netManager.role === 'guest' && netManager.isConnected();
}

function isPausedByOpponent() {
  return (
    gameMode === 'net_2p' &&
    netManager.isConnected() &&
    pausedBy !== null &&
    pausedBy !== netManager.role
  );
}

function formatNetResultForLocal(res) {
  const myNum = netManager.role === 'guest' ? 2 : 1;
  const oppNum = myNum === 1 ? 2 : 1;
  const byDist = res.finishTime == null;
  let title = 'TIE MATCH!';
  let tone = 'accent';
  if (res.winner === myNum) {
    title = byDist ? 'YOU WIN BY DISTANCE!' : 'YOU WIN!';
    tone = 'good';
  } else if (res.winner === oppNum) {
    title = byDist ? 'YOU LOSE BY DISTANCE' : 'YOU LOSE!';
    tone = 'warn';
  }
  const myDist = myNum === 1 ? res.p1Dist : res.p2Dist;
  const oppDist = myNum === 1 ? res.p2Dist : res.p1Dist;
  const myWins = Array.isArray(res.wins) ? res.wins[myNum - 1] : matchWins[myNum - 1];
  const oppWins = Array.isArray(res.wins) ? res.wins[oppNum - 1] : matchWins[oppNum - 1];
  const note = byDist
    ? `YOU: ${formatDistance(myDist)} · OPPONENT: ${formatDistance(oppDist)}`
    : res.winner === myNum
      ? `YOU FINISHED IN ${formatTime(res.finishTime)}`
      : `OPPONENT FINISHED IN ${formatTime(res.finishTime)}`;
  return { title, tone, note, myWins, oppWins, byDist };
}

function getDifficulty() {
  return DIFFICULTIES[selectedDiffIdx % DIFFICULTIES.length];
}

function getWindLevel() {
  return WIND_LEVELS[selectedWindIdx % WIND_LEVELS.length];
}

function getTimeOfDay() {
  return TIME_OF_DAY[selectedTimeIdx % TIME_OF_DAY.length];
}

function getCourse() {
  return COURSES[selectedCourseIdx % COURSES.length];
}

function getSeriesOptionsForCourse(courseIdx = selectedCourseIdx) {
  const idx = courseIdx % COURSES.length;
  // Option 1: Series championship is exclusively on Course 1 (Alpine Ridge)
  if (idx === 0) return SERIES_OPTIONS; // SINGLE, 3-RACE, 4-RACE, 5-RACE, ENDLESS
  return [SERIES_OPTIONS[0]]; // All other courses: SINGLE only
}

function getActiveSeries() {
  const opts = getSeriesOptionsForCourse(selectedCourseIdx);
  if (opts.length === 1) return opts[0];
  const desired = SERIES_OPTIONS[selectedSeriesIdx % SERIES_OPTIONS.length];
  return opts.find((o) => o.id === desired.id) || opts[0];
}

function isActiveSeries() {
  return getActiveSeries().count > 1;
}

function resolveStageSpec(stageIdx) {
  const series = getActiveSeries();
  const baseCourse = getCourse();
  if (series.count <= 1) {
    return {
      course: baseCourse,
      stageLevelIndex: 0,
      routeId: getRoute().id,
      singleCourse: true,
      seriesTotal: 1,
    };
  }
  // Multi-course progression starting from Course 1:
  // Races 1-5 step through all 5 procedural courses (easiest -> hardest); Race 6+ (Endless) spawns fresh random courses!
  if (stageIdx < PROCEDURAL_COURSE_COUNT) {
    const stageCourse = COURSES[stageIdx];
    const stageRouteId =
      stageIdx === 0 || getRoute().id === 'free'
        ? getRoute().id
        : stageCourse.def?.oneWay
          ? 'one_way'
          : 'out_back';
    return {
      course: stageCourse,
      stageLevelIndex: 0,
      routeId: stageRouteId,
      singleCourse: false,
      seriesTotal: series.count,
    };
  }
  const randomCourse = COURSES.find((c) => c.isRandom) || COURSES[0];
  return {
    course: randomCourse,
    stageLevelIndex: stageIdx,
    routeId: getRoute().id === 'free' ? 'free' : null,
    singleCourse: false,
    seriesTotal: series.count,
  };
}

function getAvailableRoutes() {
  const isReal = Boolean(getCourse().realSiteId);
  return ROUTES.filter((r) => !r.realOnly || isReal);
}

function getRoute() {
  const avail = getAvailableRoutes();
  return avail[selectedRouteIdx % avail.length];
}

function syncDefaultRouteForCourse() {
  const c = getCourse();
  const avail = getAvailableRoutes();
  if (getRoute().id !== 'free') {
    const defId = c.def?.oneWay ? 'one_way' : 'out_back';
    const idx = avail.findIndex((r) => r.id === defId);
    selectedRouteIdx = idx >= 0 ? idx : 0;
  } else {
    selectedRouteIdx = avail.findIndex((r) => r.id === 'free');
  }
}

function getPilotSkill() {
  return PILOT_SKILLS[selectedPilotIdx % PILOT_SKILLS.length];
}

function getLocalRacer() {
  return gameMode === 'net_2p' && netManager.role === 'guest' ? racer2 : glider;
}

function getRemoteRacer() {
  return gameMode === 'net_2p' && netManager.role === 'guest' ? glider : racer2;
}

function announce(msg) {
  if (srStatus) srStatus.textContent = msg;
}

function showBanner(msg, duration = 2.4) {
  bannerMsg = msg;
  bannerTimer = duration;
}

// Toolbar UI sync
function syncToolbar() {
  const selWing = getSelectedWing();
  btnWing.setAttribute('aria-pressed', String(selWing.id !== 'hang'));
  btnWing.textContent = `WING: ${selWing.label}`;

  btnCam.setAttribute('aria-pressed', String(renderer3d.cameraMode === 'chase'));
  btnCam.textContent = renderer3d.cameraMode === 'chase' ? 'CAM: CHASE' : 'CAM: FPV';

  if (btnMap) {
    btnMap.setAttribute('aria-pressed', String(showMiniMap));
    btnMap.textContent = showMiniMap ? 'MAP: ON' : 'MAP: OFF';
  }

  btnUnits.textContent = speedUnits === 'kmh' ? 'KM/H' : 'MPH';

  if (btnSpeed) {
    const spd = getSimSpeed();
    btnSpeed.setAttribute('aria-pressed', String(spd !== 1));
    btnSpeed.textContent = `SPD: ${spd}x`;
  }

  if (btnTouchMode) {
    const isLeft = touchStickSide === 'left';
    btnTouchMode.setAttribute('aria-pressed', String(isLeft));
    btnTouchMode.textContent = isLeft ? 'STICK: LEFT' : 'STICK: RIGHT';
  }
  if (touchControlsEl) {
    touchControlsEl.classList.toggle('stick-right', touchStickSide === 'right');
    touchControlsEl.classList.toggle('stick-left', touchStickSide === 'left');
  }
  if (touchTrim) {
    touchTrim.hidden = controlMode !== 'set';
  }

  if (btnFull) {
    const isStandalonePwa =
      window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)')?.matches ||
      window.navigator.standalone === true;
    const canFullscreen =
      typeof document.documentElement.requestFullscreen === 'function' ||
      typeof document.documentElement.webkitRequestFullscreen === 'function';
    if (isStandalonePwa || !canFullscreen) {
      btnFull.hidden = true;
    } else {
      btnFull.hidden = false;
      const isFull = Boolean(document.fullscreenElement);
      btnFull.setAttribute('aria-pressed', String(isFull));
      btnFull.textContent = isFull ? 'EXIT FULL' : 'FULL SCREEN';
    }
  }

  btnSound.setAttribute('aria-pressed', String(sidAudio.muted));
  btnSound.textContent = sidAudio.muted ? 'SOUND: OFF' : 'SOUND: ON';

  // Sync mobile Quick Options Drawer labels & pressed states
  if (mobCam) {
    mobCam.setAttribute('aria-pressed', String(renderer3d.cameraMode === 'chase'));
    mobCam.textContent = renderer3d.cameraMode === 'chase' ? 'CAM: CHASE' : 'CAM: FPV';
  }
  if (mobTouch) {
    const isLeft = touchStickSide === 'left';
    mobTouch.setAttribute('aria-pressed', String(isLeft));
    mobTouch.textContent = isLeft ? 'STICK: LEFT' : 'STICK: RIGHT';
  }
  if (mobMap) {
    mobMap.setAttribute('aria-pressed', String(showMiniMap));
    mobMap.textContent = showMiniMap ? 'MAP: ON' : 'MAP: OFF';
  }
  if (mobUnits) {
    mobUnits.textContent = speedUnits === 'kmh' ? 'UNITS: KM/H' : 'UNITS: MPH';
  }
  if (mobSpeed) {
    const spd = getSimSpeed();
    mobSpeed.setAttribute('aria-pressed', String(spd !== 1));
    mobSpeed.textContent = `SPD: ${spd}x`;
  }
  if (mobWing) {
    const selWing = getSelectedWing();
    mobWing.setAttribute('aria-pressed', String(selWing.id !== 'hang'));
    mobWing.textContent = `WING: ${selWing.shortLabel}`;
  }
  if (mobSound) {
    mobSound.setAttribute('aria-pressed', String(sidAudio.muted));
    mobSound.textContent = sidAudio.muted ? 'SOUND: OFF' : 'SOUND: ON';
  }
}
syncToolbar();

async function toggleFullScreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else if (document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // Fullscreen may be blocked by browser policy
  }
  syncToolbar();
  renderer3d.resize();
  hud.resize();
  glCanvas.focus();
}

document.addEventListener('fullscreenchange', () => {
  syncToolbar();
  renderer3d.resize();
  hud.resize();
});

function toggleWingType(dir = 1) {
  const catalog = getWingCatalog();
  const idx = Math.max(0, catalog.findIndex((w) => w.id === wingId));
  const next = catalog[(idx + (dir >= 0 ? 1 : -1) + catalog.length) % catalog.length];
  wingId = next.id;
  try {
    localStorage.setItem(WING_KEY, wingId);
  } catch {
    // ignore
  }
  const lr = getLocalRacer();
  if (state === 'playing' && lr.state === 'ready') {
    applyWingToRacer(lr, next);
  } else if (state === 'playing' || state === 'paused') {
    showBanner(`NEXT LAUNCH: ${next.label}`, 2.0);
  }
  syncToolbar();
  glCanvas.focus();
}

window.addEventListener('storage', () => {
  syncToolbar();
  if (state === 'title') renderOverlay();
});

function toggleCameraMode() {
  renderer3d.cameraMode = renderer3d.cameraMode === 'fpv' ? 'chase' : 'fpv';
  syncToolbar();
  showBanner(renderer3d.cameraMode === 'fpv' ? 'FIRST-PERSON VIEW' : 'CHASE CAMERA', 1.5);
  glCanvas.focus();
}

function toggleMiniMap() {
  showMiniMap = !showMiniMap;
  syncToolbar();
  glCanvas.focus();
}

function toggleSpeedUnits() {
  speedUnits = speedUnits === 'kmh' ? 'mph' : 'kmh';
  try {
    localStorage.setItem(UNITS_KEY, speedUnits);
  } catch {
    // ignore
  }
  syncToolbar();
  glCanvas.focus();
}

function cycleSimSpeed() {
  if (gameMode === 'net_2p') {
    showBanner('SPEED LOCKED AT 1x IN 2P NETWORK', 1.8);
    return;
  }
  simSpeedIdx = (simSpeedIdx + 1) % SIM_SPEEDS.length;
  const spd = getSimSpeed();
  syncToolbar();
  if (state === 'playing') showBanner(`SIM SPEED: ${spd}x`, 1.4);
  glCanvas.focus();
}

function toggleControlMode() {
  controlMode = controlMode === 'set' ? 'classic' : 'set';
  try {
    localStorage.setItem(CONTROLS_KEY, controlMode);
  } catch {
    // ignore
  }
  syncToolbar();
}

function toggleTouchControlMode() {
  touchStickSide = touchStickSide === 'right' ? 'left' : 'right';
  writeStorage(TOUCH_SIDE_KEY, touchStickSide);
  resetTouchStick();
  syncToolbar();
  showBanner(touchStickSide === 'right' ? 'JOYSTICK: RIGHT SIDE' : 'JOYSTICK: LEFT SIDE', 1.6);
  glCanvas.focus();
}

function toggleInvertedPitch() {
  invertedPitch = !invertedPitch;
  try {
    localStorage.setItem(INVERTED_KEY, String(invertedPitch));
  } catch {
    // ignore
  }
  syncPitchLegend();
}

function syncPitchLegend() {
  const legendPitch = document.getElementById('legend-pitch');
  if (legendPitch) {
    legendPitch.innerHTML = invertedPitch
      ? '<kbd>↑</kbd><kbd>↓</kbd> Dive / Flare'
      : '<kbd>↑</kbd><kbd>↓</kbd> Flare / Dive';
  }
}
syncPitchLegend();

function toggleMute() {
  sidAudio.setMuted(!sidAudio.muted);
  if (!sidAudio.muted && state === 'title') {
    sidAudio.startTitleMusic();
  }
  syncToolbar();
  glCanvas.focus();
}

// Two-column Main Menu with fixed slots (inactive rows stay in place & dimmed to prevent layout shift)
function getTitleMenuItems() {
  const activeMode = GAME_MODES[selectedModeIdx % GAME_MODES.length];
  const course = getCourse();
  const isVsComputer = activeMode.id === '1p_pilot';
  const seriesOpts = getSeriesOptionsForCourse(selectedCourseIdx);
  const canPickSeries = seriesOpts.length > 1;
  const activeSeries = getActiveSeries();

  return [
    // Left column: Flight Setup
    {
      col: 'left',
      label: 'MODE',
      val: activeMode.label,
      onChange: (dir) => {
        selectedModeIdx = (selectedModeIdx + dir + GAME_MODES.length) % GAME_MODES.length;
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'left',
      label: 'COURSE',
      val: course.label,
      badge: course.difficultyBadge || null,
      onChange: (dir) => {
        selectedCourseIdx = (selectedCourseIdx + dir + COURSES.length) % COURSES.length;
        if (getCourse().isRandom) currentRandomSeed = Math.floor(Math.random() * 1e9);
        syncDefaultRouteForCourse();
        sidAudio.playTurn();
        scheduleCoursePreview();
        renderOverlay();
      },
    },
    {
      col: 'left',
      label: 'ROUTE',
      val: getRoute().label,
      onChange: (dir) => {
        const avail = getAvailableRoutes();
        selectedRouteIdx = (selectedRouteIdx + dir + avail.length) % avail.length;
        sidAudio.playTurn();
        scheduleCoursePreview();
        renderOverlay();
      },
    },
    {
      col: 'left',
      label: 'COMPUTER PILOT',
      val: isVsComputer ? getPilotSkill().label : '—',
      disabled: !isVsComputer,
      onChange: (dir) => {
        if (!isVsComputer) return;
        selectedPilotIdx = (selectedPilotIdx + dir + PILOT_SKILLS.length) % PILOT_SKILLS.length;
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'left',
      label: 'SERIES',
      val: activeSeries.label,
      disabled: !canPickSeries,
      onChange: (dir) => {
        if (!canPickSeries) return;
        const curPos = Math.max(0, seriesOpts.findIndex((o) => o.id === activeSeries.id));
        const nextOpt = seriesOpts[(curPos + dir + seriesOpts.length) % seriesOpts.length];
        selectedSeriesIdx = SERIES_OPTIONS.findIndex((o) => o.id === nextOpt.id);
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    // Right column: Conditions & Controls
    {
      col: 'right',
      label: 'DIFFICULTY',
      val: getDifficulty().label,
      onChange: (dir) => {
        selectedDiffIdx = (selectedDiffIdx + dir + DIFFICULTIES.length) % DIFFICULTIES.length;
        writeStorage(DIFF_KEY, selectedDiffIdx);
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'right',
      label: 'WIND',
      val: getWindLevel().label,
      onChange: (dir) => {
        selectedWindIdx = (selectedWindIdx + dir + WIND_LEVELS.length) % WIND_LEVELS.length;
        writeStorage(WIND_KEY, selectedWindIdx);
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'right',
      label: 'TIME',
      val: getTimeOfDay().label,
      onChange: (dir) => {
        selectedTimeIdx = (selectedTimeIdx + dir + TIME_OF_DAY.length) % TIME_OF_DAY.length;
        writeStorage(TIME_KEY, selectedTimeIdx);
        sidAudio.playTurn();
        previewSelectedCourse();
        renderOverlay();
      },
    },
    {
      col: 'right',
      label: 'VARIO MODE',
      val: varioMode ? 'ON (AUDIO)' : 'OFF',
      onChange: () => {
        varioMode = !varioMode;
        writeStorage(VARIO_KEY, varioMode);
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'right',
      label: 'WING',
      val: getSelectedWing().label,
      onChange: (dir = 1) => {
        toggleWingType(dir);
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'right',
      label: 'CONTROLS',
      val: controlMode === 'set' ? 'SET SPEED' : 'CLASSIC',
      onChange: () => {
        toggleControlMode();
        sidAudio.playTurn();
        renderOverlay();
      },
    },
    {
      col: 'right',
      label: 'PITCH',
      val: invertedPitch ? 'INVERTED (↑ DIVE)' : 'STANDARD (↓ DIVE)',
      onChange: () => {
        toggleInvertedPitch();
        sidAudio.playTurn();
        renderOverlay();
      },
    },
  ];
}

function stepMenuFocus(items, dir) {
  const len = items.length;
  for (let i = 1; i <= len; i++) {
    const next = (menuFocusIdx + dir * i + len) % len;
    if (!items[next].disabled) {
      menuFocusIdx = next;
      return;
    }
  }
}

// Overlay Rendering (Title Menu, Pause, Summary, Course Clear, Victory, Game Over)
function renderOverlay() {
  if (state === 'playing') {
    overlayCard.classList.add('is-hidden');
    overlayCard.classList.remove('is-menu');
    return;
  }

  overlayCard.classList.remove('is-hidden');
  overlayCard.classList.toggle('is-menu', state === 'title');
  const placeAtBottom =
    state === 'flight_summary' ||
    state === 'level_clear' ||
    state === 'turn_handoff' ||
    state === 'game_over' ||
    state === 'victory';
  overlayCard.classList.toggle('is-bottom', placeAtBottom);
  overlayBody.innerHTML = '';

  if (state === 'title') {
    overlayTitle.textContent = 'XC SKY RACE 3D';
    const items = getTitleMenuItems();
    if (menuFocusIdx >= items.length) menuFocusIdx = 0;

    const grid = document.createElement('div');
    grid.className = 'menu-grid';

    const leftCol = document.createElement('div');
    leftCol.className = 'menu-col';
    const leftTitle = document.createElement('div');
    leftTitle.className = 'menu-col-title';
    leftTitle.textContent = 'FLIGHT SETUP';
    leftCol.appendChild(leftTitle);

    const rightCol = document.createElement('div');
    rightCol.className = 'menu-col';
    const rightTitle = document.createElement('div');
    rightTitle.className = 'menu-col-title';
    rightTitle.textContent = 'CONDITIONS & CONTROLS';
    rightCol.appendChild(rightTitle);

    items.forEach((row, idx) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.disabled = Boolean(row.disabled);
      el.className = `menu-row${idx === menuFocusIdx && !row.disabled ? ' is-focused' : ''}${row.disabled ? ' is-disabled' : ''}`;
      const badgeHtml = row.badge
        ? `<span class="diff-badge tone-${row.badge.tone}">${row.badge.label}</span>`
        : '';
      el.innerHTML = `<span>${row.label}</span><span class="row-val">${row.val}${badgeHtml}</span>`;
      el.addEventListener('click', () => {
        if (row.disabled) return;
        sidAudio.ensureContext();
        menuFocusIdx = idx;
        if (row.onChange) row.onChange(1);
      });
      if (row.col === 'left') leftCol.appendChild(el);
      else rightCol.appendChild(el);
    });

    grid.appendChild(leftCol);
    grid.appendChild(rightCol);
    overlayBody.appendChild(grid);

    const ctaRow = document.createElement('div');
    ctaRow.className = 'menu-cta-row';

    const cta = document.createElement('button');
    cta.type = 'button';
    cta.className = 'overlay-cta';
    const curMode = GAME_MODES[selectedModeIdx % GAME_MODES.length].id;
    cta.textContent = curMode === 'net_2p' ? 'HOST / JOIN 2P RACE' : 'START FLIGHT (SPACE / ENTER)';
    cta.addEventListener('click', startNewGame);
    ctaRow.appendChild(cta);

    const shopLink = document.createElement('a');
    shopLink.className = 'toolbar-link menu-workshop-btn';
    shopLink.href = './workshop.html';
    shopLink.textContent = 'GLIDER WORKSHOP';
    ctaRow.appendChild(shopLink);

    overlayBody.appendChild(ctaRow);

    const hint = document.createElement('div');
    hint.className = 'overlay-hint';
    hint.textContent = '↑/↓ SELECT · ←/→ CHANGE · SPACE LAUNCH · TAB MAP · ? PILOT GUIDE · v59';
    overlayBody.appendChild(hint);
  } else if (state === 'paused') {
    if (isPausedByOpponent()) {
      overlayTitle.textContent = 'PAUSED BY OPPONENT';
      addStat('WAITING FOR OPPONENT TO RESUME...', 'accent');
    } else {
      overlayTitle.textContent = 'PAUSED';
      addStat('FLIGHT PAUSED', 'accent');
      addCta('RESUME (SPACE)', togglePause);
    }
  } else if (state === 'confirm_menu') {
    overlayTitle.textContent = 'RETURN TO MAIN MENU?';
    addStat('Your current flight will end.', 'warn');
    addCta('KEEP FLYING (ESC)', cancelReturnToMenu);
    const leaveBtn = document.createElement('button');
    leaveBtn.type = 'button';
    leaveBtn.className = 'menu-row';
    leaveBtn.style.justifyContent = 'center';
    leaveBtn.style.marginTop = '4px';
    leaveBtn.textContent = 'YES, RETURN TO MENU (ENTER)';
    leaveBtn.addEventListener('click', returnToMenu);
    overlayBody.appendChild(leaveBtn);
  } else if (state === 'confirm_restart') {
    overlayTitle.textContent = 'RESTART FLIGHT?';
    addStat('Your current flight will end.', 'warn');
    addCta('KEEP FLYING (ESC)', cancelReturnToMenu);
    const restartBtn = document.createElement('button');
    restartBtn.type = 'button';
    restartBtn.className = 'menu-row';
    restartBtn.style.justifyContent = 'center';
    restartBtn.style.marginTop = '4px';
    restartBtn.textContent = 'YES, RESTART (ENTER)';
    restartBtn.addEventListener('click', startNewGame);
    overlayBody.appendChild(restartBtn);
  } else if (state === 'turn_handoff') {
    overlayTitle.textContent = 'PLAYER 1 DONE';
    addStat(summaryReason, 'accent');
    addStat(`P1 ELAPSED TIME: ${formatTime(p1TurnTime)}`, 'good');
    addStat('PLAYER 2 READY ON LAUNCH CLIFF');
    addCta('START PLAYER 2 TURN (SPACE)', beginPlayer2Turn);
  } else if (state === 'flight_summary') {
    overlayTitle.textContent = summaryTitle;
    addStat(summaryReason, summaryTone);
    const lr = getLocalRacer();
    if (lr.landingReport?.detail) addStat(lr.landingReport.detail, 'good');
    addStat(`ELAPSED TIME: ${formatTime(elapsedTime)}`, 'accent');
    addStat(`MAX OUTBOUND: ${formatDistance(lr.maxReachDist)}`, 'good');
    const isGuest = gameMode === 'net_2p' && netManager.role === 'guest';
    if (isGuest) {
      addStat('WAITING FOR HOST...', 'accent');
    } else if (level.freeFlight) {
      addCta('FLY AGAIN (SPACE)', continueAfterSummary);
    } else if (lives <= 0 || gameMode === 'net_2p') {
      addCta('FLY AGAIN (SPACE)', startNewGame);
    } else {
      addCta(`RELAUNCH (${lives} ${lives === 1 ? 'GLIDER' : 'GLIDERS'} LEFT)`, continueAfterSummary);
    }
  } else if (state === 'level_clear') {
    const activeSeries = getActiveSeries();
    const seriesTotal = level.seriesTotal || activeSeries.count;
    const isSeries = !level.singleCourse;
    const finishingSeries = isSeries && Number.isFinite(seriesTotal) && levelIndex + 1 >= seriesTotal;
    const nextSpec = isSeries && !finishingSeries ? resolveStageSpec(levelIndex + 1) : null;
    const nextName = nextSpec
      ? nextSpec.course.id === 'race'
        ? LEVELS[nextSpec.stageLevelIndex % LEVELS.length].name
        : nextSpec.course.label
      : '';

    if (gameMode === 'net_2p') {
      const view = netResult
        ? formatNetResultForLocal(netResult)
        : { title: matchWinnerText || 'RACE COMPLETE', tone: 'accent', note: summaryReason, myWins: matchWins[0], oppWins: matchWins[1], byDist: false };
      overlayTitle.textContent = view.title;
      addStat(view.note, view.tone);
      if (!view.byDist) {
        addStat(`ELAPSED TIME: ${formatTime(elapsedTime)}`, 'good');
      }
      addStat(`SERIES SCORE: YOU ${view.myWins} — OPPONENT ${view.oppWins}`, 'accent');
      if (isNetGuest()) {
        addStat('WAITING FOR HOST...', 'accent');
      } else if (!isSeries) {
        addCta('RACE AGAIN (SPACE)', startNewGame);
      } else {
        addStat(
          finishingSeries
            ? `FINISHING ${activeSeries.label} SERIES...`
            : `NEXT RACE ${level.id + 1}: ${nextName} (AUTO IN 8S)`,
          'accent'
        );
        addCta('CONTINUE (SPACE)', startNextLevel);
      }
    } else if (gameMode === '1p_pilot') {
      overlayTitle.textContent = matchWinnerText;
      addStat(`ELAPSED TIME: ${formatTime(elapsedTime)}`, 'good');
      if (summaryReason) addStat(summaryReason, 'accent');
      if (!isSeries) {
        addCta('FLY AGAIN (SPACE)', startNewGame);
      } else {
        addStat(
          finishingSeries
            ? `FINISHING ${activeSeries.label} SERIES...`
            : `NEXT RACE ${level.id + 1}: ${nextName} (AUTO IN 8S)`,
          'accent'
        );
        addCta('CONTINUE (SPACE)', startNextLevel);
      }
    } else if (gameMode === '2p_turn') {
      overlayTitle.textContent = matchWinnerText;
      addStat(`P1: ${formatTime(p1TurnTime)} (${formatDistance(p1TurnDist)})`, 'accent');
      addStat(`P2: ${formatTime(p2TurnTime)} (${formatDistance(p2TurnDist)})`, 'good');
      addCta('PLAY AGAIN (SPACE)', startNewGame);
    } else {
      overlayTitle.textContent = !isSeries
        ? `${level.name} COMPLETE!`
        : Number.isFinite(seriesTotal)
          ? `RACE ${level.id} / ${seriesTotal} CLEAR!`
          : `RACE ${level.id} CLEAR!`;
      addStat(`ELAPSED TIME: ${formatTime(glider.finishTime ?? elapsedTime)}`, 'good');
      addStat(summaryReason || 'SAFE LANDING!');
      if (glider.landingReport?.detail) addStat(glider.landingReport.detail, 'good');
      if (!isSeries) {
        addCta('FLY AGAIN (SPACE)', startNewGame);
      } else {
        const nextMsg = finishingSeries
          ? `FINISHING ${activeSeries.label} SERIES...`
          : `NEXT RACE ${level.id + 1}: ${nextName} (AUTO IN 8S)`;
        addStat(nextMsg, 'accent');
        addCta('CONTINUE (SPACE)', startNextLevel);
      }
    }
  } else if (state === 'victory') {
    const activeSeries = getActiveSeries();
    if (gameMode === 'net_2p') {
      const myIdx = netManager.role === 'guest' ? 1 : 0;
      const oppIdx = 1 - myIdx;
      const myW = matchWins[myIdx];
      const oppW = matchWins[oppIdx];
      overlayTitle.textContent =
        myW > oppW ? 'YOU WIN THE SERIES!' : oppW > myW ? 'OPPONENT WINS THE SERIES' : 'SERIES TIED!';
      addStat(`${activeSeries.label} XC SERIES COMPLETE!`, myW >= oppW ? 'good' : 'warn');
      addStat(`FINAL SCORE: YOU ${myW} — OPPONENT ${oppW}`, 'accent');
      if (isNetGuest()) {
        addStat('WAITING FOR HOST...', 'accent');
      } else {
        addCta('RACE AGAIN (SPACE)', startNewGame);
      }
    } else {
      overlayTitle.textContent = 'CHAMPION!';
      addStat(`${activeSeries.label} XC SERIES COMPLETE!`, 'good');
      addStat(`TOTAL TIME: ${formatTime(elapsedTime)}`, 'accent');
      addCta('PLAY AGAIN (SPACE)', startNewGame);
    }
  } else if (state === 'game_over') {
    overlayTitle.textContent = 'GAME OVER';
    addStat(`ELAPSED TIME: ${formatTime(elapsedTime)}`, 'warn');
    addCta('TRY AGAIN (SPACE)', startNewGame);
  }
}

function formatDistance(dist) {
  const m = Math.max(0, dist);
  if (speedUnits === 'mph') {
    const miles = m / 1609.34;
    if (miles >= 0.5) return `${miles.toFixed(2)} MI`;
    return `${Math.round(m * 3.28084)} FT`;
  }
  if (m >= 1000) return `${(m / 1000).toFixed(2)} KM`;
  return `${Math.round(m)} M`;
}

function addStat(text, cls = '') {
  const p = document.createElement('div');
  p.className = `overlay-stat ${cls}`.trim();
  p.textContent = text;
  overlayBody.appendChild(p);
}

function addCta(label, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'overlay-cta';
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  overlayBody.appendChild(btn);
}

function resetRacers() {
  const cliffY = level.cliffY ?? CLIFF_Y;
  const dual = gameMode === 'net_2p' || gameMode === '1p_pilot';
  Object.assign(glider, createRacer3D(dual ? -8 : 0, cliffY, level));
  Object.assign(racer2, createRacer3D(8, cliffY, level));
  const selWing = getSelectedWing();
  applyWingToRacer(glider, selWing);
  applyWingToRacer(racer2, selWing);
  racer2.ai = gameMode === '1p_pilot' ? createPilot3D(selectedPilotIdx) : null;
  raceWinner = 0;
  pausedBy = null;
  if (btnPause) btnPause.disabled = false;
  varioBeepTimer = 0;
  staticBeepTimer = 0;
  lightningFlash = 0;
  bannerTimer = 0;
  dragYaw = 0;
  dragPitch = 0;
  keys.left = keys.right = keys.up = keys.down = keys.glanceL = keys.glanceR = keys.glanceU = keys.glanceD = false;
}

let previewDebounceId = null;

function scheduleCoursePreview() {
  if (previewDebounceId) clearTimeout(previewDebounceId);
  const course = getCourse();
  // Debounce heavy real-site/3D city previews while rapidly cycling menu options
  const delay = course.realSiteId && !getCachedRealSite(course.realSiteId) ? 250 : 60;
  previewDebounceId = setTimeout(() => {
    previewDebounceId = null;
    if (state === 'title') previewSelectedCourse();
  }, delay);
}

async function previewSelectedCourse() {
  const course = getCourse();
  let realSiteData = null;
  if (course.realSiteId) {
    realSiteData = getCachedRealSite(course.realSiteId) || (await loadRealSite(course.realSiteId));
    if (getCourse().id !== course.id || state !== 'title') return;
  }
  level = buildLevel(
    0,
    getDifficulty(),
    course,
    realSiteData,
    getRoute().id,
    getWindLevel(),
    getTimeOfDay(),
    currentRandomSeed
  );
  seedHazardsAndThermals(level, 0, getDifficulty());
  renderer3d.buildWorld(level);
}

async function loadLevelAndRebuild() {
  const spec = resolveStageSpec(levelIndex);
  let realSiteData = null;
  if (spec.course.realSiteId) {
    realSiteData = getCachedRealSite(spec.course.realSiteId) || (await loadRealSite(spec.course.realSiteId));
  }
  level = buildLevel(
    spec.stageLevelIndex,
    getDifficulty(),
    spec.course,
    realSiteData,
    spec.routeId,
    getWindLevel(),
    getTimeOfDay(),
    currentRandomSeed
  );
  level.id = levelIndex + 1;
  level.singleCourse = spec.singleCourse;
  level.seriesTotal = spec.seriesTotal;
  seedHazardsAndThermals(level, spec.stageLevelIndex, getDifficulty());
  renderer3d.buildWorld(level);
  thermalSpawnTimer = 2.5;
  resetRacers();
}

async function startNewGame() {
  sidAudio.ensureContext();
  if (isNetGuest()) return;
  sidAudio.stopTitleMusic();
  gameMode = GAME_MODES[selectedModeIdx % GAME_MODES.length].id;

  if (gameMode === 'net_2p' && !netManager.isConnected()) {
    if (netDialog && !netDialog.open) {
      openNetWizard();
    }
    return;
  }

  if (gameMode !== 'net_2p' && netManager.isConnected()) {
    netManager.cleanup();
  }

  levelIndex = 0;
  lives = 3;
  elapsedTime = 0;
  turnPlayer = 1;
  p1TurnTime = null;
  p2TurnTime = null;
  p1TurnDist = 0;
  p2TurnDist = 0;
  matchWinnerText = '';
  netResult = null;
  matchWins = [0, 0];
  if (getCourse().isRandom) {
    currentRandomSeed = Math.floor(Math.random() * 1e9);
  }

  await loadLevelAndRebuild();
  state = 'playing';
  btnPause.setAttribute('aria-pressed', 'false');
  btnPause.textContent = 'PAUSE';
  renderOverlay();

  if (gameMode === 'net_2p' && netManager.role === 'host') {
    netManager.send({
      t: 'init',
      lvl: levelIndex,
      courseIdx: selectedCourseIdx,
      routeId: getRoute().id,
      windIdx: selectedWindIdx,
      timeIdx: selectedTimeIdx,
      vario: varioMode,
      diffIdx: selectedDiffIdx,
      seriesIdx: selectedSeriesIdx,
      randomSeed: currentRandomSeed,
      levelData: {
        windX: level.windX,
        windZ: level.windZ,
        windSeed: level.windSeed,
        mountains: level.mountains,
        clouds: level.clouds,
        sinkZones: level.sinkZones,
        dustDevils: level.dustDevils,
        thermals: level.thermals,
      },
    });
  }

  announce(`Ready to launch for ${level.name}. Press Space to launch.`);
  glCanvas.focus();
}

let loadingNextLevel = false;

async function startNextLevel() {
  if (loadingNextLevel || isNetGuest()) return;
  levelIndex += 1;
  const targetCount = getActiveSeries().count;
  if (Number.isFinite(targetCount) && levelIndex >= targetCount) {
    state = 'victory';
    stateTimer = 0;
    sidAudio.updateWindRush(0, false);
    if (gameMode === 'net_2p' && netManager.role === 'host') {
      netManager.send({ t: 'victory', wins: [...matchWins] });
    }
    renderOverlay();
    return;
  }

  loadingNextLevel = true;
  try {
    if (levelIndex >= PROCEDURAL_COURSE_COUNT) {
      currentRandomSeed = Math.floor(Math.random() * 1e9);
    }
    await loadLevelAndRebuild();
    state = 'playing';
    renderOverlay();

    if (gameMode === 'net_2p' && netManager.role === 'host') {
      netManager.send({
        t: 'init',
        lvl: levelIndex,
        courseIdx: selectedCourseIdx,
        routeId: getRoute().id,
        windIdx: selectedWindIdx,
        timeIdx: selectedTimeIdx,
        vario: varioMode,
        diffIdx: selectedDiffIdx,
        seriesIdx: selectedSeriesIdx,
        randomSeed: currentRandomSeed,
        levelData: {
          windX: level.windX,
          windZ: level.windZ,
          windSeed: level.windSeed,
          mountains: level.mountains,
          clouds: level.clouds,
          sinkZones: level.sinkZones,
          dustDevils: level.dustDevils,
          thermals: level.thermals,
        },
      });
    }
  } finally {
    loadingNextLevel = false;
  }
}

function launchRacers() {
  if (state !== 'playing' || glider.state !== 'ready') return;
  if (gameMode === 'net_2p' && netManager.role === 'guest') return;

  const isReal = Boolean(level.realSite);
  const isLandmark = Boolean(level.realSite?.meta?.landmark);
  const cliffY = isReal ? level.launchY : level.cliffY ?? CLIFF_Y;
  const lyaw = isReal ? level.launchYaw : 0;
  const fx = -Math.sin(lyaw);
  const fz = -Math.cos(lyaw);
  const fwd = isLandmark ? 28 : 6;

  const selWing = getSelectedWing();
  applyWingToRacer(glider, selWing);
  const wSpec = getWingSpecs(glider);
  const wind = getWindAt(level, isReal ? level.launchZ : CLIFF_Z);

  glider.state = 'flying';
  glider.yaw = lyaw;
  glider.x = (isReal ? level.launchX : 0) + fx * fwd;
  glider.z = (isReal ? level.launchZ : CLIFF_Z) + fz * fwd;
  glider.y = cliffY + (isLandmark ? 4 : 5);
  glider.vx = fx * (wSpec.trimSpeed - 1) + wind.wx;
  glider.vz = fz * (wSpec.trimSpeed - 1) + wind.wz;
  glider.vy = 2.0;

  if (gameMode === 'net_2p' || gameMode === '1p_pilot') {
    const rx = Math.cos(lyaw) * 10;
    const rz = -Math.sin(lyaw) * 10;
    applyWingToRacer(racer2, selWing);
    racer2.state = 'flying';
    racer2.yaw = lyaw;
    racer2.x = glider.x + rx;
    racer2.z = glider.z + rz;
    racer2.y = cliffY + 5;
    racer2.vx = glider.vx;
    racer2.vz = glider.vz;
    racer2.vy = 2.0;
    if (gameMode === 'net_2p' && netManager.role === 'host') {
      netManager.send({ t: 'launch' });
    }
  }

  sidAudio.playTurn();
  const objective = level.freeFlight
    ? 'FREE FLIGHT — EXPLORE THE SKY!'
    : level.triangle
      ? 'FAI TRIANGLE: FLY TO TP1!'
      : level.oneWay
        ? 'RACE TO GOAL!'
        : 'RACE TO THE TURN PYLON!';
  showBanner(gameMode === '2p_turn' ? `PLAYER ${turnPlayer}: ${objective}` : objective, 2.4);
  announce('Launched!');
}

function beginPlayer2Turn() {
  turnPlayer = 2;
  elapsedTime = 0;
  resetRacers();
  state = 'playing';
  renderOverlay();
  glCanvas.focus();
}

function continueAfterSummary() {
  if (gameMode === 'net_2p' && netManager.role === 'guest') return;
  if (lives <= 0 || gameMode === 'net_2p') {
    startNewGame();
    return;
  }
  elapsedTime = 0;
  resetRacers();
  state = 'playing';
  renderOverlay();
  glCanvas.focus();
}

function togglePause() {
  const lr = getLocalRacer();
  const isNet = gameMode === 'net_2p' && netManager.isConnected();
  if (state === 'playing' && lr.state !== 'ready') {
    state = 'paused';
    pausedBy = isNet ? netManager.role : null;
    if (isNet) {
      netManager.send({ t: 'pause', paused: true, by: netManager.role });
    }
    sidAudio.updateWindRush(0, false);
    btnPause.disabled = false;
    btnPause.setAttribute('aria-pressed', 'true');
    btnPause.textContent = 'RESUME';
    renderOverlay();
  } else if (state === 'paused') {
    if (isPausedByOpponent()) {
      showBanner('WAITING FOR OPPONENT TO RESUME', 1.4);
      return;
    }
    state = 'playing';
    pausedBy = null;
    if (isNet) {
      netManager.send({ t: 'pause', paused: false });
    }
    btnPause.disabled = false;
    btnPause.setAttribute('aria-pressed', 'false');
    btnPause.textContent = 'PAUSE';
    renderOverlay();
    glCanvas.focus();
  }
}

let stateBeforeConfirm = 'playing';

function requestRestartGame() {
  if ((state === 'playing' && getLocalRacer().state !== 'ready') || state === 'paused') {
    stateBeforeConfirm = state;
    state = 'confirm_restart';
    sidAudio.updateWindRush(0, false);
    renderOverlay();
  } else {
    startNewGame();
  }
}

function requestReturnToMenu() {
  if (state === 'playing' || state === 'paused') {
    stateBeforeConfirm = state;
    state = 'confirm_menu';
    sidAudio.updateWindRush(0, false);
    renderOverlay();
  } else {
    returnToMenu();
  }
}

function cancelReturnToMenu() {
  if (state !== 'confirm_menu' && state !== 'confirm_restart') return;
  state = stateBeforeConfirm === 'paused' ? 'paused' : 'playing';
  renderOverlay();
  glCanvas.focus();
}

function returnToMenu() {
  if (netManager.isConnected()) netManager.cleanup();
  if (netDialog && netDialog.open) netDialog.close();
  sidAudio.updateWindRush(0, false);
  pausedBy = null;
  btnPause.disabled = false;
  btnPause.setAttribute('aria-pressed', 'false');
  btnPause.textContent = 'PAUSE';
  state = 'title';
  sidAudio.startTitleMusic();
  renderOverlay();
  glCanvas.focus();
}

// Dynamic world updates (clouds, thermals, dust devils)
function updateClouds(dt) {
  for (const c of level.clouds) {
    c.preStrike = false;
    c.x += (c.speedX + level.windX * 0.25) * dt;
    c.z += (c.speedZ + level.windZ * 0.25) * dt;
    const minX = level.bounds ? level.bounds.minX : -VALLEY_HALF_W;
    const maxX = level.bounds ? level.bounds.maxX : VALLEY_HALF_W;
    const minZ = level.bounds ? level.bounds.minZ : level.pylonZ + 30;
    const maxZ = level.bounds ? level.bounds.maxZ : -90;
    if (c.x < minX) {
      c.x = minX;
      c.speedX = Math.abs(c.speedX);
    } else if (c.x > maxX) {
      c.x = maxX;
      c.speedX = -Math.abs(c.speedX);
    }
    if (c.z > maxZ) {
      c.z = maxZ;
      c.speedZ = -Math.abs(c.speedZ);
    } else if (c.z < minZ) {
      c.z = minZ;
      c.speedZ = Math.abs(c.speedZ);
    }

    if (c.isStorm && !isPointOverWater(level, c.x, c.z, 50) && c.darkness < 1) {
      c.darkness = Math.min(1, c.darkness + c.cycleSpeed * 0.4 * dt);
    } else if (isPointOverWater(level, c.x, c.z, 20)) {
      c.maturity = Math.max(0.2, (c.maturity ?? 0.5) - dt * 0.25);
    } else if (!c.isStorm) {
      const baseMat = c.inStreet ? 0.85 : 0.62;
      const amp = c.inStreet ? 0.15 : 0.35;
      c.maturity = baseMat + amp * Math.sin(elapsed * c.cycleSpeed * Math.PI * 2 + c.phase);
    }
  }
}

function playSpatialWhoosh(tx, tz) {
  const lr = getLocalRacer();
  const dx = tx - lr.x;
  const dz = tz - lr.z;
  const dist = Math.hypot(dx, dz);
  const maxDist = level.realSite ? 1800 : 460;
  const distRatio = Math.max(0, 1 - dist / maxDist);
  if (distRatio <= 0.05) return;

  // Project thermal direction onto pilot's local right vector for 3D stereo pan
  const rx = Math.cos(lr.yaw);
  const rz = -Math.sin(lr.yaw);
  const pan = (dx * rx + dz * rz) / Math.max(1, dist);
  sidAudio.playThermalWhoosh(pan, distRatio);
}

function updateThermalsAndHazards(dt) {
  const diff = getDifficulty();
  const maxTh = diff.maxThermals + (level.extraThermals || 0);
  const rate = level.thermalRate || 1;
  thermalSpawnTimer -= dt * rate;
  if (thermalSpawnTimer <= 0 && level.thermals.length < maxTh) {
    let spawnX = null;
    let spawnZ = null;
    let strength = 11.5;
    let radius = level.realSite ? 210 : 78;

    if (level.realSite) {
      // Sector-aware & sun-facing thermal spawning around active glider(s) on large real-world sites
      const dualActive =
        (gameMode === 'net_2p' || gameMode === '1p_pilot') && racer2.state === 'flying';
      const ref = dualActive && Math.random() < 0.35 ? racer2 : getLocalRacer();
      const fwdX = -Math.sin(ref.yaw || 0);
      const fwdZ = -Math.cos(ref.yaw || 0);
      const wantLocalSector = Math.random() < 0.78;
      const sectorR = 4400;

      // 1) Try eligible clouds (in local sector first, scored by sunny slope/ridge exposure)
      if (Math.random() < 0.62) {
        const openClouds = level.clouds.filter(
          (c) =>
            !isPointOverWater(level, c.x, c.z, 50) &&
            (c.isStorm || c.inStreet || (c.maturity ?? 1) >= 0.55) &&
            (!wantLocalSector || Math.hypot(c.x - ref.x, c.z - ref.z) <= sectorR) &&
            !level.thermals.some((th) => Math.hypot(th.x - c.x, th.z - c.z) < 480)
        );
        if (openClouds.length > 0) {
          let bestCloud = null;
          let bestWeight = -Infinity;
          for (const c of openClouds) {
            const evalSpot = scoreRealThermalSpot(c.x, c.z, level);
            if (evalSpot.score <= 0) continue;
            const dx = c.x - ref.x;
            const dz = c.z - ref.z;
            const dist = Math.hypot(dx, dz) || 1;
            const aheadBonus = ((dx * fwdX + dz * fwdZ) / dist) * 0.45;
            const w = evalSpot.score + aheadBonus + Math.random() * 0.35;
            if (w > bestWeight) {
              bestWeight = w;
              bestCloud = { c, evalSpot };
            }
          }
          if (bestCloud) {
            const { c, evalSpot } = bestCloud;
            radius = c.isStorm ? 250 : 210;
            strength = c.isStorm ? 16.5 : (c.inStreet ? 13.0 : 11.8) * evalSpot.strengthMult;
            if (clearOfSinkZone(c.x, c.z, radius, level)) {
              spawnX = c.x;
              spawnZ = c.z;
            }
          }
        }
      }

      // 2) Otherwise pick the best sunny slope / ridge crest trigger within ~4 km ahead of the glider
      if (spawnX == null) {
        const spot = pickBestRealThermalSpot(level, ref.x, ref.z, {
          minR: 650,
          maxR: wantLocalSector ? 3900 : level.realSite.worldSpan * 0.42,
          fwdX,
          fwdZ,
          fwdBias: wantLocalSector ? 950 : 0,
          samples: 10,
          radius,
          minSpacing: 520,
        });
        if (spot) {
          spawnX = spot.x;
          spawnZ = spot.z;
          strength = 12.0 * spot.strengthMult;
        }
      }
    } else {
      const usableMinZ = level.pylonZ + 70;
      const usableMaxZ = -110;
      const xSpan = 380;

      if (Math.random() < 0.75) {
        const openClouds = level.clouds.filter(
          (c) =>
            c.z <= usableMaxZ &&
            c.z >= usableMinZ &&
            !isPointOverWater(level, c.x, c.z, 45) &&
            (c.isStorm || c.inStreet || (c.maturity ?? 1) >= 0.6) &&
            !level.thermals.some((th) => Math.hypot(th.x - c.x, th.z - c.z) < 85)
        );
        if (openClouds.length > 0) {
          const picked = openClouds[Math.floor(Math.random() * openClouds.length)];
          radius = picked.isStorm ? 92 : picked.inStreet ? 84 : 78;
          strength = picked.isStorm ? 16.5 : picked.inStreet ? 13.0 : 11.5;
          if (clearOfSinkZone(picked.x, picked.z, radius, level)) {
            spawnX = picked.x;
            spawnZ = picked.z;
          }
        }
      }

      if (spawnX == null) {
        const rx = (Math.random() - 0.5) * xSpan;
        const rz = usableMinZ + Math.random() * (usableMaxZ - usableMinZ);
        if (clearOfSinkZone(rx, rz, radius, level)) {
          spawnX = rx;
          spawnZ = rz;
        }
      }
    }

    if (spawnX != null) {
      const scaledStr = strength * (level.thermalMult ?? 1.0);
      level.thermals.push(createThermalAt(spawnX, spawnZ, level, scaledStr, radius, false));
      playSpatialWhoosh(spawnX, spawnZ);
      if (gameMode === 'net_2p' && netManager.role === 'host') {
        netManager.send({ t: 'whoosh', x: spawnX, z: spawnZ });
      }
    }
    thermalSpawnTimer = diff.thermalIntervalMin + Math.random() * 2.5;
  }

  const dualFlyers = gameMode === 'net_2p' || gameMode === '1p_pilot';
  for (let i = level.thermals.length - 1; i >= 0; i--) {
    const th = level.thermals[i];
    if (!th.visible) {
      th.whooshDelay -= dt;
      if (th.whooshDelay <= 0) th.visible = true;
    } else {
      th.reveal = Math.min(1, th.reveal + dt * 1.4);
      th.x += level.windX * 0.55 * dt;
      th.z += level.windZ * 0.55 * dt;
      if (isPointOverWater(level, th.x, th.z, 0)) th.life = Math.min(th.life, 1.0);
      th.bottomY = sampleTerrainHeight(th.x, th.z, level);

      // On expansive real sites, recycle distant thermals faster so fresh lift populates the pilot's active valley sector
      let decayMult = 1;
      if (level.realSite && th.life < 500) {
        const d1 = Math.hypot(th.x - glider.x, th.z - glider.z);
        const d2 = dualFlyers ? Math.hypot(th.x - racer2.x, th.z - racer2.z) : Infinity;
        if (Math.min(d1, d2) > 6800) decayMult = 4.0;
      }
      th.life -= dt * decayMult;
      if (th.life <= 0) level.thermals.splice(i, 1);
    }
  }

  for (const dd of level.dustDevils) {
    let nx = dd.x + (level.windX * 0.4 + Math.sin(elapsed * 0.5 + dd.phase) * 3) * dt;
    let nz = dd.z + level.windZ * 0.4 * dt;
    if (nz > -100) nz = level.pylonZ + 80;
    if (nz < level.pylonZ + 60) nz = -120;
    if (nx < -300) nx = 300;
    if (nx > 300) nx = -300;

    // Keep drifting dust devils off cross-valley mountain ridges and lakes (hop past obstacle onto flat desert floor)
    const hitRidge = (level.mountains || []).find((m) => Math.abs(nz - m.z) <= m.rz + 32);
    if (hitRidge) {
      const dir = level.windZ >= 0 ? 1 : -1;
      nz = dir > 0 ? hitRidge.z + hitRidge.rz + 38 : hitRidge.z - hitRidge.rz - 38;
      if (nz > -100) nz = level.pylonZ + 80;
      if (nz < level.pylonZ + 60) nz = -120;
    }
    if (!isOverWater(level, nz, 35) && sampleTerrainHeight(nx, nz, level) <= 10) {
      dd.x = nx;
      dd.z = nz;
    }
  }
}

function resolvePilotRace(skipWaiting = false) {
  const p1Done = glider.state === 'crashed' || glider.state === 'landed';
  const aiDone = racer2.state === 'crashed' || racer2.state === 'landed';
  if (!raceWinner) {
    if (glider.finished) {
      raceWinner = 1;
      matchWinnerText = 'YOU WIN!';
      showBanner('YOU FINISHED FIRST! LAND SAFELY', 3.2);
    } else if (racer2.finished) {
      raceWinner = 2;
      matchWinnerText = `${getPilotSkill().label} COMPUTER WINS!`;
      showBanner(`${getPilotSkill().label} COMPUTER CROSSED FIRST!`, 3.2);
    }
  }

  if (raceWinner && ((raceWinner === 1 && p1Done) || (raceWinner === 2 && (aiDone || skipWaiting)))) {
    summaryReason =
      raceWinner === 1
        ? `BEAT ${getPilotSkill().label} COMPUTER!`
        : `${getPilotSkill().label} COMPUTER FINISHED IN ${formatTime(racer2.finishTime)}`;
    state = 'level_clear';
    stateTimer = 0;
    renderOverlay();
    return true;
  }

  if (p1Done && (aiDone || skipWaiting) && !raceWinner) {
    const p1Dist = Math.round(glider.maxReachDist);
    const aiDist = Math.round(racer2.maxReachDist);
    if (p1Dist > aiDist) matchWinnerText = 'YOU WIN BY DISTANCE!';
    else if (aiDist > p1Dist) matchWinnerText = `${getPilotSkill().label} COMPUTER WINS!`;
    else matchWinnerText = 'TIE DISTANCE!';
    summaryReason = `YOU: ${formatDistance(p1Dist)} · COMPUTER: ${formatDistance(aiDist)}`;
    state = 'level_clear';
    stateTimer = 0;
    renderOverlay();
    return true;
  }

  if (p1Done && !aiDone && !skipWaiting) {
    showBanner(`${glider.splashed ? 'SPLASH!' : glider.state.toUpperCase()} — SPACE TO SKIP TO RESULT`, 2.5);
  }
  return false;
}

function playLandingCue(racer) {
  if (racer?.landingReport?.grade === 'HOME RUN!') {
    sidAudio.playChargeFanfare();
  } else {
    sidAudio.playTurn();
  }
}

function handleFlightOutcomes(localStatus) {
  const lr = getLocalRacer();
  const rr = getRemoteRacer();

  if (gameMode === '1p_pilot') {
    if (localStatus === 'landed') playLandingCue(lr);
    resolvePilotRace(false);
    return;
  }

  if (gameMode === 'net_2p') {
    const myNum = netManager.role === 'guest' ? 2 : 1;
    if (!raceWinner) {
      if (glider.finished) {
        raceWinner = 1;
        showBanner(myNum === 1 ? 'YOU FINISHED FIRST! LAND SAFELY' : 'OTHER PILOT FINISHED FIRST!', 3.2);
      } else if (racer2.finished) {
        raceWinner = 2;
        showBanner(myNum === 2 ? 'YOU FINISHED FIRST! LAND SAFELY' : 'OTHER PILOT FINISHED FIRST!', 3.2);
      }
    }

    const p1Done = glider.state === 'crashed' || glider.state === 'landed';
    const p2Done = racer2.state === 'crashed' || racer2.state === 'landed';

    if (netManager.role === 'host') {
      const winnerDone = raceWinner && ((raceWinner === 1 && p1Done) || (raceWinner === 2 && p2Done));
      const bothDnf = p1Done && p2Done && !raceWinner;
      if (winnerDone || bothDnf) {
        const p1Dist = Math.round(glider.maxReachDist);
        const p2Dist = Math.round(racer2.maxReachDist);
        let winner = raceWinner;
        let finishTime = null;
        if (winner === 1) finishTime = glider.finishTime ?? elapsedTime;
        else if (winner === 2) finishTime = racer2.finishTime ?? elapsedTime;
        else if (p1Dist > p2Dist) winner = 1;
        else if (p2Dist > p1Dist) winner = 2;
        else winner = 0;

        if (winner === 1) matchWins[0] += 1;
        else if (winner === 2) matchWins[1] += 1;

        netResult = {
          winner,
          finishTime,
          p1Dist,
          p2Dist,
          p1State: glider.state,
          p2State: racer2.state,
          wins: [...matchWins],
        };
        netManager.send({ t: 'result', ...netResult });
        if (winner === 1) sidAudio.playGoalFanfare();
        state = 'level_clear';
        stateTimer = 0;
        sidAudio.updateWindRush(0, false);
        renderOverlay();
        return;
      }
    }
    if (localStatus === 'landed') playLandingCue(lr);
    return;
  }

  if (gameMode === '2p_turn') {
    if (localStatus === 'crossed_finish') {
      showBanner(`P${turnPlayer} FINISHED! LAND SAFELY`, 3.5);
      return;
    }
    if (localStatus === 'crashed' || localStatus === 'landed') {
      if (localStatus === 'landed') playLandingCue(lr);
      sidAudio.updateWindRush(0, false);
      if (turnPlayer === 1) {
        p1TurnTime = lr.finished ? lr.finishTime : null;
        p1TurnDist = Math.round(lr.maxReachDist);
        summaryReason = lr.finished
          ? localStatus === 'landed'
            ? 'COURSE COMPLETED!'
            : `${lr.endReason} (TIME KEPT)`
          : lr.endReason;
        state = 'turn_handoff';
        renderOverlay();
      } else {
        p2TurnTime = lr.finished ? lr.finishTime : null;
        p2TurnDist = Math.round(lr.maxReachDist);
        if (p1TurnTime == null && p2TurnTime == null) {
          if (p1TurnDist > p2TurnDist) matchWinnerText = 'PLAYER 1 WINS BY DISTANCE!';
          else if (p2TurnDist > p1TurnDist) matchWinnerText = 'PLAYER 2 WINS BY DISTANCE!';
          else matchWinnerText = 'TIE DISTANCE!';
        } else if (p2TurnTime == null) matchWinnerText = 'PLAYER 1 WINS!';
        else if (p1TurnTime == null) matchWinnerText = 'PLAYER 2 WINS!';
        else if (p1TurnTime < p2TurnTime) matchWinnerText = 'PLAYER 1 WINS!';
        else if (p2TurnTime < p1TurnTime) matchWinnerText = 'PLAYER 2 WINS!';
        else matchWinnerText = 'TIE MATCH!';
        state = 'level_clear';
        stateTimer = 0;
        renderOverlay();
      }
    }
    return;
  }

  // 1P Elapsed Time
  if (localStatus === 'crossed_finish') {
    showBanner(level.oneWay ? 'GOAL! LAND IN THE FIELD' : 'FINISH! LAND ON DESERT OR CLIFF', 4.0);
    return;
  }
  if (localStatus === 'crashed' || localStatus === 'landed') {
    sidAudio.updateWindRush(0, false);
    if (lr.finished) {
      if (localStatus === 'landed') playLandingCue(lr);
      summaryReason = localStatus === 'landed' ? lr.endReason : `${lr.endReason} (NO GLD LOST)`;
      state = 'level_clear';
      stateTimer = 0;
      renderOverlay();
    } else {
      if (localStatus === 'crashed') {
        summaryTitle = lr.splashed ? 'SPLASH!' : 'CRASHED!';
        summaryTone = 'warn';
      } else {
        playLandingCue(lr);
        summaryTitle = 'LANDED';
        summaryTone = 'accent';
      }
      summaryReason = lr.endReason;
      if (!level.freeFlight) lives -= 1;
      state = !level.freeFlight && lives <= 0 ? 'game_over' : 'flight_summary';
      renderOverlay();
    }
  }
}

function isOrbitCameraView() {
  const lr = getLocalRacer();
  return (
    renderer3d.cameraMode === 'chase' ||
    lr.state === 'crashing' ||
    lr.state === 'crashed'
  );
}

function updateCameraLook(dt) {
  const orbitMode = isOrbitCameraView();
  const gpLookYaw = gpState ? gpState.lookYaw * (orbitMode ? Math.PI / 1.35 : 1) : 0;
  const gpLookPitch = gpState ? gpState.lookPitch : 0;
  const gpGlanceL = gpState?.glanceL || false;
  const gpGlanceR = gpState?.glanceR || false;
  const targetLookYaw =
    (keys.glanceL || gpGlanceL ? 0.85 : 0) +
    (keys.glanceR || gpGlanceR ? -0.85 : 0) +
    (pointerDragging ? dragYaw : 0) +
    gpLookYaw;
  const targetLookPitch =
    (keys.glanceU ? 0.55 : 0) +
    (keys.glanceD ? -0.55 : 0) +
    (pointerDragging ? dragPitch : 0) +
    gpLookPitch;
  renderer3d.lookYawOffset += (targetLookYaw - renderer3d.lookYawOffset) * Math.min(1, dt * 10);
  renderer3d.lookPitchOffset += (targetLookPitch - renderer3d.lookPitchOffset) * Math.min(1, dt * 10);
}

function updatePlaying(dt) {
  updateClouds(dt);
  const isGuestNet = gameMode === 'net_2p' && netManager.role === 'guest';
  if (!isGuestNet) {
    updateThermalsAndHazards(dt);
  }

  if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
  if (lightningFlash > 0) lightningFlash = Math.max(0, lightningFlash - dt);

  const lr = getLocalRacer();
  const rr = getRemoteRacer();

  if (glider.state === 'ready' && (!isGuestNet || racer2.state === 'ready')) {
    sidAudio.updateWindRush(0, false);
    return;
  }

  const timerStopped =
    ((gameMode === '1p_time' || gameMode === '2p_turn') && glider.finished) ||
    (gameMode === 'net_2p' && raceWinner > 0);
  if (!timerStopped) elapsedTime += dt;

  const callbacks = {
    onThermalBoost: (combo) => {
      if (!varioMode) sidAudio.playThermalLift(combo);
    },
    onDustDevil: () => {
      sidAudio.playTurn();
      gamepadManager.pulseRumble(0.7, 0.8, 320);
      showBanner('CAUGHT IN A DUST DEVIL!', 1.8);
    },
    onStaticTick: (charge) => {
      staticBeepTimer -= dt;
      if (staticBeepTimer <= 0) {
        sidAudio.playStaticTick(charge);
        if (charge > 0.45) gamepadManager.pulseRumble(charge * 0.45, charge * 0.25, 55);
        staticBeepTimer = Math.max(0.08, 0.28 - charge * 0.2);
      }
    },
    onLightning: (cloud, racer) => {
      lightningFlash = 0.4;
      renderer3d.triggerLightningBolt(
        new THREE.Vector3(cloud.x, cloud.y - 4, cloud.z),
        new THREE.Vector3(racer.x, racer.y, racer.z)
      );
      sidAudio.playLightningStrike();
      gamepadManager.pulseRumble(0.95, 1.0, 420);
      showBanner('STRUCK BY LIGHTNING!', 2.0);
    },
    onRoundPylon: (which) => {
      sidAudio.playThermalLift(4);
      gamepadManager.pulseRumble(0.35, 0.2, 130);
      const msg =
        which === 'TP1'
          ? 'ROUNDED TP1! FLY TO TP2!'
          : which === 'TP2'
            ? 'ROUNDED TP2! RACE TO FINISH LZ!'
            : 'ROUNDED TURN PYLON! HEAD HOME!';
      showBanner(msg, 2.6);
    },
    onCrossFinish: () => {
      sidAudio.playGoalFanfare();
      gamepadManager.pulseRumble(0.4, 0.35, 200);
    },
    onCrashImpact: () => {
      sidAudio.playCrash();
      gamepadManager.pulseRumble(0.75, 0.9, 260);
    },
    onSplash: (x, y, z) => {
      renderer3d.triggerSplash(x, y, z);
      sidAudio.playSplash();
      gamepadManager.pulseRumble(0.65, 0.7, 280);
      showBanner('SPLASH!', 2.0);
    },
    onLakeAhead: () => {
      showBanner('LAKE AHEAD — GAIN HEIGHT!', 3.2);
    },
    onFootstep: (x, y, z, intensity) => {
      sidAudio.playFootstep(intensity);
      renderer3d.spawnImpactPuffs(x, y, z, 2, 0.28 + intensity * 0.14);
      if (intensity > 0.45) gamepadManager.pulseRumble(0.14 * intensity, 0.08, 45);
    },
    onStumble: (x, y, z) => {
      renderer3d.spawnImpactPuffs(x, y, z, 7, 0.65);
      sidAudio.playCrash();
      gamepadManager.pulseRumble(0.55, 0.65, 220);
      showBanner('STUMBLED — TOO FAST!', 1.8);
    },
  };

  // Map analog stick pitch (gamepad or mobile virtual stick) according to invertedPitch
  // (rawPitchUpDown: -1 = stick up, +1 = stick down)
  const gpRoll = gpState ? gpState.rollAxis : 0;
  const gpRawPitch = gpState ? gpState.rawPitchUpDown : 0;
  const combinedRoll = Math.abs(gpRoll) >= Math.abs(touchStickX) ? gpRoll : touchStickX;
  const combinedRawPitch = Math.abs(gpRawPitch) >= Math.abs(touchStickY) ? gpRawPitch : touchStickY;
  const analogPitch = invertedPitch ? -combinedRawPitch : combinedRawPitch;
  const flightKeys = {
    ...keys,
    up: invertedPitch ? keys.down : keys.up,
    down: invertedPitch ? keys.up : keys.down,
    rollAxis: combinedRoll,
    pitchAxis: analogPitch,
  };
  const localStatus = updateRacer3D(lr, flightKeys, level, controlMode, elapsedTime, dt, callbacks);
  if (gpState) gamepadManager.updateFlightHaptics(lr, dt);

  // Step Virtual AI Pilot in 1P VS PILOT mode
  if (gameMode === '1p_pilot' && racer2.ai && (racer2.state === 'flying' || racer2.state === 'falling' || racer2.state === 'crashing')) {
    const aiKeys =
      racer2.state === 'flying'
        ? updatePilot3D(racer2, level, getWingSpecs(racer2), varioMode, dt)
        : { left: false, right: false, up: false, down: false };
    updateRacer3D(racer2, aiKeys, level, 'classic', elapsedTime, dt, {
      onSplash: (x, y, z) => renderer3d.triggerSplash(x, y, z),
    });
  }

  // Continuous wind rush sound while flying
  if (lr.state === 'flying') {
    sidAudio.updateWindRush(getAirspeed(lr), true, lr.buffetAmount);
  } else {
    sidAudio.updateWindRush(0, false);
  }

  // Vario audio beeps in Vario Mode
  if (varioMode && lr.state === 'flying') {
    varioBeepTimer -= dt;
    if (varioBeepTimer <= 0) {
      if (lr.vy > 1.0) {
        sidAudio.playVarioBeep(lr.vy);
        const climb = Math.min(1, (lr.vy - 1.0) / 14);
        varioBeepTimer = Math.max(0.14, 0.42 - climb * 0.28);
      } else if (lr.vy < -1.5) {
        sidAudio.playVarioBeep(lr.vy);
        const sink = Math.min(1, (-lr.vy - 1.5) / 14);
        varioBeepTimer = Math.max(0.45, 0.8 - sink * 0.35);
      } else {
        varioBeepTimer = 0.1;
      }
    }
  }

  // Network 2P state sync (~12.5 Hz, smoothly extrapolated at 60fps between packets)
  if (gameMode === 'net_2p') {
    // Extrapolate remote racer smoothly between packets
    if (rr.state === 'flying' || rr.state === 'falling') {
      const moveScale = level.realSite?.meta?.speedScale ?? PROC_SPEED_SCALE;
      rr.x += rr.vx * moveScale * dt;
      rr.y += rr.vy * moveScale * dt;
      rr.z += rr.vz * moveScale * dt;
    }

    netSyncTimer -= dt;
    if (netSyncTimer <= 0) {
      netSyncTimer = 0.08;
      const pack = {
        x: lr.x,
        y: lr.y,
        z: lr.z,
        vx: lr.vx,
        vy: lr.vy,
        vz: lr.vz,
        yaw: lr.yaw,
        p: lr.pitch,
        r: lr.roll,
        w: lr.wing,
        cm: lr.wingColors?.isCustom ? lr.wingColors.main : null,
        ca: lr.wingColors?.isCustom ? lr.wingColors.accent : null,
        leg: lr.leg,
        st: lr.state,
        fin: lr.finished,
        ft: lr.finishTime,
        d: lr.maxReachDist,
      };
      if (netManager.role === 'host') {
        netManager.send({ t: 'state', et: elapsedTime, p1: pack, th: level.thermals, dd: level.dustDevils });
      } else {
        netManager.send({ t: 'p2', ...pack });
      }
    }
  }

  handleFlightOutcomes(localStatus);
}

// Network 2P Setup Wizard helpers
function setNetStatus(msg, isError = false) {
  const target = activeNetStep === 'guest' ? netGuestStatus : netHostStatus;
  if (!target) return;
  target.textContent = msg;
  target.classList.toggle('is-error', isError);
}

function renderNetWizardSettings() {
  const allItems = getTitleMenuItems();
  const buildRows = (container, labels) => {
    if (!container) return;
    container.innerHTML = '';
    for (const label of labels) {
      const item = allItems.find((r) => r.label === label);
      if (!item) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.disabled = Boolean(item.disabled);
      btn.className = `menu-row${item.disabled ? ' is-disabled' : ''}`;
      const badgeHtml = item.badge
        ? `<span class="diff-badge tone-${item.badge.tone}">${item.badge.label}</span>`
        : '';
      btn.innerHTML = `<span>${item.label}</span><span class="row-val">${item.val}${badgeHtml}</span>`;
      btn.addEventListener('click', () => {
        if (item.disabled || !item.onChange) return;
        sidAudio.ensureContext();
        item.onChange(1);
        renderNetWizardSettings();
      });
      container.appendChild(btn);
    }
  };
  buildRows(netHostSettings, [
    'COURSE',
    'ROUTE',
    'SERIES',
    'DIFFICULTY',
    'WIND',
    'TIME',
    'VARIO MODE',
    'WING',
    'CONTROLS',
    'PITCH',
  ]);
  buildRows(netGuestSettings, ['WING', 'CONTROLS', 'PITCH']);
}

function showNetStep(step) {
  activeNetStep = step;
  if (netStepRole) netStepRole.hidden = step !== 'role';
  if (netStepHost) netStepHost.hidden = step !== 'host';
  if (netStepGuest) netStepGuest.hidden = step !== 'guest';
  renderNetWizardSettings();
}

function openNetWizard() {
  showNetStep('role');
  if (netDialog && !netDialog.open) netDialog.showModal();
}

function closeNetWizard() {
  netManager.cleanup();
  if (netDialog && netDialog.open) netDialog.close();
}

// Network message handling
netManager.onStatus = (msg, isError = false) => {
  setNetStatus(msg, isError);
};

netManager.onConnected = (role) => {
  if (netDialog && netDialog.open) netDialog.close();
  gameMode = 'net_2p';
  if (role === 'host') {
    startNewGame();
  } else {
    sidAudio.stopTitleMusic();
    state = 'playing';
    renderOverlay();
    showBanner('CONNECTED! WAITING FOR HOST...', 2.5);
  }
};

netManager.onDisconnected = () => {
  if (gameMode === 'net_2p' && state !== 'title') {
    showBanner('OPPONENT DISCONNECTED', 2.5);
    returnToMenu();
  }
};

function applyNetRacer(target, data) {
  if (!data) return;
  target.x = target.x + (data.x - target.x) * 0.5;
  target.y = target.y + (data.y - target.y) * 0.5;
  target.z = target.z + (data.z - target.z) * 0.5;
  target.vx = data.vx ?? 0;
  target.vy = data.vy ?? 0;
  target.vz = data.vz ?? 0;
  target.yaw = data.yaw ?? 0;
  target.pitch = data.p ?? 0;
  target.roll = data.r ?? 0;
  target.wing = data.w === 'para' ? 'para' : 'hang';
  if (typeof data.cm === 'number' && typeof data.ca === 'number') {
    target.wingColors = { main: data.cm, accent: data.ca, isCustom: true };
  } else {
    target.wingColors = null;
  }
  target.leg = data.leg || 'out';
  target.state = data.st || 'flying';
  target.finished = Boolean(data.fin);
  if (typeof data.ft === 'number') target.finishTime = data.ft;
  if (typeof data.d === 'number') target.maxReachDist = Math.max(target.maxReachDist || 0, data.d);
}

netManager.onMessage = async (msg) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.t === 'init') {
    sidAudio.stopTitleMusic();
    if (typeof msg.vario === 'boolean') varioMode = msg.vario;
    if (typeof msg.diffIdx === 'number') selectedDiffIdx = msg.diffIdx;
    if (typeof msg.seriesIdx === 'number') selectedSeriesIdx = msg.seriesIdx % SERIES_OPTIONS.length;
    if (typeof msg.randomSeed === 'number') currentRandomSeed = msg.randomSeed;
    if (typeof msg.courseIdx === 'number') selectedCourseIdx = msg.courseIdx % COURSES.length;
    if (typeof msg.windIdx === 'number') selectedWindIdx = msg.windIdx % WIND_LEVELS.length;
    if (typeof msg.timeIdx === 'number') selectedTimeIdx = msg.timeIdx % TIME_OF_DAY.length;
    const availRoutes = getAvailableRoutes();
    if (typeof msg.routeId === 'string') {
      const rIdx = availRoutes.findIndex((r) => r.id === msg.routeId);
      if (rIdx >= 0) selectedRouteIdx = rIdx;
    }
    levelIndex = msg.lvl || 0;
    netResult = null;
    if (levelIndex === 0) matchWins = [0, 0];
    const spec = resolveStageSpec(levelIndex);
    let realSiteData = null;
    if (spec.course.realSiteId) {
      showBanner(`LOADING ${spec.course.label}...`, 3.0);
      realSiteData = getCachedRealSite(spec.course.realSiteId) || (await loadRealSite(spec.course.realSiteId));
    }
    elapsedTime = 0;
    level = buildLevel(
      spec.stageLevelIndex,
      getDifficulty(),
      spec.course,
      realSiteData,
      spec.routeId,
      getWindLevel(),
      getTimeOfDay(),
      currentRandomSeed
    );
    level.id = levelIndex + 1;
    level.singleCourse = spec.singleCourse;
    level.seriesTotal = spec.seriesTotal;
    if (msg.levelData) Object.assign(level, msg.levelData);
    renderer3d.buildWorld(level);
    resetRacers();
    state = 'playing';
    renderOverlay();
  } else if (msg.t === 'launch') {
    const isReal = Boolean(level.realSite);
    const isLandmark = Boolean(level.realSite?.meta?.landmark);
    const cliffY = isReal ? level.launchY : level.cliffY ?? CLIFF_Y;
    const lyaw = isReal ? level.launchYaw : 0;
    const fx = -Math.sin(lyaw);
    const fz = -Math.cos(lyaw);
    const rx = Math.cos(lyaw) * 10;
    const rz = -Math.sin(lyaw) * 10;
    const fwd = isLandmark ? 28 : 6;

    const wSpec = getWingSpecs(racer2);
    const wind = getWindAt(level, isReal ? level.launchZ : CLIFF_Z);
    const baseX = (isReal ? level.launchX : 0) + fx * fwd;
    const baseZ = (isReal ? level.launchZ : CLIFF_Z) + fz * fwd;

    glider.state = 'flying';
    glider.yaw = lyaw;
    glider.x = baseX;
    glider.z = baseZ;
    glider.y = cliffY + 5;

    racer2.state = 'flying';
    applyWingToRacer(racer2, getSelectedWing());
    racer2.yaw = lyaw;
    racer2.x = baseX + rx;
    racer2.z = baseZ + rz;
    racer2.y = cliffY + 5;
    racer2.vx = fx * (wSpec.trimSpeed - 1) + wind.wx;
    racer2.vz = fz * (wSpec.trimSpeed - 1) + wind.wz;
    racer2.vy = 2.0;
    sidAudio.playTurn();
    const objective = level.freeFlight
      ? 'FREE FLIGHT — EXPLORE THE SKY!'
      : level.triangle
        ? 'FAI TRIANGLE: FLY TO TP1!'
        : level.oneWay
          ? 'RACE TO GOAL!'
          : 'RACE TO THE TURN PYLON!';
    showBanner(objective, 2.4);
  } else if (msg.t === 'whoosh') {
    playSpatialWhoosh(msg.x, msg.z);
  } else if (msg.t === 'state' && netManager.role === 'guest') {
    elapsedTime = msg.et ?? elapsedTime;
    applyNetRacer(glider, msg.p1);
    if (Array.isArray(msg.th)) level.thermals = msg.th;
    if (Array.isArray(msg.dd)) level.dustDevils = msg.dd;
  } else if (msg.t === 'p2' && netManager.role === 'host') {
    applyNetRacer(racer2, msg);
  } else if (msg.t === 'pause') {
    if (msg.paused) {
      if (state === 'playing') {
        state = 'paused';
        pausedBy = msg.by === 'guest' ? 'guest' : 'host';
        mobileDrawerPausedFlight = false;
        sidAudio.updateWindRush(0, false);
        btnPause.disabled = isPausedByOpponent();
        btnPause.setAttribute('aria-pressed', 'true');
        btnPause.textContent = isPausedByOpponent() ? 'PAUSED' : 'RESUME';
        renderOverlay();
      }
    } else if (state === 'paused') {
      state = 'playing';
      pausedBy = null;
      mobileDrawerPausedFlight = false;
      btnPause.disabled = false;
      btnPause.setAttribute('aria-pressed', 'false');
      btnPause.textContent = 'PAUSE';
      showBanner('RESUMED!', 1.5);
      renderOverlay();
      glCanvas.focus();
    }
  } else if (msg.t === 'result') {
    netResult = msg;
    pausedBy = null;
    btnPause.disabled = false;
    if (Array.isArray(msg.wins) && msg.wins.length === 2) {
      matchWins = [msg.wins[0], msg.wins[1]];
    }
    const myNum = netManager.role === 'guest' ? 2 : 1;
    if (msg.winner === myNum) sidAudio.playGoalFanfare();
    state = 'level_clear';
    stateTimer = 0;
    sidAudio.updateWindRush(0, false);
    renderOverlay();
  } else if (msg.t === 'victory') {
    pausedBy = null;
    btnPause.disabled = false;
    if (Array.isArray(msg.wins) && msg.wins.length === 2) {
      matchWins = [msg.wins[0], msg.wins[1]];
    }
    state = 'victory';
    renderOverlay();
  }
};

// Keyboard Controls
function tapSetSpeed(dir) {
  const lr = getLocalRacer();
  if (controlMode !== 'set' || state !== 'playing' || lr.state !== 'flying' || lr.stallTimer > 0) return;
  lr.setBoost = Math.round(lr.setBoost) + dir;
}

window.addEventListener('keydown', (e) => {
  if ((netDialog && netDialog.open) || (guideDialog && guideDialog.open)) return;

  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Tab'].includes(e.key)) {
    e.preventDefault();
  }
  if (e.repeat && state !== 'title') return;

  sidAudio.ensureContext();

  if (state === 'title') {
    const items = getTitleMenuItems();
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      stepMenuFocus(items, -1);
      sidAudio.playTurn();
      renderOverlay();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
      stepMenuFocus(items, 1);
      sidAudio.playTurn();
      renderOverlay();
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      const focused = items[menuFocusIdx];
      if (focused && !focused.disabled && focused.onChange) focused.onChange(dir);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      startNewGame();
      return;
    }
    if ((e.key === 'r' || e.key === 'R') && getCourse().isRandom) {
      currentRandomSeed = Math.floor(Math.random() * 1e9);
      sidAudio.playTurn();
      previewSelectedCourse();
      return;
    }
  }

  if (e.key === 'Tab') {
    toggleMiniMap();
    return;
  }

  const k = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') keys.left = true;
  else if (e.key === 'ArrowRight') keys.right = true;
  else if (e.key === 'ArrowUp') {
    if (!keys.up) tapSetSpeed(invertedPitch ? 1 : -1);
    keys.up = true;
  } else if (e.key === 'ArrowDown') {
    if (!keys.down) tapSetSpeed(invertedPitch ? -1 : 1);
    keys.down = true;
  } else if (k === 'a') keys.glanceL = true;
  else if (k === 'd') keys.glanceR = true;
  else if (k === 'w') keys.glanceU = true;
  else if (k === 's') keys.glanceD = true;
  else if (k === 'v') toggleCameraMode();
  else if (k === 'x') cycleSimSpeed();
  else if (k === 'f') toggleFullScreen();
  else if (k === 'm') toggleMute();
  else if (k === 't') {
    const lr = getLocalRacer();
    if (controlMode === 'set' && state === 'playing' && lr.state === 'flying') lr.setBoost = 0;
  } else if (e.key === '?') {
    if (guideDialog && !guideDialog.open) guideDialog.showModal();
  } else if (e.key === 'Escape' && state !== 'title') {
    if (state === 'confirm_menu' || state === 'confirm_restart') cancelReturnToMenu();
    else requestReturnToMenu();
  } else if (state === 'confirm_menu') {
    if (e.key === 'Enter') returnToMenu();
    else if (e.key === ' ') cancelReturnToMenu();
    return;
  } else if (state === 'confirm_restart') {
    if (e.key === 'Enter') startNewGame();
    else if (e.key === ' ') cancelReturnToMenu();
    return;
  } else if (e.key === ' ' || e.key === 'Enter') {
    if (
      state === 'game_over' ||
      state === 'victory' ||
      (state === 'level_clear' && (gameMode === '2p_turn' || level.singleCourse))
    ) {
      if (!isNetGuest()) startNewGame();
    } else if (state === 'level_clear' && !level.singleCourse && gameMode !== '2p_turn') {
      if (!isNetGuest()) startNextLevel();
    } else if (state === 'flight_summary') {
      continueAfterSummary();
    } else if (state === 'turn_handoff') {
      beginPlayer2Turn();
    } else if (state === 'playing' && gameMode === '1p_pilot' && (glider.state === 'landed' || glider.state === 'crashed')) {
      resolvePilotRace(true);
    } else if (state === 'playing' && glider.state === 'ready') {
      launchRacers();
    } else if (e.key === ' ' && (state === 'playing' || state === 'paused')) {
      togglePause();
    }
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') keys.left = false;
  else if (e.key === 'ArrowRight') keys.right = false;
  else if (e.key === 'ArrowUp') keys.up = false;
  else if (e.key === 'ArrowDown') keys.down = false;
  else if (k === 'a') keys.glanceL = false;
  else if (k === 'd') keys.glanceR = false;
  else if (k === 'w') keys.glanceU = false;
  else if (k === 's') keys.glanceD = false;
});

// Mouse-drag / right-thumb free-look inside 3D cockpit (FPV) or full 360° orbit in Chase / Wrecked views
glCanvas.addEventListener('pointerdown', (e) => {
  if (state === 'title') return;
  if (stickPointerId !== null && e.pointerId === stickPointerId) return;
  sidAudio.ensureContext();
  pointerDragging = true;
  dragPointerId = e.pointerId;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragYaw = 0;
  dragPitch = 0;
  glCanvas.setPointerCapture(e.pointerId);
});

glCanvas.addEventListener('pointermove', (e) => {
  if (!pointerDragging || e.pointerId !== dragPointerId) return;
  const dx = e.clientX - dragStartX;
  const dy = e.clientY - dragStartY;
  if (isOrbitCameraView()) {
    // Full 360°+ unrestricted horizontal orbit around glider in Chase Cam & wrecked views
    dragYaw = -dx * 0.0075;
    dragPitch = Math.max(-0.75, Math.min(0.85, -dy * 0.0045));
  } else {
    dragYaw = Math.max(-1.45, Math.min(1.45, -dx * 0.005));
    dragPitch = Math.max(-0.55, Math.min(0.85, -dy * 0.004));
  }
});

const endDrag = (e) => {
  if (e && dragPointerId !== null && e.pointerId !== dragPointerId) return;
  pointerDragging = false;
  dragPointerId = null;
  dragYaw = 0;
  dragPitch = 0;
};
glCanvas.addEventListener('pointerup', endDrag);
glCanvas.addEventListener('pointercancel', endDrag);

// Toolbar & Dialog bindings
btnStart.addEventListener('click', requestRestartGame);
btnPause.addEventListener('click', togglePause);
btnMenu.addEventListener('click', requestReturnToMenu);
btnWing.addEventListener('click', toggleWingType);
btnCam.addEventListener('click', toggleCameraMode);
if (btnMap) btnMap.addEventListener('click', toggleMiniMap);
btnUnits.addEventListener('click', toggleSpeedUnits);
if (btnSpeed) btnSpeed.addEventListener('click', cycleSimSpeed);
if (btnTouchMode) btnTouchMode.addEventListener('click', toggleTouchControlMode);
if (btnFull) btnFull.addEventListener('click', toggleFullScreen);
btnSound.addEventListener('click', toggleMute);
btnGuide.addEventListener('click', () => {
  if (guideDialog && !guideDialog.open) guideDialog.showModal();
});
btnGuideClose.addEventListener('click', () => guideDialog.close());
btnGuideCloseTop.addEventListener('click', () => guideDialog.close());

// Mobile Floating Quick Buttons & Options Drawer
let mobileDrawerPausedFlight = false;

function openMobileDrawer() {
  if (!mobileDrawer || mobileDrawer.open) return;
  sidAudio.ensureContext();
  if (state === 'playing' && getLocalRacer().state !== 'ready') {
    const isNet = gameMode === 'net_2p' && netManager.isConnected();
    mobileDrawerPausedFlight = true;
    state = 'paused';
    pausedBy = isNet ? netManager.role : null;
    if (isNet) {
      netManager.send({ t: 'pause', paused: true, by: netManager.role });
    }
    sidAudio.updateWindRush(0, false);
    btnPause.disabled = false;
    btnPause.setAttribute('aria-pressed', 'true');
    btnPause.textContent = 'RESUME';
  } else {
    mobileDrawerPausedFlight = false;
  }
  syncToolbar();
  mobileDrawer.showModal();
}

function closeMobileDrawer() {
  if (mobileDrawer && mobileDrawer.open) mobileDrawer.close();
  if (mobileDrawerPausedFlight && state === 'paused' && !isPausedByOpponent()) {
    const isNet = gameMode === 'net_2p' && netManager.isConnected();
    state = 'playing';
    pausedBy = null;
    if (isNet) {
      netManager.send({ t: 'pause', paused: false });
    }
    btnPause.disabled = false;
    btnPause.setAttribute('aria-pressed', 'false');
    btnPause.textContent = 'PAUSE';
    renderOverlay();
  }
  mobileDrawerPausedFlight = false;
  glCanvas.focus();
}

if (mobileBtnPause) {
  mobileBtnPause.addEventListener('pointerdown', (e) => e.stopPropagation());
  mobileBtnPause.addEventListener('click', () => {
    sidAudio.ensureContext();
    togglePause();
  });
}
if (mobileBtnCam) {
  mobileBtnCam.addEventListener('pointerdown', (e) => e.stopPropagation());
  mobileBtnCam.addEventListener('click', () => {
    sidAudio.ensureContext();
    toggleCameraMode();
  });
}
if (mobileBtnMenu) {
  mobileBtnMenu.addEventListener('pointerdown', (e) => e.stopPropagation());
  mobileBtnMenu.addEventListener('click', openMobileDrawer);
}
if (mobCloseX) mobCloseX.addEventListener('click', closeMobileDrawer);
if (mobResume) mobResume.addEventListener('click', closeMobileDrawer);
if (mobCam) mobCam.addEventListener('click', toggleCameraMode);
if (mobTouch) mobTouch.addEventListener('click', toggleTouchControlMode);
if (mobMap) mobMap.addEventListener('click', toggleMiniMap);
if (mobUnits) mobUnits.addEventListener('click', toggleSpeedUnits);
if (mobSpeed) mobSpeed.addEventListener('click', cycleSimSpeed);
if (mobWing) mobWing.addEventListener('click', toggleWingType);
if (mobSound) mobSound.addEventListener('click', toggleMute);
if (mobGuide) {
  mobGuide.addEventListener('click', () => {
    if (mobileDrawer && mobileDrawer.open) mobileDrawer.close();
    if (guideDialog && !guideDialog.open) guideDialog.showModal();
  });
}
if (mobRestart) {
  mobRestart.addEventListener('click', () => {
    const wasFlying = mobileDrawerPausedFlight;
    mobileDrawerPausedFlight = false;
    if (mobileDrawer && mobileDrawer.open) mobileDrawer.close();
    if (wasFlying) {
      stateBeforeConfirm = 'playing';
      state = 'confirm_restart';
      renderOverlay();
    } else {
      requestRestartGame();
    }
  });
}
if (mobMainMenu) {
  mobMainMenu.addEventListener('click', () => {
    mobileDrawerPausedFlight = false;
    if (mobileDrawer && mobileDrawer.open) mobileDrawer.close();
    requestReturnToMenu();
  });
}
if (mobileDrawer) {
  mobileDrawer.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeMobileDrawer();
  });
}

if (btnNetCloseX) btnNetCloseX.addEventListener('click', closeNetWizard);
if (btnNetCancel) btnNetCancel.addEventListener('click', closeNetWizard);
if (btnNetHostCancel) btnNetHostCancel.addEventListener('click', closeNetWizard);
if (btnNetGuestCancel) btnNetGuestCancel.addEventListener('click', closeNetWizard);
if (btnNetHostBack) {
  btnNetHostBack.addEventListener('click', () => {
    netManager.cleanup();
    if (netRoomCodeEl) netRoomCodeEl.textContent = '----';
    showNetStep('role');
  });
}
if (btnNetGuestBack) {
  btnNetGuestBack.addEventListener('click', () => {
    netManager.cleanup();
    showNetStep('role');
  });
}
if (btnNetChooseHost) {
  btnNetChooseHost.addEventListener('click', () => {
    sidAudio.ensureContext();
    showNetStep('host');
    netManager.hostGame();
    if (netRoomCodeEl) netRoomCodeEl.textContent = netManager.roomCode || '----';
    if (btnNetCopy) btnNetCopy.textContent = 'COPY';
  });
}
if (btnNetChooseJoin) {
  btnNetChooseJoin.addEventListener('click', () => {
    sidAudio.ensureContext();
    showNetStep('guest');
    setNetStatus('ENTER THE 4-CHAR ROOM CODE', false);
    if (netCodeInput) netCodeInput.focus();
  });
}
if (btnNetCopy) {
  btnNetCopy.addEventListener('click', async () => {
    const code = netManager.roomCode || '';
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      btnNetCopy.textContent = 'COPIED!';
      setTimeout(() => {
        if (btnNetCopy) btnNetCopy.textContent = 'COPY';
      }, 1500);
    } catch {
      btnNetCopy.textContent = code;
    }
  });
}
if (btnNetJoin) {
  btnNetJoin.addEventListener('click', () => {
    sidAudio.ensureContext();
    netManager.joinGame(netCodeInput.value);
  });
}
if (netCodeInput) {
  netCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      sidAudio.ensureContext();
      netManager.joinGame(netCodeInput.value);
    }
  });
}
if (netDialog) {
  netDialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeNetWizard();
  });
}

// Touch controls
function bindTouchHold(el, keyName, onTap = null) {
  if (!el) return;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sidAudio.ensureContext();
    if (!keys[keyName] && onTap) onTap();
    keys[keyName] = true;
  });
  const end = (e) => {
    e.preventDefault();
    keys[keyName] = false;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('pointerleave', end);
}

// Floating Virtual Analog Thumbstick (left thumb: smooth bank + pitch with 14% deadzone)
const STICK_MAX_R = 52;
const STICK_DEADZONE = 0.14;

function applyStickDeadzone(v) {
  const mag = Math.abs(v);
  if (mag <= STICK_DEADZONE) return 0;
  const norm = (mag - STICK_DEADZONE) / (1 - STICK_DEADZONE);
  return Math.sign(v) * Math.pow(norm, 1.25);
}

function resetTouchStick() {
  stickPointerId = null;
  touchStickX = 0;
  touchStickY = 0;
  if (touchStickZone) touchStickZone.classList.remove('is-active');
  if (touchStickBase) {
    const compact = window.innerHeight <= 460;
    touchStickBase.style.left = touchStickSide === 'left' ? (compact ? '54px' : '60px') : (compact ? '72px' : '96px');
    touchStickBase.style.top = compact ? '72px' : '96px';
  }
  if (touchStickKnob) {
    touchStickKnob.style.transform = 'translate(-50%, -50%)';
  }
}

if (touchStickZone && touchStickBase && touchStickKnob) {
  touchStickZone.addEventListener('pointerdown', (e) => {
    if (stickPointerId !== null) return;
    e.preventDefault();
    sidAudio.ensureContext();
    stickPointerId = e.pointerId;
    touchStickZone.setPointerCapture(e.pointerId);

    const rect = touchStickZone.getBoundingClientRect();
    const localX = Math.max(44, Math.min(rect.width - 44, e.clientX - rect.left));
    const localY = Math.max(44, Math.min(rect.height - 44, e.clientY - rect.top));
    stickOriginX = rect.left + localX;
    stickOriginY = rect.top + localY;
    touchStickBase.style.left = `${localX}px`;
    touchStickBase.style.top = `${localY}px`;
    touchStickKnob.style.transform = 'translate(-50%, -50%)';
    touchStickZone.classList.add('is-active');
    touchStickX = 0;
    touchStickY = 0;
  });

  touchStickZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickPointerId) return;
    e.preventDefault();
    let dx = e.clientX - stickOriginX;
    let dy = e.clientY - stickOriginY;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_MAX_R) {
      const s = STICK_MAX_R / dist;
      dx *= s;
      dy *= s;
    }
    touchStickKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
    touchStickX = applyStickDeadzone(dx / STICK_MAX_R);
    touchStickY = applyStickDeadzone(dy / STICK_MAX_R);
  });

  const endStick = (e) => {
    if (e.pointerId !== stickPointerId) return;
    e.preventDefault();
    resetTouchStick();
  };
  touchStickZone.addEventListener('pointerup', endStick);
  touchStickZone.addEventListener('pointercancel', endStick);
}

if (touchTrim) {
  touchTrim.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sidAudio.ensureContext();
    const lr = getLocalRacer();
    if (controlMode === 'set' && state === 'playing' && lr.state === 'flying') {
      lr.setBoost = 0;
      showBanner('TRIM SPEED', 1.0);
    }
  });
}
if (touchAction) {
  touchAction.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sidAudio.ensureContext();
    if (state === 'playing' && glider.state === 'ready') launchRacers();
    else if (state === 'title') startNewGame();
    else if (state === 'flight_summary') continueAfterSummary();
    else if (state === 'turn_handoff') beginPlayer2Turn();
    else if (state === 'paused') togglePause();
    else if (
      state === 'game_over' ||
      state === 'victory' ||
      (state === 'level_clear' && (gameMode === '2p_turn' || level.singleCourse))
    ) {
      if (!isNetGuest()) startNewGame();
    } else if (state === 'level_clear' && !level.singleCourse && gameMode !== '2p_turn') {
      if (!isNetGuest()) startNextLevel();
    }
  });
}

// Initial Menu Render & Title Music Unlock
renderOverlay();

const unlockTitleAudio = () => {
  sidAudio.ensureContext();
  if (screen.orientation?.lock) {
    screen.orientation.lock('landscape').catch(() => {});
  }
  if (state === 'title' && !sidAudio.musicTimer && !sidAudio.muted) {
    sidAudio.startTitleMusic();
  }
};
// iPadOS Safari requires touchend/click (not just pointerdown) and may re-interrupt audio after app switches
window.addEventListener('pointerdown', unlockTitleAudio, { passive: true });
window.addEventListener('touchend', unlockTitleAudio, { passive: true });
window.addEventListener('click', unlockTitleAudio, { passive: true });
window.addEventListener('keydown', unlockTitleAudio, { passive: true });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && sidAudio.ctx && sidAudio.ctx.state !== 'running') {
    sidAudio.ensureContext();
  }
});

// Auto-pause if a mobile user rotates to portrait mid-flight
const portraitQuery = window.matchMedia?.('(pointer: coarse) and (orientation: portrait)');
if (portraitQuery) {
  const onPortraitChange = () => {
    if (portraitQuery.matches && state === 'playing') {
      togglePause();
    }
    resetTouchStick();
    renderer3d.resize();
    hud.resize();
  };
  portraitQuery.addEventListener?.('change', onPortraitChange);
}

// Fixed-timestep animation loop
const MAX_SUB_DT = 1 / 120;
let lastTime = performance.now();

function handleGamepadActions(gp) {
  if (!gp) return;
  if ((netDialog && netDialog.open) || (guideDialog && guideDialog.open)) return;

  if (state === 'title') {
    const items = getTitleMenuItems();
    if (gp.navY !== 0) {
      sidAudio.ensureContext();
      stepMenuFocus(items, gp.navY);
      sidAudio.playTurn();
      renderOverlay();
      return;
    }
    if (gp.navX !== 0) {
      sidAudio.ensureContext();
      const focused = items[menuFocusIdx];
      if (focused && !focused.disabled && focused.onChange) focused.onChange(gp.navX);
      return;
    }
    if (gp.confirm || gp.pause) {
      startNewGame();
    }
    return;
  }

  if (state === 'confirm_menu') {
    if (gp.confirm) returnToMenu();
    else if (gp.back || gp.pause) cancelReturnToMenu();
    return;
  }
  if (state === 'confirm_restart') {
    if (gp.confirm) startNewGame();
    else if (gp.back || gp.pause) cancelReturnToMenu();
    return;
  }

  if (gp.camera) toggleCameraMode();
  if (gp.speed) cycleSimSpeed();
  if (gp.trim) {
    const lr = getLocalRacer();
    if (controlMode === 'set' && state === 'playing' && lr.state === 'flying') {
      lr.setBoost = 0;
      showBanner('TRIM SPEED', 1.0);
    }
  }
  if (gp.back) requestReturnToMenu();
  if (gp.pause && (state === 'playing' || state === 'paused')) togglePause();

  if (gp.confirm) {
    if (
      state === 'game_over' ||
      state === 'victory' ||
      (state === 'level_clear' && (gameMode === '2p_turn' || level.singleCourse))
    ) {
      if (!isNetGuest()) startNewGame();
    } else if (state === 'level_clear' && !level.singleCourse && gameMode !== '2p_turn') {
      if (!isNetGuest()) startNextLevel();
    } else if (state === 'flight_summary') {
      continueAfterSummary();
    } else if (state === 'turn_handoff') {
      beginPlayer2Turn();
    } else if (state === 'playing' && gameMode === '1p_pilot' && (glider.state === 'landed' || glider.state === 'crashed')) {
      resolvePilotRace(true);
    } else if (state === 'playing' && glider.state === 'ready') {
      launchRacers();
    } else if (state === 'paused') {
      togglePause();
    }
  }
}

function loop(now) {
  const dt = Math.min(0.12, (now - lastTime) / 1000);
  lastTime = now;

  gpState = gamepadManager.poll(dt);
  handleGamepadActions(gpState);

  if (state === 'title') {
    elapsed += dt;
    updateClouds(dt);
  } else {
    updateCameraLook(dt);
    if (state === 'playing') {
      const simDt = dt * getSimSpeed();
      elapsed += simDt;
      const steps = Math.max(1, Math.ceil(simDt / MAX_SUB_DT));
      const subDt = simDt / steps;
      for (let s = 0; s < steps; s++) {
        updatePlaying(subDt);
        if (state !== 'playing') break;
      }
    } else if (state === 'level_clear' && gameMode !== '2p_turn' && !level.singleCourse) {
      elapsed += dt;
      if (!isNetGuest()) {
        stateTimer += dt;
        if (stateTimer >= 8.0) startNextLevel();
      }
    } else {
      elapsed += dt;
    }
  }

  const localRacer = getLocalRacer();
  const remoteRacer = getRemoteRacer();
  const showOpp = gameMode === 'net_2p' || gameMode === '1p_pilot';
  const isTouchDevice = Boolean(
    window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0
  );

  // Hide mobile GO button once flying, when Guest cannot act (launch/results), or when paused by opponent
  if (touchAction) {
    const waitingToSkipAi =
      state === 'playing' &&
      gameMode === '1p_pilot' &&
      (localRacer.state === 'landed' || localRacer.state === 'crashed');
    const guestCannotAct =
      isNetGuest() && !(state === 'paused' && pausedBy === netManager.role);
    const hideGo =
      state === 'title' ||
      guestCannotAct ||
      (state === 'paused' && isPausedByOpponent()) ||
      (state === 'playing' && localRacer.state !== 'ready' && !waitingToSkipAi);
    touchAction.hidden = hideGo;
  }
  if (mobileBtnPause) {
    const canPause =
      (state === 'playing' && localRacer.state !== 'ready') ||
      (state === 'paused' && !isPausedByOpponent());
    mobileBtnPause.hidden = !canPause;
    mobileBtnPause.setAttribute('aria-pressed', String(state === 'paused'));
    mobileBtnPause.textContent = state === 'paused' ? '▶' : '⏸';
  }
  if (mobileBtnCam) {
    mobileBtnCam.hidden = state === 'title';
    mobileBtnCam.setAttribute('aria-pressed', String(renderer3d.cameraMode === 'chase'));
  }
  if (mobileBtnMenu) {
    mobileBtnMenu.hidden = state === 'title';
  }

  renderer3d.updateAndRender(level, localRacer, remoteRacer, {
    elapsed,
    dt,
    state,
    varioMode,
    showRemote: showOpp,
  });

  let touchBounds = null;
  if (isTouchDevice && hudCanvas && touchStickZone) {
    const cRect = hudCanvas.getBoundingClientRect();
    const sRect = touchStickZone.getBoundingClientRect();
    const stickTop = sRect.height > 0 ? sRect.top - cRect.top - 8 : cRect.height - 156;
    const actEl = touchControlsEl?.querySelector('.touch-actions');
    const aRect = actEl ? actEl.getBoundingClientRect() : null;
    const actTop = aRect && aRect.height > 0 ? aRect.top - cRect.top - 10 : cRect.height - 76;
    touchBounds =
      touchStickSide === 'right'
        ? { leftLimitY: actTop, rightLimitY: stickTop }
        : { leftLimitY: stickTop, rightLimitY: actTop };
  }

  hud.render({
    state,
    level,
    racer: localRacer,
    remoteRacer,
    showRemote: showOpp,
    elapsedTime,
    lives,
    gameMode,
    turnPlayer,
    pilotSkillLabel: getPilotSkill().label,
    varioMode,
    controlMode,
    invertedPitch,
    speedUnits,
    simSpeed: getSimSpeed(),
    showMiniMap,
    difficulty: getDifficulty(),
    bannerMsg,
    bannerTimer,
    lightningFlash,
    cameraMode: renderer3d.cameraMode,
    isTouchDevice,
    touchStickSide,
    touchBounds,
    isNetGuest: isNetGuest(),
  });

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);

// Register PWA Service Worker for Home Screen installability & fast cached loads
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
