// Native Browser Gamepad API manager: Bluetooth/USB controllers, analog sticks, menu nav & haptics

const DEADZONE = 0.13;
const NAV_INITIAL_DELAY = 0.32;
const NAV_REPEAT_DELAY = 0.14;

function applyDeadzone(raw, dz = DEADZONE) {
  const mag = Math.abs(raw);
  if (mag <= dz) return 0;
  const norm = (mag - dz) / (1 - dz);
  // Subtle curve for fine precision near center while reaching full authority at edge
  return Math.sign(raw) * Math.pow(norm, 1.3);
}

export class GamepadManager {
  constructor() {
    this.connectedName = '';
    this.prevButtons = [];
    this.navHoldDirX = 0;
    this.navHoldDirY = 0;
    this.navTimerX = 0;
    this.navTimerY = 0;
    this.rumbleCooldown = 0;
    this.onConnect = () => {};
    this.onDisconnect = () => {};

    window.addEventListener('gamepadconnected', (e) => {
      this.connectedName = e.gamepad?.id || 'Controller';
      this.onConnect(this.connectedName);
    });
    window.addEventListener('gamepaddisconnected', () => {
      const stillAny = this.getActiveGamepad();
      if (!stillAny) {
        this.connectedName = '';
        this.prevButtons = [];
        this.onDisconnect();
      }
    });
  }

  getActiveGamepad() {
    if (!navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) return pads[i];
    }
    return null;
  }

  pulseRumble(weak = 0.25, strong = 0.25, durationMs = 120) {
    const gp = this.getActiveGamepad();
    const act = gp?.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') return;
    try {
      act
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: Math.max(20, Math.round(durationMs)),
          weakMagnitude: Math.max(0, Math.min(1, weak)),
          strongMagnitude: Math.max(0, Math.min(1, strong)),
        })
        .catch(() => {});
    } catch {
      // Ignore browsers that reject rumble without user gesture
    }
  }

  /**
   * Poll active controller once per frame. Returns analog flight axes, look axes,
   * edge-triggered button actions, and menu navigation events.
   */
  poll(dt) {
    const gp = this.getActiveGamepad();
    if (!gp) {
      this.prevButtons = [];
      return null;
    }

    if (this.rumbleCooldown > 0) this.rumbleCooldown = Math.max(0, this.rumbleCooldown - dt);

    const btns = gp.buttons.map((b) => Boolean(b && (b.pressed || b.value > 0.5)));
    const justPressed = (idx) => Boolean(btns[idx] && !this.prevButtons[idx]);
    const held = (idx) => Boolean(btns[idx]);

    // Left stick: roll (axes[0]), pitch (axes[1], up is negative in Gamepad API)
    const lx = applyDeadzone(gp.axes[0] || 0);
    const ly = applyDeadzone(gp.axes[1] || 0);
    // Right stick: free-look / orbit camera
    const rx = applyDeadzone(gp.axes[2] || 0, 0.15);
    const ry = applyDeadzone(gp.axes[3] || 0, 0.15);

    // D-pad digital directions (standard mapping: 12=Up, 13=Down, 14=Left, 15=Right)
    const dpadX = (held(15) ? 1 : 0) - (held(14) ? 1 : 0);
    const dpadY = (held(13) ? 1 : 0) - (held(12) ? 1 : 0);

    // Combined menu navigation with smooth auto-repeat
    const navDirX = dpadX !== 0 ? dpadX : Math.abs(lx) > 0.55 ? Math.sign(lx) : 0;
    const navDirY = dpadY !== 0 ? dpadY : Math.abs(ly) > 0.55 ? Math.sign(ly) : 0;

    let navX = 0;
    if (navDirX !== this.navHoldDirX) {
      this.navHoldDirX = navDirX;
      this.navTimerX = NAV_INITIAL_DELAY;
      navX = navDirX;
    } else if (navDirX !== 0) {
      this.navTimerX -= dt;
      if (this.navTimerX <= 0) {
        this.navTimerX = NAV_REPEAT_DELAY;
        navX = navDirX;
      }
    }

    let navY = 0;
    if (navDirY !== this.navHoldDirY) {
      this.navHoldDirY = navDirY;
      this.navTimerY = NAV_INITIAL_DELAY;
      navY = navDirY;
    } else if (navDirY !== 0) {
      this.navTimerY -= dt;
      if (this.navTimerY <= 0) {
        this.navTimerY = NAV_REPEAT_DELAY;
        navY = navDirY;
      }
    }

    const state = {
      // Analog flight controls
      rollAxis: lx !== 0 ? lx : dpadX, // -1 (left) .. +1 (right)
      rawPitchUpDown: ly !== 0 ? ly : dpadY, // -1 (stick up) .. +1 (stick down)
      // Right stick look-around
      lookYaw: -rx * 1.35,
      lookPitch: -ry * 0.65,
      // Shoulder bumpers for quick glance
      glanceL: held(4),
      glanceR: held(5),
      // Edge-triggered actions
      confirm: justPressed(0), // A / Cross
      back: justPressed(1), // B / Circle
      trim: justPressed(2) || justPressed(10), // X / Square or L3
      camera: justPressed(3), // Y / Triangle
      speed: justPressed(8), // Back / Share / Select
      pause: justPressed(9), // Start / Options
      // Menu nav pulses
      navX,
      navY,
    };

    this.prevButtons = btns;
    return state;
  }

  /**
   * Continuous subtle haptic feedback for stall buffet & rough turbulence/rotor.
   */
  updateFlightHaptics(racer, dt) {
    if (racer.state !== 'flying') return;
    if (this.rumbleCooldown > 0) return;

    const buffet = racer.buffetAmount || 0;
    const rotor = racer.activeRidge < -1.5 ? Math.min(1, (-racer.activeRidge - 1.5) / 4) : 0;
    const charge = racer.staticCharge > 0.55 ? (racer.staticCharge - 0.55) * 1.2 : 0;

    if (buffet > 0.1 || rotor > 0.15 || charge > 0.1) {
      const weak = Math.min(0.65, buffet * 0.55 + rotor * 0.35 + charge * 0.4);
      const strong = Math.min(0.5, buffet * 0.45 + rotor * 0.25);
      this.pulseRumble(weak, strong, 95);
      this.rumbleCooldown = 0.09;
    }
  }
}

export const gamepadManager = new GamepadManager();
