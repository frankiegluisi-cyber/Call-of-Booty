import type { ControlMode } from './state';

export const GAMEPAD_ENABLED_STORAGE_KEY = 'gamepadEnabled';
export const GAMEPAD_DEADZONE_STORAGE_KEY = 'gamepadDeadzone';
export const GAMEPAD_LEFT_DEADZONE_STORAGE_KEY = 'gamepadLeftDeadzone';
export const GAMEPAD_RIGHT_DEADZONE_STORAGE_KEY = 'gamepadRightDeadzone';
export const GAMEPAD_ADS_MODE_STORAGE_KEY = 'gamepadAdsMode';
export const GAMEPAD_CROUCH_MODE_STORAGE_KEY = 'gamepadCrouchMode';
export const GAMEPAD_ADS_SENS_SCALE_STORAGE_KEY = 'gamepadAdsSensScale';

export const DEFAULT_GAMEPAD_DEADZONE = 0.12;
export const MIN_GAMEPAD_DEADZONE = 0.04;
export const MAX_GAMEPAD_DEADZONE = 0.3;

export type AdsMode = 'hold' | 'toggle';
export type CrouchMode = 'toggle' | 'hold';

export const DEFAULT_ADS_MODE: AdsMode = 'hold';
export const DEFAULT_CROUCH_MODE: CrouchMode = 'toggle';
export const DEFAULT_GAMEPAD_ADS_SENS_SCALE = 0.65;
export const MIN_GAMEPAD_ADS_SENS_SCALE = 0.25;
export const MAX_GAMEPAD_ADS_SENS_SCALE = 1.0;

export const BUMPER_CHORD_WINDOW_MS = 100;
export const HID_TRIGGER_AXIS_REST_EPSILON = 0.08;

export const TRIGGER_PRESS_THRESHOLD = 0.35;
export const TRIGGER_RELEASE_THRESHOLD = 0.2;
export const HID_DPAD_AXIS_THRESHOLD = 0.5;
export const MENU_STICK_THRESHOLD = 0.55;

export const MENU_REPEAT_INITIAL_DELAY_MS = 350;
export const MENU_REPEAT_INTERVAL_MS = 120;

export type InputSource = 'touch' | 'gamepad' | 'desktop';

/** Standard W3C / GameSir Galileo G8 & G8+ button indices */
export const GAMEPAD_BUTTON = {
  A_CROSS: 0,
  B_CIRCLE: 1,
  X_SQUARE: 2,
  Y_TRIANGLE: 3,
  LB_L1: 4,
  RB_R1: 5,
  LT_L2: 6,
  RT_R2: 7,
  VIEW_SELECT: 8,
  MENU_PAUSE: 9,
  L3_SPRINT: 10,
  R3_MELEE: 11,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
} as const;

export interface ButtonEdgeState {
  pressed: boolean;
  held: boolean;
  released: boolean;
}

export interface GamepadActionState {
  /** Left stick horizontal (-1 left .. +1 right) */
  moveX: number;
  /** Left stick vertical (-1 back .. +1 forward) */
  moveY: number;
  /** Right stick horizontal (-1 left .. +1 right) */
  aimX: number;
  /** Right stick vertical (-1 up .. +1 down) */
  aimY: number;
  /** Analog LT/L2 value (0.0 .. 1.0) */
  adsValue: number;
  /** Analog RT/R2 value (0.0 .. 1.0) */
  fireValue: number;

  fire: ButtonEdgeState;
  ads: ButtonEdgeState;
  reload: ButtonEdgeState;
  interact: ButtonEdgeState;
  jump: ButtonEdgeState;
  crouch: ButtonEdgeState;
  swap: ButtonEdgeState;
  grenade: ButtonEdgeState;
  tactical: ButtonEdgeState;
  ultimate: ButtonEdgeState;
  sprint: ButtonEdgeState;
  melee: ButtonEdgeState;
  pause: ButtonEdgeState;
  back: ButtonEdgeState;
  view: ButtonEdgeState;
  uiConfirm: ButtonEdgeState;
  uiCancel: ButtonEdgeState;

  dpadUp: ButtonEdgeState;
  dpadDown: ButtonEdgeState;
  dpadLeft: ButtonEdgeState;
  dpadRight: ButtonEdgeState;

  /** Rate-limited menu navigation pulses (350ms initial delay, 120ms repeat) */
  navUp: boolean;
  navDown: boolean;
  navLeft: boolean;
  navRight: boolean;

  /** True if any stick, trigger, or button is currently active on this frame */
  hasActiveInput: boolean;
}

/** Minimal structural Gamepad shape so tests and non-standard HID drivers work cleanly */
export interface GamepadLike {
  readonly id: string;
  readonly index: number;
  readonly connected: boolean;
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  readonly vibrationActuator?: {
    playEffect?: (
      type: string,
      params?: {
        startDelay?: number;
        duration?: number;
        weakMagnitude?: number;
        strongMagnitude?: number;
      }
    ) => Promise<string> | void;
  } | null;
}

export interface StickVector {
  x: number;
  y: number;
}

export interface MenuRepeatDirectionState {
  heldMs: number;
  hasRepeated: boolean;
  wasActive: boolean;
}

export interface MenuRepeatTracker {
  up: MenuRepeatDirectionState;
  down: MenuRepeatDirectionState;
  left: MenuRepeatDirectionState;
  right: MenuRepeatDirectionState;
}

export function createButtonEdgeState(): ButtonEdgeState {
  return { pressed: false, held: false, released: false };
}

