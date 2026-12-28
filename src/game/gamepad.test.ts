import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRadialDeadzone,
  createEmptyActionState,
  DEFAULT_GAMEPAD_DEADZONE,
  evaluateTriggerHysteresis,
  GAMEPAD_BUTTON,
  GamepadAdapter,
  GamepadLike,
  MENU_REPEAT_INITIAL_DELAY_MS,
  MENU_REPEAT_INTERVAL_MS,
  resolveGamepadAdsState,
  selectPreferredGamepad,
  shouldIgnoreAccidentalTouch,
  shouldShowTouchControls,
  stepGamepadSprintLatch,
  stepMenuRepeatDirection,
} from './gamepad';

function makeMockGamepad(overrides: Partial<GamepadLike> = {}): GamepadLike {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
  return {
    id: 'GameSir-G8+ (STANDARD GAMEPAD Vendor: 3537 Product: 1020)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons,
    ...overrides,
  };
}

function setBtn(gp: GamepadLike, idx: number, pressed: boolean, value = pressed ? 1 : 0): void {
  const mutable = gp.buttons as { pressed: boolean; value: number }[];
  mutable[idx] = { pressed, value };
}

test('Radial deadzone zeroes inner zone, smoothly rescales 0..1, and clamps diagonal to unit circle', () => {
  // Inside default 0.12 deadzone -> exact (0, 0)
  const inside = applyRadialDeadzone(0.08, -0.08, DEFAULT_GAMEPAD_DEADZONE);
  assert.equal(inside.x, 0);
  assert.equal(inside.y, 0);

  // On boundary (0.12) -> exact (0, 0)
  const boundary = applyRadialDeadzone(0.12, 0, 0.12);
  assert.equal(boundary.x, 0);
  assert.equal(boundary.y, 0);

  // Halfway between 0.12 and 1.0 -> 0.56 maps smoothly to 0.50
  const mid = applyRadialDeadzone(0.56, 0, 0.12);
  assert.ok(Math.abs(mid.x - 0.5) < 1e-6, `Expected 0.5, got ${mid.x}`);
  assert.equal(mid.y, 0);

  // Full deflection -> 1.0
  const full = applyRadialDeadzone(0, -1.0, 0.12);
  assert.equal(full.x, 0);
  assert.ok(Math.abs(full.y - -1.0) < 1e-6);

  // Square-gate diagonal (1, 1) -> clamped to unit circle magnitude 1.0
  const diag = applyRadialDeadzone(1, 1, 0.12);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1.0) < 1e-6);
  assert.ok(Math.abs(diag.x - diag.y) < 1e-6);

  // Configurable deadzone (0.25)
  const custom = applyRadialDeadzone(0.2, 0, 0.25);
  assert.equal(custom.x, 0);
  const customOut = applyRadialDeadzone(0.625, 0, 0.25);
  assert.ok(Math.abs(customOut.x - 0.5) < 1e-6);
});

test('Analog trigger hysteresis engages at >= 0.35 and releases only at <= 0.20', () => {
  assert.equal(evaluateTriggerHysteresis(0.34, false), false);
  assert.equal(evaluateTriggerHysteresis(0.35, false), true);
  // Stays held inside hysteresis band (0.21..0.34)
  assert.equal(evaluateTriggerHysteresis(0.25, true), true);
  assert.equal(evaluateTriggerHysteresis(0.201, true), true);
  // Releases at <= 0.20
  assert.equal(evaluateTriggerHysteresis(0.2, true), false);
  assert.equal(evaluateTriggerHysteresis(0.05, true), false);
});