export function createEmptyActionState(): GamepadActionState {
  return {
    moveX: 0,
    moveY: 0,
    aimX: 0,
    aimY: 0,
    adsValue: 0,
    fireValue: 0,
    fire: createButtonEdgeState(),
    ads: createButtonEdgeState(),
    reload: createButtonEdgeState(),
    interact: createButtonEdgeState(),
    jump: createButtonEdgeState(),
    crouch: createButtonEdgeState(),
    swap: createButtonEdgeState(),
    grenade: createButtonEdgeState(),
    tactical: createButtonEdgeState(),
    ultimate: createButtonEdgeState(),
    sprint: createButtonEdgeState(),
    melee: createButtonEdgeState(),
    pause: createButtonEdgeState(),
    back: createButtonEdgeState(),
    view: createButtonEdgeState(),
    uiConfirm: createButtonEdgeState(),
    uiCancel: createButtonEdgeState(),
    dpadUp: createButtonEdgeState(),
    dpadDown: createButtonEdgeState(),
    dpadLeft: createButtonEdgeState(),
    dpadRight: createButtonEdgeState(),
    navUp: false,
    navDown: false,
    navLeft: false,
    navRight: false,
    hasActiveInput: false,
  };
}

function resetEdge(e: ButtonEdgeState): void {
  e.pressed = false;
  e.held = false;
  e.released = false;
}

export function resetActionState(state: GamepadActionState): void {
  state.moveX = 0;
  state.moveY = 0;
  state.aimX = 0;
  state.aimY = 0;
  state.adsValue = 0;
  state.fireValue = 0;
  resetEdge(state.fire);
  resetEdge(state.ads);
  resetEdge(state.reload);
  resetEdge(state.interact);
  resetEdge(state.jump);
  resetEdge(state.crouch);
  resetEdge(state.swap);
  resetEdge(state.grenade);
  resetEdge(state.tactical);
  resetEdge(state.ultimate);
  resetEdge(state.sprint);
  resetEdge(state.melee);
  resetEdge(state.pause);
  resetEdge(state.back);
  resetEdge(state.view);
  resetEdge(state.uiConfirm);
  resetEdge(state.uiCancel);
  resetEdge(state.dpadUp);
  resetEdge(state.dpadDown);
  resetEdge(state.dpadLeft);
  resetEdge(state.dpadRight);
  state.navUp = false;
  state.navDown = false;
  state.navLeft = false;
  state.navRight = false;
  state.hasActiveInput = false;
}

export function createMenuRepeatTracker(): MenuRepeatTracker {
  return {
    up: { heldMs: 0, hasRepeated: false, wasActive: false },
    down: { heldMs: 0, hasRepeated: false, wasActive: false },
    left: { heldMs: 0, hasRepeated: false, wasActive: false },
    right: { heldMs: 0, hasRepeated: false, wasActive: false },
  };
}

export function resetMenuRepeatTracker(tracker: MenuRepeatTracker): void {
  tracker.up.heldMs = 0;
  tracker.up.hasRepeated = false;
  tracker.up.wasActive = false;
  tracker.down.heldMs = 0;
  tracker.down.hasRepeated = false;
  tracker.down.wasActive = false;
  tracker.left.heldMs = 0;
  tracker.left.hasRepeated = false;
  tracker.left.wasActive = false;
  tracker.right.heldMs = 0;
  tracker.right.hasRepeated = false;
  tracker.right.wasActive = false;
}

/**
 * Pure radial deadzone with smooth 0.0 -> 1.0 rescaling and unit-circle clamping.
 * Writes into a reusable output vector so polling remains zero-allocation.
 */
export function applyRadialDeadzone(
  rawX: number,
  rawY: number,
  deadzone: number = DEFAULT_GAMEPAD_DEADZONE,
  out: StickVector = { x: 0, y: 0 }
): StickVector {
  if (!Number.isFinite(rawX) || !Number.isFinite(rawY)) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const dz = Math.max(0, Math.min(0.95, deadzone));
  const mag = Math.hypot(rawX, rawY);
  if (mag <= dz || mag <= 1e-6) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const clampedMag = Math.min(1, mag);
  const rescaled = (clampedMag - dz) / (1 - dz);
  const scale = rescaled / mag;
  out.x = rawX * scale;
  out.y = rawY * scale;
  return out;
}

/**
 * Analog trigger hysteresis: engages at >= 0.35, releases at <= 0.20.
 */
export function evaluateTriggerHysteresis(
  analogValue: number,
  wasHeld: boolean,
  pressThreshold: number = TRIGGER_PRESS_THRESHOLD,
  releaseThreshold: number = TRIGGER_RELEASE_THRESHOLD
): boolean {
  const val = Number.isFinite(analogValue) ? Math.max(0, Math.min(1, analogValue)) : 0;
  if (wasHeld) {
    return val > releaseThreshold;
  }
  return val >= pressThreshold;
}

/**
 * Steps a single menu repeat direction (350ms initial delay, 120ms subsequent repeat).
 */
export function stepMenuRepeatDirection(
  state: MenuRepeatDirectionState,
  active: boolean,
  dtMs: number,
  initialDelayMs: number = MENU_REPEAT_INITIAL_DELAY_MS,
  repeatIntervalMs: number = MENU_REPEAT_INTERVAL_MS
): boolean {
  if (!active) {
    state.heldMs = 0;
    state.hasRepeated = false;
    state.wasActive = false;
    return false;
  }

  if (!state.wasActive) {
    state.wasActive = true;
    state.heldMs = 0;
    state.hasRepeated = false;
    return true;
  }

  const safeDt = dtMs > 0 && Number.isFinite(dtMs) ? dtMs : 0;
  state.heldMs += safeDt;

  if (!state.hasRepeated) {
    if (state.heldMs >= initialDelayMs) {
      state.hasRepeated = true;
      state.heldMs -= initialDelayMs;
      return true;
    }
    return false;
  }

  if (state.heldMs >= repeatIntervalMs) {
    state.heldMs %= repeatIntervalMs;
    return true;
  }
  return false;
}

/**
 * Selects the best connected gamepad:
 * 1. Prioritizes `mapping === "standard"` (GameSir G8 / G8+ XInput, DS4, Switch/HID standard).
 * 2. Preserves preferredIndex if still connected and matching priority tier.
 * 3. Falls back gracefully to non-standard Android HID / XInput pads if no standard pad is present.
 */
export function selectPreferredGamepad(
  pads: readonly (GamepadLike | null | undefined)[],
  preferredIndex: number | null = null
): GamepadLike | null {
  let preferredStandard: GamepadLike | null = null;
  let firstStandard: GamepadLike | null = null;
  let preferredFallback: GamepadLike | null = null;
  let firstFallback: GamepadLike | null = null;

  for (let i = 0; i < pads.length; i++) {
    const gp = pads[i];
    if (!gp || !gp.connected) continue;
    const isStandard = gp.mapping === 'standard';
    if (isStandard) {
      if (preferredIndex !== null && gp.index === preferredIndex) {
        preferredStandard = gp;
      }
      if (!firstStandard) firstStandard = gp;
    } else {
      if (preferredIndex !== null && gp.index === preferredIndex) {
        preferredFallback = gp;
      }
      if (!firstFallback) firstFallback = gp;
    }
  }

  return preferredStandard ?? firstStandard ?? preferredFallback ?? firstFallback;
}

/**
 * Determines whether on-screen touch controls should be shown.
 * - Always hidden on desktop control mode.
 * - Immediately shown on touch mode when gamepad is disabled or disconnected.
 * - Dynamically hidden when gamepad is enabled, connected, and was the last active input source.
 */
export function shouldShowTouchControls(
  controlMode: ControlMode,
  gamepadEnabled: boolean,
  gamepadConnected: boolean,
  lastInputSource: InputSource
): boolean {
  if (controlMode !== 'touch') return false;
  if (!gamepadEnabled || !gamepadConnected) return true;
  return lastInputSource !== 'gamepad';
}

function readButtonPressed(gp: GamepadLike, idx: number): boolean {
  const btn = gp.buttons[idx];
  return Boolean(btn && (btn.pressed || btn.value >= 0.5));
}

export interface TriggerAxisCalibration {
  seen: boolean;
  baseline: number;
  activated: boolean;
}

export function createTriggerAxisCalibration(): TriggerAxisCalibration {
  return { seen: false, baseline: 0, activated: false };
}