test('Frame-by-frame edge detection fires pressed once, holds cleanly, and fires released once without spam', () => {
  const gp = makeMockGamepad();
  const adapter = new GamepadAdapter({
    enabled: true,
    getGamepads: () => [gp],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(gp);

  // Frame 1: idle
  let st = adapter.poll(16);
  assert.equal(st.jump.pressed, false);
  assert.equal(st.jump.held, false);
  assert.equal(st.jump.released, false);

  // Frame 2: press A/Cross + half-pull RT trigger (>= 0.35)
  setBtn(gp, GAMEPAD_BUTTON.A_CROSS, true, 1);
  setBtn(gp, GAMEPAD_BUTTON.RT_R2, true, 0.42);
  st = adapter.poll(16);
  assert.equal(st.jump.pressed, true);
  assert.equal(st.jump.held, true);
  assert.equal(st.jump.released, false);
  assert.equal(st.uiConfirm.pressed, true);
  assert.equal(st.fire.pressed, true);
  assert.equal(st.fire.held, true);
  assert.ok(Math.abs(st.fireValue - 0.42) < 1e-6);

  // Frame 3: keep holding A/Cross, ease RT to 0.25 (still above 0.20 release threshold)
  setBtn(gp, GAMEPAD_BUTTON.RT_R2, false, 0.25);
  st = adapter.poll(16);
  assert.equal(st.jump.pressed, false); // never spams while held
  assert.equal(st.jump.held, true);
  assert.equal(st.jump.released, false);
  assert.equal(st.fire.pressed, false);
  assert.equal(st.fire.held, true); // hysteresis keeps trigger engaged

  // Frame 4: release A/Cross and drop RT to 0.18 (<= 0.20)
  setBtn(gp, GAMEPAD_BUTTON.A_CROSS, false, 0);
  setBtn(gp, GAMEPAD_BUTTON.RT_R2, false, 0.18);
  st = adapter.poll(16);
  assert.equal(st.jump.pressed, false);
  assert.equal(st.jump.held, false);
  assert.equal(st.jump.released, true);
  assert.equal(st.fire.pressed, false);
  assert.equal(st.fire.held, false);
  assert.equal(st.fire.released, true);

  // Frame 5: released edge clears on next frame
  st = adapter.poll(16);
  assert.equal(st.jump.released, false);
  assert.equal(st.fire.released, false);
});

test('Disabling or hiding page stops polling cleanly, zeroes velocity immediately, and preserves connection state', () => {
  const gp = makeMockGamepad({ axes: [0.8, -0.7, 0.6, -0.5] });
  let hidden = false;
  let pollCount = 0;

  const adapter = new GamepadAdapter({
    enabled: true,
    getGamepads: () => {
      pollCount += 1;
      return [gp];
    },
    isDocumentHidden: () => hidden,
  });
  adapter.handleConnected(gp);
  pollCount = 0;

  // Active poll populates movement & aim
  let st = adapter.poll(16);
  assert.equal(pollCount, 1);
  assert.ok(st.moveX > 0.5);
  assert.ok(st.moveY > 0.4); // inverted stick Y -> +1 forward
  assert.ok(st.aimX > 0.4);
  assert.equal(st.hasActiveInput, true);

  // Toggle disabled: stops polling AND zeroes outputs WITHOUT disconnecting
  adapter.setEnabled(false);
  assert.equal(adapter.isConnected(), true);
  assert.equal(adapter.isPollingActive(), false);
  assert.equal(adapter.state.moveX, 0);
  assert.equal(adapter.state.moveY, 0);
  assert.equal(adapter.state.aimX, 0);
  assert.equal(adapter.state.aimY, 0);

  const countBeforeDisabledPoll = pollCount;
  st = adapter.poll(16);
  assert.equal(pollCount, countBeforeDisabledPoll, 'Must not call getGamepads() while disabled');
  assert.equal(st.moveX, 0);
  assert.equal(st.hasActiveInput, false);

  // Toggle back on: resumes cleanly on the still-connected controller
  adapter.setEnabled(true);
  st = adapter.poll(16);
  assert.equal(pollCount, countBeforeDisabledPoll + 1);
  assert.ok(st.moveX > 0.5);

  // Page hidden: stops polling and zeroes immediately
  hidden = true;
  const countBeforeHidden = pollCount;
  st = adapter.poll(16);
  assert.equal(pollCount, countBeforeHidden, 'Must not call getGamepads() while document hidden');
  assert.equal(st.moveX, 0);
  assert.equal(st.aimX, 0);
  assert.equal(adapter.isPollingActive(), false);

  // Stick returning inside deadzone zeroes immediately
  hidden = false;
  (gp.axes as number[])[0] = 0.05;
  (gp.axes as number[])[1] = -0.04;
  (gp.axes as number[])[2] = 0.02;
  (gp.axes as number[])[3] = 0.01;
  st = adapter.poll(16);
  assert.equal(st.moveX, 0);
  assert.equal(st.moveY, 0);
  assert.equal(st.aimX, 0);
  assert.equal(st.aimY, 0);
});

test('Prioritizes mapping === "standard" and falls back to axes[6..7] D-pad on non-standard Android HID', () => {
  const hidPad = makeMockGamepad({
    id: 'Android HID Controller',
    index: 0,
    mapping: '',
    axes: [0, 0, 0, 0, -1, -1, -1, 1], // axes[6] = -1 (left), axes[7] = +1 (down)
  });
  const standardPad = makeMockGamepad({
    id: 'GameSir-G8',
    index: 1,
    mapping: 'standard',
  });

  // When both exist, standard mapping wins
  const chosen = selectPreferredGamepad([hidPad, standardPad], 0);
  assert.equal(chosen?.index, 1);

  // When only non-standard HID pad exists, axes[6..7] D-pad fallback works at 0.5 threshold
  const adapter = new GamepadAdapter({
    enabled: true,
    getGamepads: () => [hidPad],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(hidPad);
  const st = adapter.poll(16);
  assert.equal(st.dpadLeft.pressed, true);
  assert.equal(st.dpadDown.pressed, true);
  assert.equal(st.dpadRight.held, false);
  assert.equal(st.dpadUp.held, false);
});

test('Menu navigation repeat fires immediately, waits 350ms initial delay, then repeats every 120ms', () => {
  const dir = { heldMs: 0, hasRepeated: false, wasActive: false };

  // Initial press fires immediately
  assert.equal(stepMenuRepeatDirection(dir, true, 16), true);

  // Holding below 350ms does not re-trigger
  assert.equal(stepMenuRepeatDirection(dir, true, 200), false);
  assert.equal(stepMenuRepeatDirection(dir, true, 140), false);

  // Crossing 350ms triggers first repeat
  assert.equal(stepMenuRepeatDirection(dir, true, 20), true);

  // Below 120ms does not trigger
  assert.equal(stepMenuRepeatDirection(dir, true, 100), false);

  // Crossing 120ms triggers next repeat
  assert.equal(stepMenuRepeatDirection(dir, true, 20), true);
  assert.equal(MENU_REPEAT_INITIAL_DELAY_MS, 350);
  assert.equal(MENU_REPEAT_INTERVAL_MS, 120);

  // Release resets cleanly so next press fires immediately again
  assert.equal(stepMenuRepeatDirection(dir, false, 16), false);
  assert.equal(stepMenuRepeatDirection(dir, true, 16), true);
});

test('Seamless touch fallback hides touch controls on gamepad activity and restores immediately on touch, toggle off, or disconnect', () => {
  // Desktop mode never shows touch controls
  assert.equal(shouldShowTouchControls('desktop', true, false, 'desktop'), false);
  assert.equal(shouldShowTouchControls('desktop', true, true, 'gamepad'), false);

  // Touch mode with active enabled controller hides touch controls
  assert.equal(shouldShowTouchControls('touch', true, true, 'gamepad'), false);

  // Any touchstart/pointerdown sets lastInputSource = 'touch' -> touch controls return immediately
  assert.equal(shouldShowTouchControls('touch', true, true, 'touch'), true);

  // Toggling gamepadEnabled off returns touch controls immediately even if lastInputSource was 'gamepad'
  assert.equal(shouldShowTouchControls('touch', false, true, 'gamepad'), true);

  // Disconnecting gamepad returns touch controls immediately even if lastInputSource was 'gamepad'
  assert.equal(shouldShowTouchControls('touch', true, false, 'gamepad'), true);
});

test('Optional dual-rumble haptics invokes playEffect safely and falls back silently when unavailable', () => {
  let calledType = '';
  let calledDuration = 0;
  const gpWithHaptics = makeMockGamepad({
    vibrationActuator: {
      playEffect: (type, params) => {
        calledType = type;
        calledDuration = params?.duration ?? 0;
        return Promise.resolve('complete');
      },
    },
  });

  const adapter = new GamepadAdapter({
    enabled: true,
    getGamepads: () => [gpWithHaptics],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(gpWithHaptics);
  adapter.rumble(65, 0.3, 0.6);
  assert.equal(calledType, 'dual-rumble');
  assert.equal(calledDuration, 65);

  // Silent fallback when vibrationActuator throws
  const gpBroken = makeMockGamepad({
    vibrationActuator: {
      playEffect: () => {
        throw new Error('Not supported');
      },
    },
  });
  const adapterBroken = new GamepadAdapter({
    enabled: true,
    getGamepads: () => [gpBroken],
    isDocumentHidden: () => false,
  });
  adapterBroken.handleConnected(gpBroken);
  assert.doesNotThrow(() => adapterBroken.rumble(50, 0.4, 0.4));
});

test('Non-standard HID trigger axis resting at 0 stays released (not stuck at 0.5) and clearAllState resets cleanly', () => {
  const hidPad = makeMockGamepad({
    id: 'Android HID Controller',
    mapping: '',
    axes: [0, 0, 0, 0, 0, 0, 0, 0], // axes[4..5] resting at 0
  });
  const adapter = new GamepadAdapter({
    enabled: true,
    getGamepads: () => [hidPad],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(hidPad);

  // Frame 1: resting at 0 must NOT map to 0.5 or engage LT/RT
  let st = adapter.poll(16);
  assert.equal(st.adsValue, 0);
  assert.equal(st.fireValue, 0);
  assert.equal(st.ads.held, false);
  assert.equal(st.fire.held, false);

  // Frame 2: deflect RT axis past rest epsilon -> engages cleanly
  (hidPad.axes as number[])[5] = 0.85;
  st = adapter.poll(16);
  assert.ok(st.fireValue >= 0.8);
  assert.equal(st.fire.held, true);
  assert.equal(st.ads.held, false);

  // Frame 3: clearAllState() resets trigger calibration and chord/button state
  adapter.clearAllState();
  assert.equal(adapter.state.fire.held, false);
  assert.equal(adapter.state.ads.held, false);
  assert.equal(adapter.state.fireValue, 0);

  // Frame 4: resting at 0 again stays released
  (hidPad.axes as number[])[5] = 0;
  st = adapter.poll(16);
  assert.equal(st.fireValue, 0);
  assert.equal(st.fire.held, false);
});

test('LB+RB pressed within 100ms fires ultimate.pressed only with zero single tactical/grenade misfires', () => {
  const gp = makeMockGamepad();
  const adapter = new GamepadAdapter({
    enabled: true,
    chordWindowMs: 100,
    getGamepads: () => [gp],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(gp);

  // Frame 1: press LB alone -> buffered, no tactical misfire
  setBtn(gp, GAMEPAD_BUTTON.LB_L1, true, 1);
  let st = adapter.poll(16);
  assert.equal(st.tactical.pressed, false);
  assert.equal(st.grenade.pressed, false);
  assert.equal(st.ultimate.pressed, false);

  // Frame 2 (48ms later, within 100ms window): press RB -> fires ultimate only
  setBtn(gp, GAMEPAD_BUTTON.RB_R1, true, 1);
  st = adapter.poll(48);
  assert.equal(st.ultimate.pressed, true);
  assert.equal(st.tactical.pressed, false);
  assert.equal(st.grenade.pressed, false);

  // Frame 3: staggered release (release LB first, RB still held) must NOT misfire grenade
  setBtn(gp, GAMEPAD_BUTTON.LB_L1, false, 0);
  st = adapter.poll(16);
  assert.equal(st.ultimate.pressed, false);
  assert.equal(st.grenade.pressed, false);
  assert.equal(st.tactical.pressed, false);

  // Frame 4: release RB -> chord resets cleanly
  setBtn(gp, GAMEPAD_BUTTON.RB_R1, false, 0);
  st = adapter.poll(16);
  assert.equal(st.grenade.pressed, false);
  assert.equal(st.tactical.pressed, false);
});

test('Single LB or RB fires tactical/grenade cleanly once 100ms chord window expires or on quick release', () => {
  const gp = makeMockGamepad();
  const adapter = new GamepadAdapter({
    enabled: true,
    chordWindowMs: 100,
    getGamepads: () => [gp],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(gp);

  // Single LB held past 100ms window -> fires tactical.pressed once
  setBtn(gp, GAMEPAD_BUTTON.LB_L1, true, 1);
  let st = adapter.poll(16);
  assert.equal(st.tactical.pressed, false);
  st = adapter.poll(100);
  assert.equal(st.tactical.pressed, true);
  assert.equal(st.ultimate.pressed, false);

  // Release LB, then quick-tap RB (press + release before 100ms) -> fires grenade on release
  setBtn(gp, GAMEPAD_BUTTON.LB_L1, false, 0);
  adapter.poll(16);
  setBtn(gp, GAMEPAD_BUTTON.RB_R1, true, 1);
  st = adapter.poll(16);
  assert.equal(st.grenade.pressed, false);
  setBtn(gp, GAMEPAD_BUTTON.RB_R1, false, 0);
  st = adapter.poll(16);
  assert.equal(st.grenade.pressed, true);
  assert.equal(st.ultimate.pressed, false);
});

test('resolveGamepadAdsState exits ADS immediately on LT release in Hold mode and latches in Toggle mode', () => {
  // Hold mode: releasing LT exits ADS immediately
  const holdPressed = resolveGamepadAdsState('hold', { pressed: true, held: true, released: false }, false);
  assert.equal(holdPressed.active, true);
  const holdReleased = resolveGamepadAdsState('hold', { pressed: false, held: false, released: true }, false);
  assert.equal(holdReleased.active, false);

  // Toggle mode: press toggles on, release stays on, second press toggles off
  const tog1 = resolveGamepadAdsState('toggle', { pressed: true, held: true, released: false }, false);
  assert.equal(tog1.active, true);
  const togHold = resolveGamepadAdsState('toggle', { pressed: false, held: false, released: true }, tog1.nextToggleActive);
  assert.equal(togHold.active, true);
  const tog2 = resolveGamepadAdsState('toggle', { pressed: true, held: true, released: false }, togHold.nextToggleActive);
  assert.equal(tog2.active, false);
});

test('stepGamepadSprintLatch latches on forward push, stays latched on diagonal forward, and unlatches when <= 0.1', () => {
  // Latch on straight forward
  let latched = stepGamepadSprintLatch(false, true, 0, 0.9, true);
  assert.equal(latched, true);

  // Stays latched on diagonal forward deflection (e.g. moveX = 0.75, moveY = 0.22 and 0.6, 0.15)
  latched = stepGamepadSprintLatch(latched, false, 0.75, 0.22, true);
  assert.equal(latched, true);
  latched = stepGamepadSprintLatch(latched, false, 0.6, 0.15, true);
  assert.equal(latched, true);

  // Unlatches when stick drops to strafe/backward/idle (moveY <= 0.1)
  latched = stepGamepadSprintLatch(latched, false, 0.8, 0.05, true);
  assert.equal(latched, false);
});

test('Separate left/right stick deadzones and accidental touch guard during active gamepad input', () => {
  const gp = makeMockGamepad({
    axes: [0.15, 0, 0.15, 0], // both sticks at 0.15
  });
  const adapter = new GamepadAdapter({
    enabled: true,
    leftDeadzone: 0.08,
    rightDeadzone: 0.22,
    getGamepads: () => [gp],
    isDocumentHidden: () => false,
  });
  adapter.handleConnected(gp);

  const st = adapter.poll(16);
  assert.ok(st.moveX > 0, 'Left stick 0.15 should pass 0.08 leftDeadzone');
  assert.equal(st.aimX, 0, 'Right stick 0.15 should be clamped by 0.22 rightDeadzone');

  // Accidental touch ignored during active gamepad motion
  assert.equal(shouldIgnoreAccidentalTouch('gamepad', true, true, st, 10), true);

  // Idle gamepad after grace period allows intentional touch fallback
  const idle = createEmptyActionState();
  assert.equal(shouldIgnoreAccidentalTouch('gamepad', true, true, idle, 500), false);
});