export function resetTriggerAxisCalibration(cal: TriggerAxisCalibration): void {
  cal.seen = false;
  cal.baseline = 0;
  cal.activated = false;
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

export function readTriggerValue(
  gp: GamepadLike,
  btnIdx: number,
  fallbackAxisIdx: number,
  cal?: TriggerAxisCalibration
): number {
  const btn = gp.buttons[btnIdx];
  if (btn) {
    const v = Number.isFinite(btn.value) ? btn.value : 0;
    if (v > 0) return clamp01(v);
    if (btn.pressed) return 1;
  }
  if (gp.mapping !== 'standard' && gp.axes.length > fallbackAxisIdx) {
    const rawAxis = gp.axes[fallbackAxisIdx];
    if (!Number.isFinite(rawAxis)) return 0;

    if (cal) {
      if (!cal.seen) {
        cal.seen = true;
        cal.baseline = rawAxis;
        if (rawAxis <= -0.85) {
          cal.activated = true;
        } else {
          cal.activated = false;
          return 0;
        }
      }
      if (!cal.activated) {
        if (Math.abs(rawAxis - cal.baseline) > HID_TRIGGER_AXIS_REST_EPSILON) {
          cal.activated = true;
          if (rawAxis <= -0.85) cal.baseline = -1;
        } else {
          return 0;
        }
      }
      if (rawAxis <= -0.85) {
        cal.baseline = -1;
      }
      if (cal.baseline <= -0.5) {
        return clamp01((rawAxis + 1) * 0.5);
      }
      return clamp01((rawAxis - cal.baseline) / Math.max(0.1, 1 - cal.baseline));
    }

    if (rawAxis < -0.5 || rawAxis > HID_TRIGGER_AXIS_REST_EPSILON) {
      return clamp01((rawAxis + 1) * 0.5);
    }
  }
  return 0;
}

export function resolveGamepadAdsState(
  adsMode: AdsMode,
  adsEdge: ButtonEdgeState,
  wasToggleActive: boolean
): { active: boolean; nextToggleActive: boolean } {
  if (adsMode === 'toggle') {
    const next = adsEdge.pressed ? !wasToggleActive : wasToggleActive;
    return { active: next, nextToggleActive: next };
  }
  return { active: adsEdge.held, nextToggleActive: false };
}

export function stepGamepadSprintLatch(
  wasLatched: boolean,
  sprintPressed: boolean,
  moveX: number,
  moveY: number,
  canContinueSprint: boolean
): boolean {
  const isMovingForward = moveY > 0.1 && Math.hypot(moveX, moveY) > 0.2;
  if (!canContinueSprint || !isMovingForward) return false;
  if (sprintPressed) return !wasLatched;
  return wasLatched;
}

export function shouldIgnoreAccidentalTouch(
  lastInputSource: InputSource,
  gamepadEnabled: boolean,
  gamepadConnected: boolean,
  gp: GamepadActionState,
  msSinceGamepadMotion: number
): boolean {
  if (lastInputSource !== 'gamepad' || !gamepadEnabled || !gamepadConnected) {
    return false;
  }
  const hasActiveStickOrTrigger =
    gp.moveX !== 0 ||
    gp.moveY !== 0 ||
    gp.aimX !== 0 ||
    gp.aimY !== 0 ||
    gp.ads.held ||
    gp.fire.held ||
    gp.adsValue > 0.1 ||
    gp.fireValue > 0.1;
  return hasActiveStickOrTrigger || msSinceGamepadMotion < 350;
}

function setEdge(out: ButtonEdgeState, curr: boolean, prev: boolean): void {
  out.pressed = curr && !prev;
  out.held = curr;
  out.released = !curr && prev;
}

export function loadGamepadEnabledSetting(): boolean {
  try {
    const raw = localStorage.getItem(GAMEPAD_ENABLED_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function saveGamepadEnabledSetting(enabled: boolean): void {
  try {
    localStorage.setItem(GAMEPAD_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function clampDeadzone(deadzone: number): number {
  return Math.max(
    MIN_GAMEPAD_DEADZONE,
    Math.min(MAX_GAMEPAD_DEADZONE, Math.round(deadzone * 100) / 100)
  );
}

export function loadGamepadDeadzoneSetting(): number {
  try {
    const raw = localStorage.getItem(GAMEPAD_DEADZONE_STORAGE_KEY);
    if (raw === null) return DEFAULT_GAMEPAD_DEADZONE;
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_GAMEPAD_DEADZONE;
    return clampDeadzone(parsed);
  } catch {
    return DEFAULT_GAMEPAD_DEADZONE;
  }
}

export function saveGamepadDeadzoneSetting(deadzone: number): void {
  try {
    localStorage.setItem(GAMEPAD_DEADZONE_STORAGE_KEY, clampDeadzone(deadzone).toFixed(2));
  } catch {
    // Ignore storage errors
  }
}

export function loadGamepadLeftDeadzoneSetting(): number {
  try {
    const raw = localStorage.getItem(GAMEPAD_LEFT_DEADZONE_STORAGE_KEY);
    if (raw === null) return loadGamepadDeadzoneSetting();
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return loadGamepadDeadzoneSetting();
    return clampDeadzone(parsed);
  } catch {
    return loadGamepadDeadzoneSetting();
  }
}

export function saveGamepadLeftDeadzoneSetting(deadzone: number): void {
  try {
    localStorage.setItem(GAMEPAD_LEFT_DEADZONE_STORAGE_KEY, clampDeadzone(deadzone).toFixed(2));
  } catch {
    // Ignore storage errors
  }
}

export function loadGamepadRightDeadzoneSetting(): number {
  try {
    const raw = localStorage.getItem(GAMEPAD_RIGHT_DEADZONE_STORAGE_KEY);
    if (raw === null) return loadGamepadDeadzoneSetting();
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return loadGamepadDeadzoneSetting();
    return clampDeadzone(parsed);
  } catch {
    return loadGamepadDeadzoneSetting();
  }
}

export function saveGamepadRightDeadzoneSetting(deadzone: number): void {
  try {
    localStorage.setItem(GAMEPAD_RIGHT_DEADZONE_STORAGE_KEY, clampDeadzone(deadzone).toFixed(2));
  } catch {
    // Ignore storage errors
  }
}

export function loadGamepadAdsModeSetting(): AdsMode {
  try {
    const raw = localStorage.getItem(GAMEPAD_ADS_MODE_STORAGE_KEY);
    return raw === 'toggle' ? 'toggle' : DEFAULT_ADS_MODE;
  } catch {
    return DEFAULT_ADS_MODE;
  }
}

export function saveGamepadAdsModeSetting(mode: AdsMode): void {
  try {
    localStorage.setItem(GAMEPAD_ADS_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadGamepadCrouchModeSetting(): CrouchMode {
  try {
    const raw = localStorage.getItem(GAMEPAD_CROUCH_MODE_STORAGE_KEY);
    return raw === 'hold' ? 'hold' : DEFAULT_CROUCH_MODE;
  } catch {
    return DEFAULT_CROUCH_MODE;
  }
}

export function saveGamepadCrouchModeSetting(mode: CrouchMode): void {
  try {
    localStorage.setItem(GAMEPAD_CROUCH_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function loadGamepadAdsSensScaleSetting(): number {
  try {
    const raw = localStorage.getItem(GAMEPAD_ADS_SENS_SCALE_STORAGE_KEY);
    if (raw === null) return DEFAULT_GAMEPAD_ADS_SENS_SCALE;
    const parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_GAMEPAD_ADS_SENS_SCALE;
    return Math.max(
      MIN_GAMEPAD_ADS_SENS_SCALE,
      Math.min(MAX_GAMEPAD_ADS_SENS_SCALE, Math.round(parsed * 100) / 100)
    );
  } catch {
    return DEFAULT_GAMEPAD_ADS_SENS_SCALE;
  }
}

export function saveGamepadAdsSensScaleSetting(scale: number): void {
  try {
    const clamped = Math.max(
      MIN_GAMEPAD_ADS_SENS_SCALE,
      Math.min(MAX_GAMEPAD_ADS_SENS_SCALE, Math.round(scale * 100) / 100)
    );
    localStorage.setItem(GAMEPAD_ADS_SENS_SCALE_STORAGE_KEY, clamped.toFixed(2));
  } catch {
    // Ignore storage errors
  }
}

export interface GamepadAdapterOptions {
  enabled?: boolean;
  deadzone?: number;
  leftDeadzone?: number;
  rightDeadzone?: number;
  chordWindowMs?: number;
  getGamepads?: () => readonly (GamepadLike | null | undefined)[];
  isDocumentHidden?: () => boolean;
  onConnectionChange?: (connected: boolean, padName: string | null) => void;
}

/**
 * Decoupled W3C Gamepad API adapter for GameSir Galileo G8 / G8+ and standard controllers.
 * Zero per-frame heap allocations inside `poll()`.
 */
export class GamepadAdapter {
  private enabled: boolean;
  private deadzone: number;
  private leftDeadzone: number;
  private rightDeadzone: number;
  private readonly chordWindowMs: number;
  private connected = false;
  private activePadIndex: number | null = null;
  private activePadName: string | null = null;
  private pollingActive = false;

  // Fixed-size button buffers (indices 0..15) for zero-GC edge detection
  private readonly prevButtons: boolean[] = new Array(16).fill(false);
  private readonly currButtons: boolean[] = new Array(16).fill(false);

  // HID trigger axis rest calibration (prevents static 0 axis from locking LT/RT at 0.5)
  private readonly ltAxisCal: TriggerAxisCalibration = createTriggerAxisCalibration();
  private readonly rtAxisCal: TriggerAxisCalibration = createTriggerAxisCalibration();

  // LB + RB chord buffer state (100ms window for Kraken Overdrive Ultimate)
  private chordPending: 'none' | 'lb' | 'rb' = 'none';
  private chordTimerMs = 0;
  private chordConsumed = false;
  private prevUltimateHeld = false;
  private prevTacticalActive = false;
  private prevGrenadeActive = false;

  // Reusable scratch vectors & output state
  private readonly leftStickScratch: StickVector = { x: 0, y: 0 };
  private readonly rightStickScratch: StickVector = { x: 0, y: 0 };
  private readonly repeatTracker: MenuRepeatTracker = createMenuRepeatTracker();
  public readonly state: GamepadActionState = createEmptyActionState();

  private readonly getGamepadsFn: () => readonly (GamepadLike | null | undefined)[];
  private readonly isDocumentHiddenFn: () => boolean;
  private readonly onConnectionChange?: (connected: boolean, padName: string | null) => void;

  private boundConnected: ((e: Event) => void) | null = null;
  private boundDisconnected: ((e: Event) => void) | null = null;
  private boundVisibilityChange: (() => void) | null = null;
  private attachedWindow: Window | null = null;
  private attachedDocument: Document | null = null;

  constructor(options: GamepadAdapterOptions = {}) {
    this.enabled = options.enabled ?? true;
    const baseDz = clampDeadzone(options.deadzone ?? DEFAULT_GAMEPAD_DEADZONE);
    this.deadzone = baseDz;
    this.leftDeadzone = clampDeadzone(options.leftDeadzone ?? baseDz);
    this.rightDeadzone = clampDeadzone(options.rightDeadzone ?? baseDz);
    this.chordWindowMs =
      options.chordWindowMs !== undefined && Number.isFinite(options.chordWindowMs)
        ? Math.max(0, options.chordWindowMs)
        : BUMPER_CHORD_WINDOW_MS;
    this.getGamepadsFn =
      options.getGamepads ??
      (() => {
        if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
          return navigator.getGamepads() as readonly (GamepadLike | null)[];
        }
        return [];
      });
    this.isDocumentHiddenFn =
      options.isDocumentHidden ??
      (() => (typeof document !== 'undefined' ? Boolean(document.hidden) : false));
    this.onConnectionChange = options.onConnectionChange;
  }

  public attach(win: Window = window, doc: Document = document): void {
    this.detach();
    this.attachedWindow = win;
    this.attachedDocument = doc;

    this.boundConnected = (e: Event) => {
      const gp = (e as GamepadEvent).gamepad as GamepadLike | undefined;
      this.handleConnected(gp);
    };
    this.boundDisconnected = (e: Event) => {
      const gp = (e as GamepadEvent).gamepad as GamepadLike | undefined;
      this.handleDisconnected(gp?.index ?? null);
    };
    this.boundVisibilityChange = () => {
      if (this.isDocumentHiddenFn()) {
        this.suspendPolling();
      } else {
        this.syncPollingFlag();
      }
    };

    win.addEventListener('gamepadconnected', this.boundConnected);
    win.addEventListener('gamepaddisconnected', this.boundDisconnected);
    doc.addEventListener('visibilitychange', this.boundVisibilityChange);

    // One-shot startup probe for already-connected controllers
    this.probeExistingGamepads();
  }

  public detach(): void {
    if (this.attachedWindow && this.boundConnected) {
      this.attachedWindow.removeEventListener('gamepadconnected', this.boundConnected);
    }
    if (this.attachedWindow && this.boundDisconnected) {
      this.attachedWindow.removeEventListener('gamepaddisconnected', this.boundDisconnected);
    }
    if (this.attachedDocument && this.boundVisibilityChange) {
      this.attachedDocument.removeEventListener('visibilitychange', this.boundVisibilityChange);
    }
    this.attachedWindow = null;
    this.attachedDocument = null;
    this.boundConnected = null;
    this.boundDisconnected = null;
    this.boundVisibilityChange = null;
    this.suspendPolling();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public isPollingActive(): boolean {
    return this.pollingActive;
  }

  public getDeadzone(): number {
    return this.deadzone;
  }

  public getLeftDeadzone(): number {
    return this.leftDeadzone;
  }

  public getRightDeadzone(): number {
    return this.rightDeadzone;
  }

  public getControllerName(): string | null {
    return this.activePadName;
  }

  public setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    if (!enabled) {
      // Stop polling and clear velocity/buttons immediately without disconnecting controller
      this.suspendPolling();
    } else {
      // Re-probe if needed so already-attached controller resumes immediately
      if (!this.connected) {
        this.probeExistingGamepads();
      }
      this.syncPollingFlag();
    }
  }

  public setDeadzone(deadzone: number): void {
    if (!Number.isFinite(deadzone)) return;
    const clamped = clampDeadzone(deadzone);
    this.deadzone = clamped;
    this.leftDeadzone = clamped;
    this.rightDeadzone = clamped;
  }

  public setLeftDeadzone(deadzone: number): void {
    if (!Number.isFinite(deadzone)) return;
    this.leftDeadzone = clampDeadzone(deadzone);
  }

  public setRightDeadzone(deadzone: number): void {
    if (!Number.isFinite(deadzone)) return;
    this.rightDeadzone = clampDeadzone(deadzone);
  }

  public handleConnected(gp?: GamepadLike | null): void {
    const pads = this.safeGetGamepads();
    const chosen = selectPreferredGamepad(
      gp ? [...pads, gp] : pads,
      gp && gp.mapping === 'standard' ? gp.index : this.activePadIndex
    );
    const prevConnected = this.connected;
    const prevName = this.activePadName;

    if (chosen) {
      this.connected = true;
      this.activePadIndex = chosen.index;
      this.activePadName = chosen.id || 'Standard Gamepad';
    } else if (gp && gp.connected) {
      this.connected = true;
      this.activePadIndex = gp.index;
      this.activePadName = gp.id || 'Standard Gamepad';
    }

    this.syncPollingFlag();
    if (this.connected !== prevConnected || this.activePadName !== prevName) {
      this.onConnectionChange?.(this.connected, this.activePadName);
    }
  }

  public handleDisconnected(disconnectedIndex: number | null): void {
    const pads = this.safeGetGamepads();
    const remaining: (GamepadLike | null | undefined)[] = [];
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      if (disconnectedIndex !== null && p.index === disconnectedIndex) continue;
      remaining.push(p);
    }

    const next = selectPreferredGamepad(remaining, this.activePadIndex);
    const prevConnected = this.connected;
    const prevName = this.activePadName;

    if (next) {
      this.connected = true;
      this.activePadIndex = next.index;
      this.activePadName = next.id || 'Standard Gamepad';
      this.clearAllState();
      this.syncPollingFlag();
    } else {
      this.connected = false;
      this.activePadIndex = null;
      this.activePadName = null;
      this.suspendPolling();
    }

    if (this.connected !== prevConnected || this.activePadName !== prevName) {
      this.onConnectionChange?.(this.connected, this.activePadName);
    }
  }

  public probeExistingGamepads(): void {
    const pads = this.safeGetGamepads();
    const chosen = selectPreferredGamepad(pads, this.activePadIndex);
    const prevConnected = this.connected;
    const prevName = this.activePadName;

    if (chosen) {
      this.connected = true;
      this.activePadIndex = chosen.index;
      this.activePadName = chosen.id || 'Standard Gamepad';
    } else {
      this.connected = false;
      this.activePadIndex = null;
      this.activePadName = null;
    }

    this.syncPollingFlag();
    if (this.connected !== prevConnected || this.activePadName !== prevName) {
      this.onConnectionChange?.(this.connected, this.activePadName);
    }
  }

  private syncPollingFlag(): void {
    this.pollingActive = this.enabled && this.connected && !this.isDocumentHiddenFn();
    if (!this.pollingActive) {
      this.clearAllState();
    }
  }

  private suspendPolling(): void {
    this.pollingActive = false;
    this.clearAllState();
  }

  public clearAllState(): void {
    for (let i = 0; i < this.prevButtons.length; i++) {
      this.prevButtons[i] = false;
      this.currButtons[i] = false;
    }
    resetTriggerAxisCalibration(this.ltAxisCal);
    resetTriggerAxisCalibration(this.rtAxisCal);
    this.chordPending = 'none';
    this.chordTimerMs = 0;
    this.chordConsumed = false;
    this.prevUltimateHeld = false;
    this.prevTacticalActive = false;
    this.prevGrenadeActive = false;
    resetMenuRepeatTracker(this.repeatTracker);
    resetActionState(this.state);
  }

  private safeGetGamepads(): readonly (GamepadLike | null | undefined)[] {
    try {
      const list = this.getGamepadsFn();
      return list ?? [];
    } catch {
      return [];
    }
  }

  /**
   * Polls the active gamepad once per frame (zero allocations).
   * Cleanly skips `navigator.getGamepads()` when disabled, disconnected, or page hidden.
   */
  public poll(dtMs: number): GamepadActionState {
    if (!this.enabled || !this.connected || this.isDocumentHiddenFn()) {
      if (this.pollingActive || this.state.hasActiveInput) {
        this.suspendPolling();
      }
      return this.state;
    }

    this.pollingActive = true;
    const pads = this.safeGetGamepads();
    const gp = selectPreferredGamepad(pads, this.activePadIndex);
    if (!gp) {
      // Controller disappeared without firing disconnect event
      this.handleDisconnected(this.activePadIndex);
      return this.state;
    }

    if (this.activePadIndex !== gp.index) {
      resetTriggerAxisCalibration(this.ltAxisCal);
      resetTriggerAxisCalibration(this.rtAxisCal);
    }
    this.activePadIndex = gp.index;
    const nextName = gp.id || 'Standard Gamepad';
    if (nextName !== this.activePadName) {
      this.activePadName = nextName;
      this.onConnectionChange?.(true, this.activePadName);
    }

    // 1. Thumbsticks with separate radial deadzones + smooth 0..1 rescaling
    const rawLX = gp.axes[0] ?? 0;
    const rawLY = gp.axes[1] ?? 0;
    const rawRX = gp.axes[2] ?? 0;
    const rawRY = gp.axes[3] ?? 0;

    applyRadialDeadzone(rawLX, rawLY, this.leftDeadzone, this.leftStickScratch);
    applyRadialDeadzone(rawRX, rawRY, this.rightDeadzone, this.rightStickScratch);

    // Invert left stick Y so pushing stick up (-1 raw) yields moveY = +1 (forward)
    this.state.moveX = this.leftStickScratch.x;
    this.state.moveY = this.leftStickScratch.y === 0 ? 0 : -this.leftStickScratch.y;
    this.state.aimX = this.rightStickScratch.x;
    this.state.aimY = this.rightStickScratch.y;

    // 2. Triggers with analog 0..1 values + rest-calibrated fallback + hysteresis (>= 0.35 press, <= 0.20 release)
    const adsVal = readTriggerValue(gp, GAMEPAD_BUTTON.LT_L2, 4, this.ltAxisCal);
    const fireVal = readTriggerValue(gp, GAMEPAD_BUTTON.RT_R2, 5, this.rtAxisCal);
    this.state.adsValue = adsVal;
    this.state.fireValue = fireVal;

    const prevAdsHeld = this.prevButtons[GAMEPAD_BUTTON.LT_L2];
    const prevFireHeld = this.prevButtons[GAMEPAD_BUTTON.RT_R2];

    // 3. Populate currButtons[0..15]
    this.currButtons[GAMEPAD_BUTTON.A_CROSS] = readButtonPressed(gp, GAMEPAD_BUTTON.A_CROSS);
    this.currButtons[GAMEPAD_BUTTON.B_CIRCLE] = readButtonPressed(gp, GAMEPAD_BUTTON.B_CIRCLE);
    this.currButtons[GAMEPAD_BUTTON.X_SQUARE] = readButtonPressed(gp, GAMEPAD_BUTTON.X_SQUARE);
    this.currButtons[GAMEPAD_BUTTON.Y_TRIANGLE] = readButtonPressed(gp, GAMEPAD_BUTTON.Y_TRIANGLE);
    this.currButtons[GAMEPAD_BUTTON.LB_L1] = readButtonPressed(gp, GAMEPAD_BUTTON.LB_L1);
    this.currButtons[GAMEPAD_BUTTON.RB_R1] = readButtonPressed(gp, GAMEPAD_BUTTON.RB_R1);
    this.currButtons[GAMEPAD_BUTTON.LT_L2] = evaluateTriggerHysteresis(adsVal, prevAdsHeld);
    this.currButtons[GAMEPAD_BUTTON.RT_R2] = evaluateTriggerHysteresis(fireVal, prevFireHeld);
    this.currButtons[GAMEPAD_BUTTON.VIEW_SELECT] = readButtonPressed(gp, GAMEPAD_BUTTON.VIEW_SELECT);
    this.currButtons[GAMEPAD_BUTTON.MENU_PAUSE] = readButtonPressed(gp, GAMEPAD_BUTTON.MENU_PAUSE);
    this.currButtons[GAMEPAD_BUTTON.L3_SPRINT] = readButtonPressed(gp, GAMEPAD_BUTTON.L3_SPRINT);
    this.currButtons[GAMEPAD_BUTTON.R3_MELEE] = readButtonPressed(gp, GAMEPAD_BUTTON.R3_MELEE);

    let dUp = readButtonPressed(gp, GAMEPAD_BUTTON.DPAD_UP);
    let dDown = readButtonPressed(gp, GAMEPAD_BUTTON.DPAD_DOWN);
    let dLeft = readButtonPressed(gp, GAMEPAD_BUTTON.DPAD_LEFT);
    let dRight = readButtonPressed(gp, GAMEPAD_BUTTON.DPAD_RIGHT);

    // Fallback to axes[6..7] with 0.5 threshold on non-standard HID drivers
    if (gp.mapping !== 'standard' && !dUp && !dDown && !dLeft && !dRight && gp.axes.length >= 8) {
      const ax6 = gp.axes[6] ?? 0;
      const ax7 = gp.axes[7] ?? 0;
      if (Number.isFinite(ax6)) {
        if (ax6 <= -HID_DPAD_AXIS_THRESHOLD) dLeft = true;
        else if (ax6 >= HID_DPAD_AXIS_THRESHOLD) dRight = true;
      }
      if (Number.isFinite(ax7)) {
        if (ax7 <= -HID_DPAD_AXIS_THRESHOLD) dUp = true;
        else if (ax7 >= HID_DPAD_AXIS_THRESHOLD) dDown = true;
      }
    }

    this.currButtons[GAMEPAD_BUTTON.DPAD_UP] = dUp;
    this.currButtons[GAMEPAD_BUTTON.DPAD_DOWN] = dDown;
    this.currButtons[GAMEPAD_BUTTON.DPAD_LEFT] = dLeft;
    this.currButtons[GAMEPAD_BUTTON.DPAD_RIGHT] = dRight;

    // 4. Frame-by-frame edge detection (prevButtons[] vs currButtons[])
    setEdge(this.state.jump, this.currButtons[GAMEPAD_BUTTON.A_CROSS], this.prevButtons[GAMEPAD_BUTTON.A_CROSS]);
    setEdge(this.state.uiConfirm, this.currButtons[GAMEPAD_BUTTON.A_CROSS], this.prevButtons[GAMEPAD_BUTTON.A_CROSS]);

    setEdge(this.state.crouch, this.currButtons[GAMEPAD_BUTTON.B_CIRCLE], this.prevButtons[GAMEPAD_BUTTON.B_CIRCLE]);
    setEdge(this.state.uiCancel, this.currButtons[GAMEPAD_BUTTON.B_CIRCLE], this.prevButtons[GAMEPAD_BUTTON.B_CIRCLE]);

    setEdge(this.state.reload, this.currButtons[GAMEPAD_BUTTON.X_SQUARE], this.prevButtons[GAMEPAD_BUTTON.X_SQUARE]);
    setEdge(this.state.interact, this.currButtons[GAMEPAD_BUTTON.X_SQUARE], this.prevButtons[GAMEPAD_BUTTON.X_SQUARE]);

    setEdge(this.state.swap, this.currButtons[GAMEPAD_BUTTON.Y_TRIANGLE], this.prevButtons[GAMEPAD_BUTTON.Y_TRIANGLE]);

    // 4b. 100ms LB+RB chord buffer: prevents single-bumper misfires when activating Kraken Overdrive
    const safeDtMs = dtMs > 0 && Number.isFinite(dtMs) ? dtMs : 0;
    const lbNow = this.currButtons[GAMEPAD_BUTTON.LB_L1];
    const rbNow = this.currButtons[GAMEPAD_BUTTON.RB_R1];
    const lbPressed = lbNow && !this.prevButtons[GAMEPAD_BUTTON.LB_L1];
    const rbPressed = rbNow && !this.prevButtons[GAMEPAD_BUTTON.RB_R1];

    let emitUltimate = false;
    let emitTactical = false;
    let emitGrenade = false;

    if (this.chordConsumed) {
      if (!lbNow && !rbNow) {
        this.chordConsumed = false;
      }
    } else if (lbNow && rbNow && (lbPressed || rbPressed || this.chordPending !== 'none')) {
      emitUltimate = true;
      this.chordPending = 'none';
      this.chordTimerMs = 0;
      this.chordConsumed = true;
    } else if (this.chordPending === 'lb') {
      this.chordTimerMs += safeDtMs;
      if (rbPressed) {
        emitUltimate = true;
        this.chordPending = 'none';
        this.chordTimerMs = 0;
        this.chordConsumed = lbNow || rbNow;
      } else if (!lbNow || this.chordTimerMs >= this.chordWindowMs) {
        emitTactical = true;
        this.chordPending = 'none';
        this.chordTimerMs = 0;
      }
    } else if (this.chordPending === 'rb') {
      this.chordTimerMs += safeDtMs;
      if (lbPressed) {
        emitUltimate = true;
        this.chordPending = 'none';
        this.chordTimerMs = 0;
        this.chordConsumed = lbNow || rbNow;
      } else if (!rbNow || this.chordTimerMs >= this.chordWindowMs) {
        emitGrenade = true;
        this.chordPending = 'none';
        this.chordTimerMs = 0;
      }
    } else {
      if (lbPressed && rbPressed) {
        emitUltimate = true;
        this.chordConsumed = true;
      } else if (lbPressed) {
        this.chordPending = 'lb';
        this.chordTimerMs = 0;
      } else if (rbPressed) {
        this.chordPending = 'rb';
        this.chordTimerMs = 0;
      }
    }

    const currUltHeld = emitUltimate || (this.chordConsumed && lbNow && rbNow);
    const currTacticalActive = emitTactical || (this.prevTacticalActive && lbNow && !this.chordConsumed);
    const currGrenadeActive = emitGrenade || (this.prevGrenadeActive && rbNow && !this.chordConsumed);

    setEdge(this.state.ultimate, currUltHeld, this.prevUltimateHeld);
    setEdge(this.state.tactical, currTacticalActive, this.prevTacticalActive);
    setEdge(this.state.grenade, currGrenadeActive, this.prevGrenadeActive);
    this.prevUltimateHeld = currUltHeld;
    this.prevTacticalActive = currTacticalActive;
    this.prevGrenadeActive = currGrenadeActive;

    setEdge(this.state.ads, this.currButtons[GAMEPAD_BUTTON.LT_L2], this.prevButtons[GAMEPAD_BUTTON.LT_L2]);
    setEdge(this.state.fire, this.currButtons[GAMEPAD_BUTTON.RT_R2], this.prevButtons[GAMEPAD_BUTTON.RT_R2]);
    setEdge(this.state.view, this.currButtons[GAMEPAD_BUTTON.VIEW_SELECT], this.prevButtons[GAMEPAD_BUTTON.VIEW_SELECT]);
    setEdge(this.state.pause, this.currButtons[GAMEPAD_BUTTON.MENU_PAUSE], this.prevButtons[GAMEPAD_BUTTON.MENU_PAUSE]);
    setEdge(this.state.sprint, this.currButtons[GAMEPAD_BUTTON.L3_SPRINT], this.prevButtons[GAMEPAD_BUTTON.L3_SPRINT]);
    setEdge(this.state.melee, this.currButtons[GAMEPAD_BUTTON.R3_MELEE], this.prevButtons[GAMEPAD_BUTTON.R3_MELEE]);

    const currBack = this.currButtons[GAMEPAD_BUTTON.B_CIRCLE] || this.currButtons[GAMEPAD_BUTTON.VIEW_SELECT];
    const prevBack = this.prevButtons[GAMEPAD_BUTTON.B_CIRCLE] || this.prevButtons[GAMEPAD_BUTTON.VIEW_SELECT];
    setEdge(this.state.back, currBack, prevBack);

    setEdge(this.state.dpadUp, dUp, this.prevButtons[GAMEPAD_BUTTON.DPAD_UP]);
    setEdge(this.state.dpadDown, dDown, this.prevButtons[GAMEPAD_BUTTON.DPAD_DOWN]);
    setEdge(this.state.dpadLeft, dLeft, this.prevButtons[GAMEPAD_BUTTON.DPAD_LEFT]);
    setEdge(this.state.dpadRight, dRight, this.prevButtons[GAMEPAD_BUTTON.DPAD_RIGHT]);

    // 5. Menu D-pad / Left-Stick repeat (350ms initial delay, 120ms repeat)
    const navUpActive = dUp || this.state.moveY >= MENU_STICK_THRESHOLD;
    const navDownActive = dDown || this.state.moveY <= -MENU_STICK_THRESHOLD;
    const navLeftActive = dLeft || this.state.moveX <= -MENU_STICK_THRESHOLD;
    const navRightActive = dRight || this.state.moveX >= MENU_STICK_THRESHOLD;

    this.state.navUp = stepMenuRepeatDirection(this.repeatTracker.up, navUpActive, dtMs);
    this.state.navDown = stepMenuRepeatDirection(this.repeatTracker.down, navDownActive, dtMs);
    this.state.navLeft = stepMenuRepeatDirection(this.repeatTracker.left, navLeftActive, dtMs);
    this.state.navRight = stepMenuRepeatDirection(this.repeatTracker.right, navRightActive, dtMs);

    // 6. Active input detection for seamless touch fallback
    let anyButton = false;
    for (let i = 0; i < this.currButtons.length; i++) {
      if (this.currButtons[i]) {
        anyButton = true;
      }
      this.prevButtons[i] = this.currButtons[i];
    }

    this.state.hasActiveInput =
      anyButton ||
      this.chordPending !== 'none' ||
      this.state.ultimate.held ||
      this.state.tactical.pressed ||
      this.state.grenade.pressed ||
      this.state.moveX !== 0 ||
      this.state.moveY !== 0 ||
      this.state.aimX !== 0 ||
      this.state.aimY !== 0;

    return this.state;
  }

  /**
   * Optional dual-rumble haptic feedback with silent fallback on unsupported browsers/devices.
   */
  public rumble(durationMs: number, weakMagnitude: number, strongMagnitude: number): void {
    if (!this.enabled || !this.connected || this.isDocumentHiddenFn()) return;
    const pads = this.safeGetGamepads();
    const gp = selectPreferredGamepad(pads, this.activePadIndex);
    const actuator = gp?.vibrationActuator;
    if (!actuator || typeof actuator.playEffect !== 'function') return;
    try {
      const res = actuator.playEffect('dual-rumble', {
        startDelay: 0,
        duration: Math.max(10, Math.min(500, durationMs)),
        weakMagnitude: Math.max(0, Math.min(1, weakMagnitude)),
        strongMagnitude: Math.max(0, Math.min(1, strongMagnitude)),
      });
      if (res && typeof (res as Promise<string>).catch === 'function') {
        (res as Promise<string>).catch(() => {});
      }
    } catch {
      // Silent fallback when haptics are unsupported or blocked
    }
  }
}
