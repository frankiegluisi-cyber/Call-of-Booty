import React, { useEffect, useRef, useState } from 'react';
import {
  computeVirtualJoystick,
  ControlMode,
  createOpenTouchGestureState,
  handleOpenTouchDown,
  handleOpenTouchHoldTimer,
  handleOpenTouchMove,
  handleOpenTouchUp,
  HudSnapshot,
  OpenTouchGestureState,
  TOUCH_GESTURE_HOLD_FIRE_MS,
} from './state';
import { CONFIG, WeaponId, WEAPONS } from './config';
import { ALL_PERK_IDS, PERK_SPECS, PerkId } from './perks';

const PERK_SHORT_CODES: Record<PerkId, string> = {
  quick_revive: 'QR',
  speed_cola: 'SC',
  double_tap: 'DT',
  juggernog: 'IK',
  stamin_up: 'SU',
};

interface HudProps {
  hud: HudSnapshot;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onToggleMute: () => void;
  onTogglePerf: () => void;
  onToggleFullscreen: () => void;
  onPause: () => void;
  onSelectWeapon: (id: WeaponId) => void;
  onSetControlMode: (mode: ControlMode) => void;
  onSetSensitivity: (val: number) => void;
  onToggleGamepad: () => void;
  onSetGamepadDeadzone: (val: number) => void;
  onSetGamepadAdsMode: (mode: 'hold' | 'toggle') => void;
  onSetGamepadCrouchMode: (mode: 'toggle' | 'hold') => void;
  onSetGamepadAdsSensScale: (val: number) => void;
  onActivateOverdrive: () => void;
  onTouchMove: (moveX: number, moveY: number, sprint: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchFire: (held: boolean) => void;
  onTouchTapFire: () => void;
  onToggleAds: () => void;
  onTouchSteady: (held: boolean) => void;
  onToggleSniperAutoUnscope: () => void;
  onToggleAutoSteadyScope: () => void;
  onTriggerJump: () => void;
  onTriggerReload: () => void;
  onTriggerInteract: () => void;
  onTouchInteractHeld?: (held: boolean) => void;
  onThrowGrenade: () => void;
  onPlaceClaymore: () => void;
}

const GamepadSettingsBlock: React.FC<{
  idPrefix: string;
  hud: HudSnapshot;
  onToggleGamepad: () => void;
  onSetGamepadDeadzone: (val: number) => void;
  onSetGamepadAdsMode: (mode: 'hold' | 'toggle') => void;
  onSetGamepadCrouchMode: (mode: 'toggle' | 'hold') => void;
  onSetGamepadAdsSensScale: (val: number) => void;
}> = ({
  idPrefix,
  hud,
  onToggleGamepad,
  onSetGamepadDeadzone,
  onSetGamepadAdsMode,
  onSetGamepadCrouchMode,
  onSetGamepadAdsSensScale,
}) => (
  <div className="pt-1 border-t border-[#223447] flex flex-col gap-1.5">
    <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
      <div className="flex flex-col min-w-0">
        <span>Controller (G8 / G8+)</span>
        <span
          data-testid="gamepad-status-label"
          className={`text-[9px] font-semibold normal-case tracking-normal truncate ${
            hud.gamepadConnected && hud.gamepadEnabled ? 'text-[#3ef0a0]' : 'text-[#8fa2b5]'
          }`}
        >
          {!hud.gamepadEnabled
            ? 'Disabled (touch/mouse active)'
            : hud.gamepadConnected
            ? hud.gamepadName || 'Controller Connected'
            : 'No controller detected'}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={hud.gamepadEnabled}
        aria-label="Toggle Gamepad Controller Support"
        data-testid="toggle-gamepad"
        onClick={onToggleGamepad}
        className={`shrink-0 px-2.5 py-0.5 rounded border text-[10px] font-black uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
          hud.gamepadEnabled
            ? 'bg-[#3ef0a033] border-[#3ef0a0] text-[#3ef0a0]'
            : 'bg-[#0c1622] border-[#2d3b4a] text-[#9fb1c4]'
        }`}
      >
        {hud.gamepadEnabled ? 'On' : 'Off'}
      </button>
    </div>

    {hud.gamepadEnabled && (
      <>
        <div>
          <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0] mb-0.5">
            <label htmlFor={`${idPrefix}-gamepad-deadzone-slider`}>Stick Deadzone</label>
            <span className="tabular-nums text-[#f4be42]">
              {Math.round(hud.gamepadDeadzone * 100)}%
            </span>
          </div>
          <input
            id={`${idPrefix}-gamepad-deadzone-slider`}
            data-testid="gamepad-deadzone-slider"
            type="range"
            min={0.04}
            max={0.3}
            step={0.01}
            value={hud.gamepadDeadzone}
            onChange={(e) => onSetGamepadDeadzone(parseFloat(e.target.value))}
            className="w-full accent-[#3ef0a0] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
          />
        </div>

        <div>
          <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0] mb-0.5">
            <label htmlFor={`${idPrefix}-gamepad-ads-sens-slider`}>ADS Sensitivity</label>
            <span className="tabular-nums text-[#f4be42]">
              {Math.round(hud.gamepadAdsSensScale * 100)}%
            </span>
          </div>
          <input
            id={`${idPrefix}-gamepad-ads-sens-slider`}
            data-testid="gamepad-ads-sens-slider"
            type="range"
            min={0.25}
            max={1.0}
            step={0.05}
            value={hud.gamepadAdsSensScale}
            onChange={(e) => onSetGamepadAdsSensScale(parseFloat(e.target.value))}
            className="w-full accent-[#d4a442] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
          />
        </div>

        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
          <span>ADS Mode</span>
          <div className="flex rounded overflow-hidden border border-[#d4a44266]">
            <button
              type="button"
              data-testid="ads-mode-hold"
              onClick={() => onSetGamepadAdsMode('hold')}
              className={`px-2 py-0.5 text-[9px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                hud.gamepadAdsMode === 'hold'
                  ? 'bg-[#d4a442] text-[#09121c]'
                  : 'bg-[#0c1622] text-[#9fb1c4]'
              }`}
            >
              Hold
            </button>
            <button
              type="button"
              data-testid="ads-mode-toggle"
              onClick={() => onSetGamepadAdsMode('toggle')}
              className={`px-2 py-0.5 text-[9px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                hud.gamepadAdsMode === 'toggle'
                  ? 'bg-[#d4a442] text-[#09121c]'
                  : 'bg-[#0c1622] text-[#9fb1c4]'
              }`}
            >
              Toggle
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
          <span>Crouch Mode</span>
          <div className="flex rounded overflow-hidden border border-[#d4a44266]">
            <button
              type="button"
              data-testid="crouch-mode-toggle"
              onClick={() => onSetGamepadCrouchMode('toggle')}
              className={`px-2 py-0.5 text-[9px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                hud.gamepadCrouchMode === 'toggle'
                  ? 'bg-[#d4a442] text-[#09121c]'
                  : 'bg-[#0c1622] text-[#9fb1c4]'
              }`}
            >
              Toggle
            </button>
            <button
              type="button"
              data-testid="crouch-mode-hold"
              onClick={() => onSetGamepadCrouchMode('hold')}
              className={`px-2 py-0.5 text-[9px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                hud.gamepadCrouchMode === 'hold'
                  ? 'bg-[#d4a442] text-[#09121c]'
                  : 'bg-[#0c1622] text-[#9fb1c4]'
              }`}
            >
              Hold
            </button>
          </div>
        </div>

        <div
          data-testid="gamepad-mapping-legend"
          className="mt-0.5 p-1.5 rounded bg-[#09121c] border border-[#223447] text-[9px] leading-tight text-[#9fb1c4] grid grid-cols-2 gap-x-2 gap-y-0.5"
        >
          <span><b className="text-[#f4ead2]">LS/L3</b> Move·Sprint</span>
          <span><b className="text-[#f4ead2]">RS/R3</b> Aim·Melee</span>
          <span><b className="text-[#f4ead2]">LT/RT</b> ADS·Fire</span>
          <span><b className="text-[#f4ead2]">LB/RB</b> Tactical·Frag</span>
          <span className="col-span-2 text-[#f4be42]"><b>LB + RB</b> Kraken Overdrive</span>
          <span><b className="text-[#f4ead2]">A/B</b> Jump·Crouch</span>
          <span><b className="text-[#f4ead2]">X/Y</b> Reload·Swap</span>
          <span><b className="text-[#f4ead2]">D-Pad</b> ↑Wall ↓Mute ←Prev →Mine</span>
          <span><b className="text-[#f4ead2]">View/Menu</b> Stats·Pause</span>
        </div>
      </>
    )}
  </div>
);

const FullscreenIcon: React.FC<{ active: boolean; className?: string }> = ({
  active,
  className = 'w-4 h-4',
}) => (
  <svg
    viewBox="0 0 24 24"
    className={`${className} fill-none stroke-current`}
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {active ? (
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    ) : (
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    )}
  </svg>
);

export const GameHud: React.FC<HudProps> = ({
  hud,
  onStart,
  onResume,
  onRestart,
  onReturnTitle,
  onToggleMute,
  onTogglePerf,
  onToggleFullscreen,
  onPause,
  onSelectWeapon,
  onSetControlMode,
  onSetSensitivity,
  onToggleGamepad,
  onSetGamepadDeadzone,
  onSetGamepadAdsMode,
  onSetGamepadCrouchMode,
  onSetGamepadAdsSensScale,
  onActivateOverdrive,
  onTouchMove,
  onTouchLook,
  onTouchFire,
  onTouchTapFire,
  onToggleAds,
  onTouchSteady,
  onToggleSniperAutoUnscope,
  onToggleAutoSteadyScope,
  onTriggerJump,
  onTriggerReload,
  onTriggerInteract,
  onTouchInteractHeld,
  onThrowGrenade,
  onPlaceClaymore,
}) => {
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const stamPct = Math.max(0, Math.min(100, (hud.stamina / hud.maxStamina) * 100));
  const activeAmmo = hud.weaponAmmo[hud.activeWeapon];
  const activeSpec = WEAPONS[hud.activeWeapon];
  const ownedPerkList: PerkId[] = ALL_PERK_IDS.filter((id) =>
    hud.ownedPerks ? Boolean(hud.ownedPerks[id]) : id === 'juggernog' && hud.hasIronKraken
  );
  const lowAmmoState: 'empty' | 'low' | 'ok' =
    activeAmmo.mag === 0
      ? 'empty'
      : hud.activeWeaponMagSize > 0 && activeAmmo.mag / hud.activeWeaponMagSize <= 0.25
      ? 'low'
      : 'ok';
  const ammoColorClass =
    lowAmmoState === 'empty'
      ? 'text-[#e05252] animate-pulse'
      : lowAmmoState === 'low'
      ? 'text-[#f59e0b] animate-pulse'
      : 'text-[#f4ead2]';
  const reloadCancelPct = Math.round(Math.max(0.1, Math.min(0.95, hud.reloadCancelRatio)) * 100);
  const isTouch = hud.controlMode === 'touch';
  const [titleSettingsOpen, setTitleSettingsOpen] = useState(false);

  // Multi-touch refs (zero React state churn at 60Hz)
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerIdRef = useRef<number | null>(null);
  const joyOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const openTouchRef = useRef<OpenTouchGestureState>(createOpenTouchGestureState());
  const holdTimerRef = useRef<number | null>(null);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (hud.phase !== 'title') {
      setTitleSettingsOpen(false);
    }
    if (hud.phase !== 'playing') {
      clearHoldTimer();
      openTouchRef.current = createOpenTouchGestureState();
      joyPointerIdRef.current = null;
    }
    return () => clearHoldTimer();
  }, [hud.phase]);

  useEffect(() => {
    if (!hud.showTouchControls) {
      clearHoldTimer();
      openTouchRef.current = createOpenTouchGestureState();
      if (joyPointerIdRef.current !== null) {
        joyPointerIdRef.current = null;
        if (joyKnobRef.current) {
          joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
        }
        onTouchMove(0, 0, false);
      }
      onTouchFire(false);
    }
  }, [hud.showTouchControls, onTouchFire, onTouchMove]);

  const trySetCapture = (el: HTMLElement, pointerId: number) => {
    try {
      el.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic or already-released pointerIds
    }
  };

  const startJoystickAt = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    base.style.transform = 'translate3d(0px, 0px, 0)';
    base.style.opacity = '0.9';
    const rect = base.getBoundingClientRect();
    const homeCx = rect.left + rect.width * 0.5;
    const homeCy = rect.top + rect.height * 0.5;
    const distFromHome = Math.hypot(clientX - homeCx, clientY - homeCy);

    if (distFromHome <= rect.width * 0.6) {
      joyOriginRef.current.x = homeCx;
      joyOriginRef.current.y = homeCy;
    } else {
      const tx = Math.max(-10, Math.min(42, clientX - homeCx));
      const ty = Math.max(-42, Math.min(10, clientY - homeCy));
      base.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
      joyOriginRef.current.x = homeCx + tx;
      joyOriginRef.current.y = homeCy + ty;
    }
    updateJoystickFromOrigin(clientX, clientY);
  };

  const updateJoystickFromOrigin = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const res = computeVirtualJoystick(
      clientX - joyOriginRef.current.x,
      clientY - joyOriginRef.current.y,
      CONFIG.JOYSTICK_MAX_RADIUS
    );

    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = `translate3d(${res.clampedX.toFixed(1)}px, ${res.clampedY.toFixed(1)}px, 0)`;
      joyKnobRef.current.style.borderColor = res.sprint ? '#3ef0a0' : '#f4be42';
    }
    base.style.borderColor = res.sprint ? '#3ef0a0' : 'rgba(212, 164, 66, 0.5)';
    onTouchMove(res.moveX, res.moveY, res.sprint);
  };

  const resetJoystick = () => {
    joyPointerIdRef.current = null;
    if (joyKnobRef.current) {
      joyKnobRef.current.style.transform = 'translate3d(0px, 0px, 0)';
      joyKnobRef.current.style.borderColor = '#f4be42';
    }
    if (joyBaseRef.current) {
      joyBaseRef.current.style.transform = 'translate3d(0px, 0px, 0)';
      joyBaseRef.current.style.opacity = '0.35';
      joyBaseRef.current.style.borderColor = 'rgba(212, 164, 66, 0.45)';
    }
    onTouchMove(0, 0, false);
  };

  const showPortraitGuard = hud.isPortrait && (hud.isTouchDevice || isTouch);

  return (
    <div className="fixed inset-0 pointer-events-none select-none font-sans text-[#f4ead2] safe-area-hud">
      {/* Imperative zero-churn peripheral red damage & low-HP vignette */}
      <div
        id="overdrive-vignette"
        className="overdrive-vignette"
        aria-hidden="true"
        style={{
          opacity: hud.phase === 'playing' && !showPortraitGuard && hud.overdriveActive ? 1 : 0,
        }}
      />
      <div
        id="damage-vignette"
        className="damage-vignette"
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'block' : 'none' }}
      />

      {/* ================= PORTRAIT GUARD OVERLAY ================= */}
      {showPortraitGuard && (
        <div
          data-testid="portrait-guard"
          className="fixed inset-0 z-50 bg-[#060c14eb] flex flex-col items-center justify-center p-8 text-center pointer-events-auto"
        >
          <svg viewBox="0 0 64 64" className="w-16 h-16 mb-4 text-[#d4a442]" fill="none" stroke="currentColor" strokeWidth="2.5">
            <rect x="20" y="10" width="24" height="44" rx="4" />
            <circle cx="32" cy="48" r="1.5" fill="currentColor" />
            <path d="M10 28 C10 18, 16 12, 24 10" stroke="#3ef0a0" strokeWidth="2.5" strokeLinecap="round" />
            <path d="M54 36 C54 46, 48 52, 40 54" stroke="#3ef0a0" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          <h2 className="text-2xl font-black tracking-wide text-[#f4ead2] mb-2 font-serif uppercase">
            Rotate Phone to Landscape
          </h2>
          <p className="text-sm text-[#9fb1c4] max-w-xs">
            Turn your device sideways for dual-thumb controls. Gameplay resumes automatically.
          </p>
        </div>
      )}

      {/* ================= TITLE SCREEN ================= */}
      {hud.phase === 'title' && (
        <div
          data-testid="title-screen"
          className="fixed inset-0 flex flex-col justify-between p-4 [@media(max-height:460px)]:py-2.5 [@media(max-height:460px)]:px-5 md:p-14 pointer-events-none"
        >
          <div className="fixed top-3 right-3 md:top-5 md:right-5 z-20 flex items-center gap-2 pointer-events-auto">
            <button
              type="button"
              data-testid="title-settings-btn"
              aria-label="Open settings"
              onClick={() => setTitleSettingsOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#09121cd9] border border-[#d4a44266] hover:border-[#d4a442] focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] text-[11px] font-bold uppercase tracking-wider text-[#f4ead2] cursor-pointer shadow"
            >
              <span>Settings</span>
            </button>
            <button
              type="button"
              data-testid="fullscreen-btn"
              aria-label={hud.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={hud.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              onClick={onToggleFullscreen}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#09121cd9] border border-[#d4a44266] hover:border-[#d4a442] focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] text-[11px] font-bold uppercase tracking-wider text-[#f4ead2] cursor-pointer shadow"
            >
              <FullscreenIcon active={hud.isFullscreen} />
              <span className="hidden sm:inline">{hud.isFullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
          </div>

          <div className="max-w-xl mt-1 [@media(max-height:460px)]:mt-0 md:mt-10 pointer-events-auto">
            <div className="mb-2.5 [@media(max-height:460px)]:mb-1.5 md:mb-6">
              <svg
                viewBox="0 0 460 170"
                className="w-full max-w-[280px] [@media(max-height:460px)]:max-w-[215px] md:max-w-[460px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
                aria-label="Call of Booty: Rombies — Cursed Courtyard"
              >
                <g transform="translate(8, 12)">
                  <circle cx="38" cy="38" r="34" fill="#131e2b" stroke="#d4a442" strokeWidth="3.5" />
                  <circle cx="38" cy="38" r="27" fill="none" stroke="#3ef0a0" strokeWidth="1.2" strokeDasharray="4 3" />
                  <path d="M21 53 L55 21 M55 53 L21 21" stroke="#c8d3de" strokeWidth="3.5" strokeLinecap="round" />
                  <circle cx="38" cy="34" r="12" fill="#f4ead2" stroke="#0d1520" strokeWidth="2" />
                  <rect x="32" y="42" width="12" height="7" rx="2" fill="#f4ead2" stroke="#0d1520" strokeWidth="1.8" />
                  <circle cx="34" cy="34" r="2.6" fill="#3ef0a0" />
                  <circle cx="42" cy="34" r="2.6" fill="#3ef0a0" />
                </g>

                <text
                  x="96"
                  y="44"
                  fill="#d4a442"
                  fontSize="20"
                  fontWeight="800"
                  letterSpacing="4"
                  fontFamily="Georgia, serif"
                  stroke="#070d14"
                  strokeWidth="4"
                  paintOrder="stroke fill"
                >
                  CALL OF BOOTY
                </text>
                <text
                  x="94"
                  y="98"
                  fill="#f4ead2"
                  fontSize="54"
                  fontWeight="900"
                  letterSpacing="2"
                  fontFamily="Georgia, serif"
                  stroke="#070d14"
                  strokeWidth="7"
                  paintOrder="stroke fill"
                >
                  ROMBIES
                </text>
                <line x1="96" y1="112" x2="430" y2="112" stroke="#d4a442" strokeWidth="2.5" />
                <text
                  x="96"
                  y="138"
                  fill="#3ef0a0"
                  fontSize="18"
                  fontWeight="700"
                  letterSpacing="5"
                  fontFamily="ui-monospace, monospace"
                  stroke="#070d14"
                  strokeWidth="3.5"
                  paintOrder="stroke fill"
                >
                  CURSED COURTYARD
                </text>
              </svg>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 md:gap-4">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="px-5 py-2.5 [@media(max-height:460px)]:py-2 md:px-7 md:py-3.5 bg-[#d4a442] hover:bg-[#e5b858] active:translate-y-0.5 text-[#09121c] font-black tracking-wider uppercase text-xs md:text-base rounded border-2 border-[#f7dc94] shadow-[0_6px_22px_rgba(0,0,0,0.75)] transition-colors cursor-pointer"
              >
                Enter Courtyard
              </button>

              {hud.bestWave > 1 && (
                <div className="px-3 py-1.5 bg-[#0a131ec9] border border-[#d4a44266] rounded text-[11px] uppercase tracking-widest text-[#d4a442] tabular-nums">
                  Best High Tide: Wave {hud.bestWave}
                </div>
              )}
            </div>
          </div>

          <div className="text-[10px] md:text-sm tracking-wide text-[#c8d4e0] font-medium drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
            {hud.gamepadEnabled && hud.gamepadConnected
              ? 'Controller Active · LS Move (L3 Sprint) · RS Aim (R3 Melee) · RT Fire · LT ADS · LB+RB Overdrive · A Jump · B Crouch · X Reload/Use · Y Swap · View Stats · Menu Pause'
              : isTouch
              ? 'Left Stick Move (80%+ Sprint) · Tap Anywhere Shoot · Hold/Double-Tap Auto-Fire · Drag to Aim'
              : 'WASD Move · Shift Sprint · Space Jump · Left-Click Shoot · Right-Click ADS · Q Quick-Swap · G Frag · X Claymore · V Melee · U Overdrive · Tab Stats · Esc Pause'}
          </div>

          {titleSettingsOpen && (
            <div
              data-testid="title-settings-modal"
              className="fixed inset-0 z-40 bg-[#050a10cc] flex items-center justify-center p-3 pointer-events-auto"
            >
              <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto touch-pan-y bg-[#0c1622] border-2 border-[#d4a442] rounded-md p-4 md:p-6 text-left shadow-[0_14px_40px_rgba(0,0,0,0.85)]">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-lg md:text-xl font-black tracking-wide text-[#f4ead2] font-serif uppercase">
                    Settings
                  </h2>
                  <button
                    type="button"
                    data-testid="close-title-settings"
                    onClick={() => setTitleSettingsOpen(false)}
                    className="px-2.5 py-1 rounded bg-[#162333] hover:bg-[#1f3146] border border-[#d4a44266] focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] text-[11px] font-bold uppercase tracking-wider text-[#f4ead2] cursor-pointer"
                  >
                    Done
                  </button>
                </div>

                <div className="bg-[#122030] border border-[#27384d] rounded p-3 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#c8d4e0]">
                    <span>Input Mode</span>
                    <div className="flex rounded overflow-hidden border border-[#d4a44266]">
                      <button
                        type="button"
                        onClick={() => onSetControlMode('desktop')}
                        className={`px-2 py-1 text-[10px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                          hud.controlMode === 'desktop'
                            ? 'bg-[#d4a442] text-[#09121c]'
                            : 'bg-[#0c1622] text-[#9fb1c4]'
                        }`}
                      >
                        Desktop
                      </button>
                      <button
                        type="button"
                        onClick={() => onSetControlMode('touch')}
                        className={`px-2 py-1 text-[10px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                          hud.controlMode === 'touch'
                            ? 'bg-[#d4a442] text-[#09121c]'
                            : 'bg-[#0c1622] text-[#9fb1c4]'
                        }`}
                      >
                        Touch
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider text-[#c8d4e0] mb-0.5">
                      <label htmlFor="title-look-sens-slider">Aim Sensitivity</label>
                      <span className="tabular-nums text-[#f4be42]">{hud.lookSensitivity.toFixed(1)}x</span>
                    </div>
                    <input
                      id="title-look-sens-slider"
                      data-testid="look-sens-slider"
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.1}
                      value={hud.lookSensitivity}
                      onChange={(e) => onSetSensitivity(parseFloat(e.target.value))}
                      className="w-full accent-[#d4a442] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
                    />
                  </div>

                  <GamepadSettingsBlock
                    idPrefix="title"
                    hud={hud}
                    onToggleGamepad={onToggleGamepad}
                    onSetGamepadDeadzone={onSetGamepadDeadzone}
                    onSetGamepadAdsMode={onSetGamepadAdsMode}
                    onSetGamepadCrouchMode={onSetGamepadCrouchMode}
                    onSetGamepadAdsSensScale={onSetGamepadAdsSensScale}
                  />

                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
                    <span>Sniper Auto-Unscope</span>
                    <button
                      type="button"
                      data-testid="toggle-sniper-unscope"
                      onClick={onToggleSniperAutoUnscope}
                      className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                        hud.sniperAutoUnscope
                          ? 'bg-[#3ef0a033] border-[#3ef0a0] text-[#3ef0a0]'
                          : 'bg-[#0c1622] border-[#2d3b4a] text-[#9fb1c4]'
                      }`}
                    >
                      {hud.sniperAutoUnscope ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
                    <span>Auto-Steady Scope</span>
                    <button
                      type="button"
                      data-testid="toggle-auto-steady"
                      onClick={onToggleAutoSteadyScope}
                      className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                        hud.autoSteadyScope
                          ? 'bg-[#7cf8ff33] border-[#7cf8ff] text-[#7cf8ff]'
                          : 'bg-[#0c1622] border-[#2d3b4a] text-[#9fb1c4]'
                      }`}
                    >
                      {hud.autoSteadyScope ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= PLAYING HUD ================= */}
      {hud.phase === 'playing' && (
        <>
          {/* ---------- MULTI-TOUCH LANDSCAPE LAYER (dynamically fades out when Gamepad is active) ---------- */}
          {isTouch && (
            <div
              data-testid="touch-controls-layer"
              data-touch-controls-visible={hud.showTouchControls ? 'true' : 'false'}
              aria-hidden={!hud.showTouchControls}
              className={`fixed inset-0 z-0 transition-opacity duration-200 pointer-events-none ${
                hud.showTouchControls
                  ? 'opacity-100'
                  : 'opacity-0 [&_*]:pointer-events-none'
              }`}
            >
              {/* Full-Screen Open Touch Zone: Tap Anywhere to Fire / Hold or Double-Tap to Auto-Fire / Drag to Aim */}
              <div
                data-testid="touch-look-zone"
                className="fixed inset-0 z-0 pointer-events-auto"
                onPointerDown={(e) => {
                  const g = openTouchRef.current;
                  if (g.pointerId !== null) return;
                  clearHoldTimer();
                  const { startHoldFire, scheduleHoldTimer } = handleOpenTouchDown(
                    g,
                    e.pointerId,
                    e.clientX,
                    e.clientY,
                    performance.now()
                  );
                  trySetCapture(e.currentTarget, e.pointerId);
                  if (startHoldFire) {
                    onTouchFire(true);
                  } else if (scheduleHoldTimer) {
                    const pid = e.pointerId;
                    holdTimerRef.current = window.setTimeout(() => {
                      holdTimerRef.current = null;
                      if (handleOpenTouchHoldTimer(openTouchRef.current, pid)) {
                        onTouchFire(true);
                      }
                    }, TOUCH_GESTURE_HOLD_FIRE_MS);
                  }
                }}
                onPointerMove={(e) => {
                  const { lookDx, lookDy, cancelHoldTimer } = handleOpenTouchMove(
                    openTouchRef.current,
                    e.pointerId,
                    e.clientX,
                    e.clientY
                  );
                  if (cancelHoldTimer) {
                    clearHoldTimer();
                  }
                  if (lookDx !== 0 || lookDy !== 0) {
                    onTouchLook(lookDx, lookDy);
                  }
                }}
                onPointerUp={(e) => {
                  if (openTouchRef.current.pointerId !== e.pointerId) return;
                  clearHoldTimer();
                  const { fireQuickTap, stopHoldFire } = handleOpenTouchUp(
                    openTouchRef.current,
                    e.pointerId,
                    e.clientX,
                    e.clientY,
                    performance.now(),
                    false
                  );
                  if (stopHoldFire) {
                    onTouchFire(false);
                  } else if (fireQuickTap) {
                    onTouchTapFire();
                  }
                }}
                onPointerCancel={(e) => {
                  if (openTouchRef.current.pointerId !== e.pointerId) return;
                  clearHoldTimer();
                  const { stopHoldFire } = handleOpenTouchUp(
                    openTouchRef.current,
                    e.pointerId,
                    e.clientX,
                    e.clientY,
                    performance.now(),
                    true
                  );
                  if (stopHoldFire) {
                    onTouchFire(false);
                  }
                }}
              />

              {/* Bottom-Left: Compact 80px Virtual Joystick tucked into safe corner */}
              <div
                data-testid="touch-move-zone"
                className="fixed bottom-0 left-0 w-[132px] h-[132px] z-10 pointer-events-auto"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (joyPointerIdRef.current !== null) return;
                  joyPointerIdRef.current = e.pointerId;
                  trySetCapture(e.currentTarget, e.pointerId);
                  startJoystickAt(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (joyPointerIdRef.current !== e.pointerId) return;
                  updateJoystickFromOrigin(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (joyPointerIdRef.current === e.pointerId) {
                    resetJoystick();
                  }
                }}
                onPointerCancel={(e) => {
                  if (joyPointerIdRef.current === e.pointerId) {
                    resetJoystick();
                  }
                }}
              >
                <div
                  ref={joyBaseRef}
                  data-testid="touch-joystick"
                  aria-label="Movement joystick"
                  style={{ opacity: 0.35 }}
                  className="fixed bottom-2.5 left-3 w-[80px] h-[80px] rounded-full bg-[#09121c66] border border-[#d4a44273] transition-opacity duration-150 flex items-center justify-center pointer-events-none"
                >
                  {/* 80% auto-sprint threshold guide */}
                  <div className="w-[64px] h-[64px] rounded-full border border-dashed border-[#3ef0a044] pointer-events-none flex items-center justify-center">
                    <div
                      ref={joyKnobRef}
                      className="w-[32px] h-[32px] rounded-full bg-[#d4a442a6] border border-[#f4be42] shadow-[0_2px_8px_rgba(0,0,0,0.55)] pointer-events-none"
                    />
                  </div>
                </div>
              </div>

              {/* Bottom-Right: Compact Low-Opacity L-Shape Edge Cluster (No FIRE button) */}
              <div className="fixed bottom-2.5 right-3 z-10 pointer-events-none flex flex-col items-end gap-1.5">
                {/* Contextual INTERACT pill (only when in range) */}
                {hud.interactPrompt && (
                  <button
                    type="button"
                    data-testid="touch-interact"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onTouchInteractHeld?.(true);
                      onTriggerInteract();
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      onTouchInteractHeld?.(false);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      onTouchInteractHeld?.(false);
                    }}
                    onPointerLeave={() => onTouchInteractHeld?.(false)}
                    className={`pointer-events-auto mb-0.5 h-[32px] px-2.5 rounded-full border font-bold text-[10px] leading-none flex items-center gap-1.5 whitespace-nowrap shadow-[0_3px_10px_rgba(0,0,0,0.65)] ${
                      hud.interactAffordable
                        ? 'bg-[#0c1a28cc] border-[#f4be42] text-[#f4be42]'
                        : 'bg-[#1a1216cc] border-[#e07a68] text-[#e07a68]'
                    }`}
                  >
                    <span className="uppercase tracking-wider">{hud.interactItemName ?? 'Buy'}</span>
                    {hud.interactCost !== null && (
                      <span className="tabular-nums opacity-90">{hud.interactCost} D</span>
                    )}
                  </button>
                )}

                {/* Mobile Hold-Breath button (only visible when Sniper is scoped) */}
                {hud.activeWeapon === 'sniper' && hud.isAds && (
                  <button
                    type="button"
                    data-testid="touch-steady"
                    aria-label="Hold breath steady aim"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onTouchSteady(true);
                    }}
                    onPointerUp={(e) => {
                      e.stopPropagation();
                      onTouchSteady(false);
                    }}
                    onPointerCancel={(e) => {
                      e.stopPropagation();
                      onTouchSteady(false);
                    }}
                    onPointerLeave={() => onTouchSteady(false)}
                    className="pointer-events-auto h-[32px] px-2.5 rounded-full border border-[#7cf8ff88] bg-[#0a1d2bcc] text-[#7cf8ff] text-[9px] font-black uppercase tracking-wider opacity-75 active:opacity-100 active:bg-[#1a3e54e6]"
                  >
                    STEADY
                  </button>
                )}

                {/* ADS Toggle (top-right of L-shape) */}
                <button
                  type="button"
                  data-testid="touch-ads"
                  aria-label="Toggle aim down sights"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onToggleAds();
                  }}
                  className={`pointer-events-auto w-[40px] h-[40px] rounded-full border text-[10px] font-black uppercase tracking-wider flex items-center justify-center transition-opacity ${
                    hud.isAds
                      ? 'bg-[#3ef0a040] border-[#3ef0a0] text-[#3ef0a0] opacity-90'
                      : 'bg-[#09121c6b] border-[#c8d4e066] text-[#f4ead2] opacity-40 active:opacity-95'
                  }`}
                >
                  ADS
                </button>

                {/* Bottom row: RELOAD + JUMP (6px gap, 40px each) */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="touch-reload"
                    aria-label="Reload weapon"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onTriggerReload();
                    }}
                    className="pointer-events-auto w-[40px] h-[40px] rounded-full bg-[#09121c6b] border border-[#c8d4e066] text-[#f4ead2] text-[10px] font-black uppercase tracking-wider flex items-center justify-center opacity-40 active:opacity-95 active:bg-[#3ef0a044] transition-opacity"
                  >
                    RLD
                  </button>

                  <button
                    type="button"
                    data-testid="touch-jump"
                    aria-label="Jump"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onTriggerJump();
                    }}
                    className="pointer-events-auto w-[40px] h-[40px] rounded-full bg-[#09121c6b] border border-[#c8d4e066] text-[#f4ead2] text-[10px] font-black uppercase tracking-wider flex items-center justify-center opacity-40 active:opacity-95 active:bg-[#d4a44255] transition-opacity"
                  >
                    JMP
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ---------- TOP-LEFT HUD ---------- */}
          {isTouch ? (
            <div
              data-testid="top-left-pill"
              className="fixed top-2 left-2.5 z-10 h-[28px] px-2.5 rounded-full bg-[#09121c80] border border-[#3ef0a055] flex items-center gap-2 text-[11px] font-extrabold tabular-nums shadow"
            >
              <span data-testid="wave-value" className="text-[#f4ead2] leading-none">
                W{hud.wave} · {hud.rombiesRemaining}
              </span>
              <span className="text-[#3a4b5c] leading-none">|</span>
              <span className="flex items-center gap-1 leading-none">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#f4be42]" />
                <span data-testid="doubloons-value" className="text-[#f4be42]">
                  {hud.doubloons}
                </span>
              </span>
              <span className="text-[#3a4b5c] leading-none">|</span>
              {ownedPerkList.length > 0 && (
                <>
                  <div data-testid="perk-icons-row" className="flex items-center gap-1">
                    {ownedPerkList.map((perkId) => {
                      const spec = PERK_SPECS[perkId];
                      return (
                        <span
                          key={perkId}
                          data-testid={perkId === 'juggernog' ? 'perk-badge-jugg' : `perk-badge-${perkId}`}
                          title={`${spec.name} — ${spec.effectSummary}`}
                          style={{
                            backgroundColor: spec.bgCss,
                            borderColor: spec.accentCss,
                            color: spec.accentCss,
                          }}
                          className="px-1.5 py-0.5 rounded-full border text-[9px] font-black tracking-wider leading-none"
                        >
                          {PERK_SHORT_CODES[perkId]}
                        </span>
                      );
                    })}
                  </div>
                  <span className="text-[#3a4b5c] leading-none">|</span>
                </>
              )}
              <button
                type="button"
                tabIndex={-1}
                aria-label="Toggle performance overlay (P)"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePerf();
                }}
                className={`pointer-events-auto w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black cursor-pointer ${
                  hud.perfVisible
                    ? 'bg-[#3ef0a033] text-[#3ef0a0]'
                    : 'text-[#c8d4e0] hover:text-[#f4ead2]'
                }`}
              >
                P
              </button>
            </div>
          ) : (
            <div
              className={`fixed top-5 left-5 bg-[#09121cd9] border-l-4 px-4 py-2.5 rounded-r shadow-[0_4px_16px_rgba(0,0,0,0.65)] ${
                hud.isCursedTideWave ? 'border-[#2eff9e] shadow-[0_0_20px_rgba(46,255,158,0.28)]' : 'border-[#3ef0a0]'
              }`}
            >
              <div
                className={`text-[11px] font-bold uppercase tracking-[0.2em] ${
                  hud.isCursedTideWave ? 'text-[#5bffb8]' : 'text-[#3ef0a0]'
                }`}
              >
                {hud.isCursedTideWave ? 'Cursed Tide' : 'High Tide'}
              </div>
              <div className="flex items-baseline gap-3">
                <span
                  className="text-3xl font-black tabular-nums tracking-tight text-[#f4ead2]"
                  data-testid="wave-value"
                >
                  WAVE {hud.wave}
                </span>
                <span className="text-xs font-semibold tabular-nums text-[#9fb1c4]">
                  {hud.rombiesRemaining} LEFT
                </span>
              </div>
              {ownedPerkList.length > 0 && (
                <div data-testid="perk-icons-row" className="mt-1.5 flex flex-wrap items-center gap-1">
                  {ownedPerkList.map((perkId) => {
                    const spec = PERK_SPECS[perkId];
                    return (
                      <div
                        key={perkId}
                        data-testid={perkId === 'juggernog' ? 'perk-badge-jugg' : `perk-badge-${perkId}`}
                        title={`${spec.name} — ${spec.effectSummary}`}
                        style={{
                          backgroundColor: spec.bgCss,
                          borderColor: spec.accentCss,
                          color: spec.accentCss,
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-black uppercase tracking-wider"
                      >
                        <span className="opacity-85">{PERK_SHORT_CODES[perkId]}</span>
                        <span>
                          {perkId === 'juggernog' ? `Iron Kraken (${hud.maxHp})` : spec.shortLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {hud.mercenaryHired && (
                <div
                  data-testid="mercenary-badge"
                  className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#11263ad9] border border-[#7cf8ff88] text-[10px] font-black uppercase tracking-wider text-[#7cf8ff]"
                >
                  <span>
                    Merc:{' '}
                    {hud.mercenaryMode === 'sniper'
                      ? 'Sniper Overwatch'
                      : hud.mercenaryMode === 'repair'
                      ? 'Repairing Window'
                      : 'Armory Guard'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Pier Gate Compass Indicator (shown when Pier is locked & player can afford it) */}
          {hud.pierGateHintVisible && (
            <div
              data-testid="pier-gate-compass"
              className={`fixed ${
                isTouch ? 'top-10' : 'top-5'
              } left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 py-1 rounded bg-[#09121cd9] border border-[#f4be4299] shadow-[0_4px_14px_rgba(0,0,0,0.65)]`}
            >
              <svg
                viewBox="0 0 24 24"
                className="w-3.5 h-3.5 text-[#f4be42] shrink-0"
                fill="currentColor"
                style={{ transform: `rotate(${Math.round(hud.pierGateBearingDeg)}deg)` }}
              >
                <path d="M12 2L19 20L12 16L5 20L12 2Z" />
              </svg>
              <span className="text-[10px] font-black uppercase tracking-wider text-[#f4be42] tabular-nums whitespace-nowrap">
                PIER GATE · {hud.pierGateDistM}m ({CONFIG.PIER_GATE_COST} D)
              </span>
            </div>
          )}

          {/* ---------- TOP-CENTER SLIM HEALTH BAR (MOBILE LANDSCAPE) ---------- */}
          {isTouch && (
            <div className="fixed top-2 left-1/2 -translate-x-1/2 z-10 w-32 sm:w-40 bg-[#09121c73] border border-[#d4a44233] px-2.5 py-1 rounded-full shadow">
              <div className="flex justify-between text-[9px] font-bold uppercase tracking-wider leading-none mb-0.5">
                <span className="text-[#c8d4e0]">HP</span>
                <span data-testid="hp-value" className="tabular-nums text-[#f4ead2]">
                  {hud.hp}
                </span>
              </div>
              <div className="h-1 w-full bg-[#18222e] rounded-full overflow-hidden mb-0.5">
                <div
                  className="h-full transition-[width] duration-100"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor: hpPct > 35 ? '#3ef0a0' : '#e05252',
                  }}
                />
              </div>
              <div className="h-[2px] w-full bg-[#18222e] rounded-full overflow-hidden">
                <div className="h-full bg-[#d4a442]" style={{ width: `${stamPct}%` }} />
              </div>
            </div>
          )}

          {/* ---------- TOP-RIGHT UTILITY + PERF ---------- */}
          <div className={`fixed ${isTouch ? 'top-2 right-2.5' : 'top-5 right-5'} z-10 flex flex-col items-end gap-1`}>
            <div
              className={`flex items-center ${isTouch ? 'gap-1' : 'gap-2'} pointer-events-auto`}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                tabIndex={-1}
                data-testid="fullscreen-btn"
                aria-label={hud.isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={hud.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleFullscreen();
                }}
                className={`${
                  isTouch
                    ? 'w-[30px] h-[30px] rounded-full bg-[#09121c73] border-[#d4a44244] opacity-65 hover:opacity-100'
                    : 'w-9 h-9 rounded bg-[#09121cd9] border-[#d4a44255] hover:border-[#d4a442]'
                } flex items-center justify-center border text-[#f4ead2] cursor-pointer`}
              >
                <FullscreenIcon active={hud.isFullscreen} className={isTouch ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              </button>

              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
                title="Mute [M]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                className={`${
                  isTouch
                    ? 'w-[30px] h-[30px] rounded-full bg-[#09121c73] border-[#d4a44244] opacity-65 hover:opacity-100'
                    : 'w-9 h-9 rounded bg-[#09121cd9] border-[#d4a44255] hover:border-[#d4a442]'
                } flex items-center justify-center border text-[#f4ead2] cursor-pointer`}
              >
                <svg viewBox="0 0 24 24" className={`${isTouch ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill-none stroke-current`} strokeWidth="2">
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                  {hud.muted ? (
                    <path d="M22 9l-6 6M16 9l6 6" />
                  ) : (
                    <path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" />
                  )}
                </svg>
              </button>

              {!isTouch && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Toggle performance overlay (P)"
                  title="Perf [P]"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onTogglePerf();
                  }}
                  className={`w-9 h-9 flex items-center justify-center rounded border text-xs font-bold cursor-pointer ${
                    hud.perfVisible
                      ? 'bg-[#3ef0a026] border-[#3ef0a0] text-[#3ef0a0]'
                      : 'bg-[#09121cd9] border-[#d4a44255] hover:border-[#d4a442] text-[#f4ead2]'
                  }`}
                >
                  P
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                aria-label="Pause game (Esc)"
                title="Pause [Esc]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPause();
                }}
                className={`${
                  isTouch
                    ? 'w-[34px] h-[34px] rounded-full bg-[#09121c80] border-[#d4a44255] opacity-70 hover:opacity-100'
                    : 'w-9 h-9 rounded bg-[#09121cd9] border-[#d4a44255] hover:border-[#d4a442]'
                } flex items-center justify-center border text-[#f4ead2] cursor-pointer`}
              >
                <svg viewBox="0 0 24 24" className={`${isTouch ? 'w-3.5 h-3.5' : 'w-4 h-4'} fill-current`}>
                  <rect x="6" y="5" width="4" height="14" rx="1" />
                  <rect x="14" y="5" width="4" height="14" rx="1" />
                </svg>
              </button>
            </div>

            {hud.perfVisible && (
              <div
                data-testid="perf-overlay"
                className="px-2 py-0.5 rounded bg-[#09121ce0] border border-[#3ef0a055] text-[10px] font-mono tabular-nums text-[#3ef0a0] shadow"
              >
                FPS {hud.fps} · DRAWS {hud.drawCalls} · ROMBIES {hud.activeRombieCount}
              </div>
            )}
          </div>

          {/* Wave Transition Banner */}
          {hud.waveBanner && (
            <div
              className={`fixed ${
                isTouch ? 'top-12' : 'top-20'
              } left-1/2 -translate-x-1/2 px-4 py-1 bg-[#09121cd0] border-y text-center shadow-[0_6px_24px_rgba(0,0,0,0.8)] ${
                hud.isCursedTideWave ? 'border-[#3ef0a0]' : 'border-[#d4a442]'
              }`}
            >
              <div
                className={`text-xs [@media(min-height:440px)]:text-sm md:text-2xl font-black tracking-[0.22em] ${
                  hud.isCursedTideWave ? 'text-[#5bffb8]' : 'text-[#d4a442]'
                }`}
              >
                {hud.waveBanner}
              </div>
            </div>
          )}

          {/* Dynamic crosshair & hitmarker are updated directly via #reticle-root at 60 FPS */}

          {/* Barricade Placement Preview Prompt (visible only while placing) */}
          {hud.isPlacingBarricade && (
            <div
              data-testid="barricade-placement-hint"
              className={`fixed bottom-16 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded bg-[#09121ce8] border text-xs font-bold tracking-wide shadow-[0_6px_18px_rgba(0,0,0,0.75)] ${
                hud.barricadePreviewValid
                  ? 'border-[#22e577] text-[#3ef0a0]'
                  : 'border-[#ff3b3b] text-[#ff7373]'
              }`}
            >
              {hud.barricadePreviewValid
                ? `[E] Place Sandbag Barricade (${hud.barricadeCount}/${hud.barricadeMax}) · [RMB / Esc] Cancel`
                : 'Blocked — Aim at Open Ground · [RMB / Esc] Cancel'}
            </div>
          )}

          {/* Contextual Interact Prompt (Desktop or Touch-device with Gamepad active) */}
          {(!isTouch || !hud.showTouchControls) && hud.interactPrompt && (
            <div className="fixed bottom-28 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded bg-[#09121ce8] border-2 border-[#d4a442] shadow-[0_6px_20px_rgba(0,0,0,0.8)]">
              <span
                className={`text-sm font-bold tracking-wide ${
                  hud.interactAffordable ? 'text-[#f4be42]' : 'text-[#e07a68]'
                }`}
              >
                {hud.interactPrompt}
              </span>
            </div>
          )}

          {/* ---------- BOTTOM HUD (TOUCH: SLIM PILL; DESKTOP: CORNERS) ---------- */}
          {isTouch ? (
            <div className="fixed bottom-2 left-1/2 -translate-x-1/2 z-10 bg-[#09121c73] border border-[#d4a44233] px-3 py-1 rounded-full shadow">
              <div className="flex items-center gap-2">
                <span className="text-[9px] font-bold uppercase tracking-wider text-[#d4a442]">
                  {activeSpec.shortName}
                </span>
                {hud.activeWeaponIsPaP && (
                  <span
                    data-testid="pap-badge"
                    className="px-1 py-0.5 rounded bg-[#e040fb26] border border-[#e040fb] text-[8px] font-black uppercase tracking-wider text-[#f48dff] leading-none"
                  >
                    PaP
                  </span>
                )}
                <div className="flex items-baseline gap-0.5 tabular-nums">
                  <span
                    data-testid="ammo-value"
                    className={`text-sm font-black leading-none ${ammoColorClass}`}
                  >
                    {activeAmmo.mag}
                  </span>
                  <span className="text-[10px] font-bold text-[#8fa2b5] leading-none">
                    /{activeAmmo.reserve < 0 ? '∞' : activeAmmo.reserve}
                  </span>
                </div>

                {hud.grenades > 0 && (
                  <button
                    type="button"
                    data-testid="touch-frag"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onThrowGrenade();
                    }}
                    className="pointer-events-auto px-1.5 py-0.5 text-[9px] font-black uppercase bg-[#14261acc] border border-[#4caf5088] rounded-full text-[#8ff598] tabular-nums"
                  >
                    FRG {hud.grenades}
                  </button>
                )}

                {hud.claymores > 0 && (
                  <button
                    type="button"
                    data-testid="touch-claymore"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onPlaceClaymore();
                    }}
                    className="pointer-events-auto px-1.5 py-0.5 text-[9px] font-black uppercase bg-[#122624cc] border border-[#3ef0a088] rounded-full text-[#3ef0a0] tabular-nums"
                  >
                    CLY {hud.claymores}
                  </button>
                )}

                {hud.ownedWeapons.length > 1 && hud.showTouchControls && (
                  <button
                    type="button"
                    data-testid="touch-swap"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const idx = hud.ownedWeapons.indexOf(hud.activeWeapon);
                      const nextId = hud.ownedWeapons[(idx + 1) % hud.ownedWeapons.length];
                      onSelectWeapon(nextId);
                    }}
                    className="pointer-events-auto px-1.5 py-0.5 text-[9px] font-black uppercase bg-[#162333cc] border border-[#d4a44266] rounded-full text-[#f4be42]"
                  >
                    SWAP
                  </button>
                )}

                {(hud.overdriveCharge >= 100 || hud.overdriveActive) && (
                  <button
                    type="button"
                    data-testid="touch-overdrive"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onActivateOverdrive();
                    }}
                    className={`pointer-events-auto px-1.5 py-0.5 text-[9px] font-black uppercase rounded-full border ${
                      hud.overdriveActive
                        ? 'bg-[#f4be4244] border-[#f4be42] text-[#ffe169]'
                        : 'bg-[#d4a442] border-[#f7dc94] text-[#09121c] animate-pulse'
                    }`}
                  >
                    {hud.overdriveActive ? `OVR ${hud.overdriveTimeLeft}s` : 'OVR'}
                  </button>
                )}
              </div>

              {hud.isReloading && (
                <div className="relative mt-0.5 h-[3px] w-full bg-[#18222e] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#3ef0a0]"
                    style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                  />
                  <span
                    data-testid="reload-cancel-tick"
                    className={`absolute top-0 bottom-0 w-[2px] ${
                      hud.reloadProgress >= hud.reloadCancelRatio ? 'bg-[#f4be42]' : 'bg-[#f4ead2cc]'
                    }`}
                    style={{ left: `${reloadCancelPct}%` }}
                  />
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Bottom-Left: Health Bar, Stamina, Overdrive & Doubloons */}
              <div className="fixed bottom-5 left-5 w-64 bg-[#09121cd9] border border-[#d4a44244] p-3.5 rounded shadow-[0_6px_20px_rgba(0,0,0,0.7)]">
                <div className="flex items-center justify-between mb-2.5">
                  <div className="flex items-center gap-2">
                    <svg viewBox="0 0 24 24" className="w-5 h-5">
                      <circle cx="12" cy="12" r="10" fill="#f4be42" stroke="#7c5414" strokeWidth="2" />
                      <circle cx="12" cy="12" r="6" fill="none" stroke="#8a5e16" strokeWidth="1.4" />
                      <text x="12" y="15.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="#5e3d0a">
                        D
                      </text>
                    </svg>
                    <span
                      data-testid="doubloons-value"
                      className="text-2xl font-black tabular-nums text-[#f4be42]"
                    >
                      {hud.doubloons}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#9fb1c4]">
                    DOUBLOONS
                  </span>
                </div>

                <div className="mb-2">
                  <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider mb-1">
                    <span className="text-[#c8d4e0]">Health</span>
                    <span data-testid="hp-value" className="tabular-nums text-[#f4ead2]">
                      {hud.hp} / {hud.maxHp}
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-[#18222e] rounded-sm overflow-hidden border border-[#2c3a4a]">
                    <div
                      className="h-full transition-[width] duration-100"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor: hpPct > 35 ? '#3ef0a0' : '#e05252',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[9px] font-bold uppercase tracking-wider mb-0.5">
                    <span className={hud.isSprinting ? 'text-[#3ef0a0]' : stamPct < 15 ? 'text-[#e07a68]' : 'text-[#8fa2b5]'}>
                      {hud.isSprinting ? 'SPRINT' : stamPct < 15 ? 'LOW STAMINA' : 'STAMINA'}
                    </span>
                    <span className="tabular-nums text-[#9fb1c4]">{Math.round(stamPct)}%</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#18222e] rounded-sm overflow-hidden">
                    <div
                      className="h-full transition-[width] duration-75"
                      style={{
                        width: `${stamPct}%`,
                        backgroundColor: hud.isSprinting ? '#3ef0a0' : stamPct < 15 ? '#e07a68' : '#d4a442',
                      }}
                    />
                  </div>
                </div>

                <div className="mt-2 pt-1.5 border-t border-[#1e2d3d] flex items-center justify-between gap-2">
                  <span className="text-[9px] font-black uppercase tracking-wider text-[#f4be42]">
                    {hud.overdriveActive
                      ? `OVERDRIVE ${hud.overdriveTimeLeft}s`
                      : hud.overdriveCharge >= 100
                      ? 'OVERDRIVE READY [LB+RB]'
                      : 'KRAKEN OVERDRIVE'}
                  </span>
                  <span className="text-[10px] font-black tabular-nums text-[#f4ead2]">
                    {hud.overdriveActive ? 'ACTIVE' : `${hud.overdriveCharge}%`}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full bg-[#18222e] rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-[width] duration-100 ${
                      hud.overdriveActive || hud.overdriveCharge >= 100 ? 'bg-[#ffe169]' : 'bg-[#d4a442]'
                    }`}
                    style={{
                      width: `${hud.overdriveActive ? Math.min(100, (hud.overdriveTimeLeft / 8) * 100) : hud.overdriveCharge}%`,
                    }}
                  />
                </div>
              </div>

              {/* Desktop Bottom-Right: Weapon Name & Ammo / Reserve */}
              <div className="fixed bottom-5 right-5 min-w-[230px] max-w-[380px] bg-[#09121cd9] border border-[#d4a44244] p-3.5 rounded text-right shadow-[0_6px_20px_rgba(0,0,0,0.7)]">
                {hud.ownedWeapons.length > 1 && (
                  <div className="flex flex-wrap justify-end gap-1.5 mb-2 pointer-events-auto">
                    {hud.ownedWeapons.map((wId, idx) => (
                      <button
                        key={wId}
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectWeapon(wId);
                        }}
                        className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded border cursor-pointer ${
                          hud.activeWeapon === wId
                            ? 'bg-[#d4a442] text-[#09121c] border-[#f7dc94]'
                            : 'bg-[#131e2b] text-[#9fb1c4] border-[#2d3b4a]'
                        }`}
                      >
                        [{idx + 1}] {WEAPONS[wId].name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-end gap-1.5">
                  {hud.activeWeaponIsPaP && (
                    <span
                      data-testid="pap-badge"
                      className="px-1.5 py-0.5 rounded bg-[#e040fb26] border border-[#e040fb] text-[9px] font-black uppercase tracking-wider text-[#f48dff]"
                    >
                      PaP
                    </span>
                  )}
                  <span
                    className={`text-xs font-bold uppercase tracking-widest ${
                      hud.activeWeaponIsPaP ? 'text-[#f48dff]' : 'text-[#d4a442]'
                    }`}
                  >
                    {hud.activeWeaponName}
                  </span>
                </div>
                <div className="text-[10px] text-[#9fb1c4] mb-1">{activeSpec.role}</div>

                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider tabular-nums">
                    <span
                      data-testid="grenades-value"
                      className={`px-2 py-0.5 rounded border ${
                        hud.grenades > 0
                          ? 'bg-[#14261acc] border-[#4caf5088] text-[#8ff598]'
                          : 'bg-[#111922] border-[#263240] text-[#6d7f91]'
                      }`}
                    >
                      [G] Frag {hud.grenades}/{hud.maxGrenades}
                    </span>
                    <span
                      data-testid="claymores-value"
                      className={`px-2 py-0.5 rounded border ${
                        hud.claymores > 0
                          ? 'bg-[#112423cc] border-[#3ef0a088] text-[#3ef0a0]'
                          : 'bg-[#111922] border-[#263240] text-[#6d7f91]'
                      }`}
                    >
                      [X] Mine {hud.claymores}/{hud.maxClaymores}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-end gap-1.5">
                    <span
                      data-testid="ammo-value"
                      className={`text-3xl font-black tabular-nums ${ammoColorClass}`}
                    >
                      {activeAmmo.mag}
                    </span>
                    <span className="text-sm font-bold tabular-nums text-[#8fa2b5]">
                      / {activeAmmo.reserve < 0 ? '∞' : activeAmmo.reserve}
                    </span>
                  </div>
                </div>

                {hud.isReloading && (
                  <div className="relative mt-1.5 h-1.5 w-full bg-[#18222e] rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-[#3ef0a0]"
                      style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                    />
                    <span
                      data-testid="reload-cancel-tick"
                      title="Reload-cancel ready"
                      className={`absolute top-0 bottom-0 w-[2px] ${
                        hud.reloadProgress >= hud.reloadCancelRatio ? 'bg-[#f4be42]' : 'bg-[#f4ead2cc]'
                      }`}
                      style={{ left: `${reloadCancelPct}%` }}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {/* Active Power-Up Timers & Streak/Power-Up Callouts */}
          {(hud.doublePointsTimeLeft > 0 || hud.instaKillTimeLeft > 0) && (
            <div className="fixed top-14 right-5 z-10 flex flex-col items-end gap-1">
              {hud.doublePointsTimeLeft > 0 && (
                <div className="px-2.5 py-0.5 rounded bg-[#0c261ee6] border border-[#3ef0a0] text-[10px] font-black uppercase tracking-wider text-[#3ef0a0] tabular-nums">
                  2X DOUBLOONS · {hud.doublePointsTimeLeft}s
                </div>
              )}
              {hud.instaKillTimeLeft > 0 && (
                <div className="px-2.5 py-0.5 rounded bg-[#2a1014e6] border border-[#ff4d4d] text-[10px] font-black uppercase tracking-wider text-[#ff7373] tabular-nums">
                  INSTA-KILL · {hud.instaKillTimeLeft}s
                </div>
              )}
            </div>
          )}

          {(hud.powerUpBanner || hud.streakBadge) && (
            <div className="fixed top-28 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1 pointer-events-none">
              {hud.powerUpBanner && (
                <div className="px-3.5 py-1 rounded bg-[#09121ce6] border border-[#f4be42] text-xs font-black uppercase tracking-[0.18em] text-[#ffe169] shadow">
                  {hud.powerUpBanner}
                </div>
              )}
              {hud.streakBadge && (
                <div className="px-3 py-0.5 rounded bg-[#14202ee6] border border-[#7cf8ff] text-[11px] font-black uppercase tracking-[0.16em] text-[#7cf8ff] shadow">
                  {hud.streakBadge}
                </div>
              )}
            </div>
          )}

          {hud.scoreboardVisible && (
            <div
              data-testid="scoreboard-overlay"
              className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none"
            >
              <div className="w-full max-w-sm bg-[#09121ceb] border-2 border-[#d4a442] rounded-md p-4 shadow-[0_12px_36px_rgba(0,0,0,0.85)]">
                <div className="flex items-center justify-between border-b border-[#223447] pb-2 mb-3">
                  <span className="text-xs font-black uppercase tracking-[0.2em] text-[#d4a442]">
                    Courtyard Stats
                  </span>
                  <span className="text-[10px] font-bold uppercase text-[#3ef0a0]">
                    Wave {hud.wave} · {hud.rombiesRemaining} Left
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-left">
                  <div className="bg-[#122030] border border-[#27384d] p-2 rounded">
                    <div className="text-[9px] uppercase text-[#9fb1c4]">Kills</div>
                    <div className="text-lg font-black tabular-nums text-[#f4ead2]">{hud.kills}</div>
                  </div>
                  <div className="bg-[#122030] border border-[#27384d] p-2 rounded">
                    <div className="text-[9px] uppercase text-[#9fb1c4]">Headshots</div>
                    <div className="text-lg font-black tabular-nums text-[#f4be42]">
                      {hud.headshots}{' '}
                      <span className="text-[10px] text-[#9fb1c4]">
                        ({hud.kills > 0 ? Math.round((hud.headshots / hud.kills) * 100) : 0}%)
                      </span>
                    </div>
                  </div>
                  <div className="bg-[#122030] border border-[#27384d] p-2 rounded">
                    <div className="text-[9px] uppercase text-[#9fb1c4]">Total Doubloons</div>
                    <div className="text-lg font-black tabular-nums text-[#3ef0a0]">
                      {hud.totalDoubloonsEarned}
                    </div>
                  </div>
                  <div className="bg-[#122030] border border-[#27384d] p-2 rounded">
                    <div className="text-[9px] uppercase text-[#9fb1c4]">Best Wave</div>
                    <div className="text-lg font-black tabular-nums text-[#7cf8ff]">{hud.bestWave}</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================= PAUSE / SETTINGS MODAL ================= */}
      {hud.phase === 'paused' && (
        <div
          data-testid="pause-modal"
          className="fixed inset-0 z-40 bg-[#050a10b8] flex items-center justify-center p-2.5 sm:p-4 pointer-events-auto"
        >
          <div className="w-full max-w-xl max-h-[94dvh] overflow-y-auto touch-pan-y bg-[#0c1622] border-2 border-[#d4a442] rounded-md p-3.5 [@media(min-height:460px)]:p-5 md:p-7 text-center shadow-[0_14px_40px_rgba(0,0,0,0.85)]">
            <div className="flex items-baseline justify-center gap-3 mb-2.5 [@media(min-height:460px)]:mb-4">
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#3ef0a0]">
                High Tide Wave {hud.wave}
              </span>
              <span className="text-[#2a394a]">·</span>
              <h2 className="text-lg [@media(min-height:460px)]:text-2xl md:text-3xl font-black tracking-wide text-[#f4ead2] font-serif">
                PAUSED
              </h2>
            </div>

            <div className="grid grid-cols-1 [@media(min-width:500px)]:grid-cols-2 gap-2.5 md:gap-4 items-stretch">
              <div className="bg-[#122030] border border-[#27384d] rounded p-2.5 [@media(min-height:460px)]:p-3 text-left flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#c8d4e0]">
                  <span>Input Mode</span>
                  <div className="flex rounded overflow-hidden border border-[#d4a44266]">
                    <button
                      type="button"
                      onClick={() => onSetControlMode('desktop')}
                      className={`px-2 py-1 text-[10px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                        hud.controlMode === 'desktop'
                          ? 'bg-[#d4a442] text-[#09121c]'
                          : 'bg-[#0c1622] text-[#9fb1c4]'
                      }`}
                    >
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => onSetControlMode('touch')}
                      className={`px-2 py-1 text-[10px] font-bold uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                        hud.controlMode === 'touch'
                          ? 'bg-[#d4a442] text-[#09121c]'
                          : 'bg-[#0c1622] text-[#9fb1c4]'
                      }`}
                    >
                      Touch
                    </button>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-bold uppercase tracking-wider text-[#c8d4e0] mb-0.5">
                    <label htmlFor="look-sens-slider">Aim Sensitivity</label>
                    <span className="tabular-nums text-[#f4be42]">{hud.lookSensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    id="look-sens-slider"
                    data-testid="look-sens-slider"
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={hud.lookSensitivity}
                    onChange={(e) => onSetSensitivity(parseFloat(e.target.value))}
                    className="w-full accent-[#d4a442] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
                  />
                </div>

                <GamepadSettingsBlock
                  idPrefix="pause"
                  hud={hud}
                  onToggleGamepad={onToggleGamepad}
                  onSetGamepadDeadzone={onSetGamepadDeadzone}
                  onSetGamepadAdsMode={onSetGamepadAdsMode}
                  onSetGamepadCrouchMode={onSetGamepadCrouchMode}
                  onSetGamepadAdsSensScale={onSetGamepadAdsSensScale}
                />

                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
                  <span>Sniper Auto-Unscope</span>
                  <button
                    type="button"
                    data-testid="toggle-sniper-unscope"
                    onClick={onToggleSniperAutoUnscope}
                    className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                      hud.sniperAutoUnscope
                        ? 'bg-[#3ef0a033] border-[#3ef0a0] text-[#3ef0a0]'
                        : 'bg-[#0c1622] border-[#2d3b4a] text-[#9fb1c4]'
                    }`}
                  >
                    {hud.sniperAutoUnscope ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#c8d4e0]">
                  <span>Auto-Steady Scope</span>
                  <button
                    type="button"
                    data-testid="toggle-auto-steady"
                    onClick={onToggleAutoSteadyScope}
                    className={`px-2 py-0.5 rounded border text-[10px] font-black uppercase cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0] ${
                      hud.autoSteadyScope
                        ? 'bg-[#7cf8ff33] border-[#7cf8ff] text-[#7cf8ff]'
                        : 'bg-[#0c1622] border-[#2d3b4a] text-[#9fb1c4]'
                    }`}
                  >
                    {hud.autoSteadyScope ? 'On' : 'Off'}
                  </button>
                </div>

                <button
                  type="button"
                  data-testid="pause-fullscreen-btn"
                  onClick={onToggleFullscreen}
                  className="w-full py-1.5 px-2.5 bg-[#0c1622] hover:bg-[#162538] border border-[#d4a44266] rounded text-[11px] font-bold uppercase tracking-wider text-[#f4ead2] flex items-center justify-center gap-1.5 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
                >
                  <FullscreenIcon active={hud.isFullscreen} />
                  <span>{hud.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
                </button>
              </div>

              <div className="flex flex-col justify-between gap-2">
                <button
                  type="button"
                  onClick={onResume}
                  className="w-full py-2 [@media(min-height:460px)]:py-2.5 bg-[#d4a442] hover:bg-[#e5b858] text-[#09121c] font-black text-xs [@media(min-height:460px)]:text-sm uppercase tracking-wider rounded cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
                >
                  Resume Fight
                </button>
                <button
                  type="button"
                  onClick={onRestart}
                  className="w-full py-1.5 [@media(min-height:460px)]:py-2 bg-[#162333] hover:bg-[#1f3146] text-[#f4ead2] font-bold text-xs [@media(min-height:460px)]:text-sm uppercase tracking-wider rounded border border-[#d4a44266] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
                >
                  Restart Courtyard
                </button>
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="w-full py-1.5 [@media(min-height:460px)]:py-2 bg-transparent hover:bg-[#162333] text-[#9fb1c4] font-semibold text-xs [@media(min-height:460px)]:text-sm uppercase tracking-wider rounded cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#3ef0a0]"
                >
                  Return to Title
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= GAME OVER MODAL ================= */}
      {hud.phase === 'gameover' && (
        <div
          data-testid="gameover-modal"
          className="fixed inset-0 z-40 bg-[#050a10cc] flex items-center justify-center p-2.5 sm:p-4 pointer-events-auto"
        >
          <div className="w-full max-w-lg max-h-[94dvh] overflow-y-auto touch-pan-y bg-[#0c1622] border-2 border-[#e05252] rounded-md p-3.5 [@media(min-height:460px)]:p-5 md:p-7 text-center shadow-[0_16px_48px_rgba(0,0,0,0.9)]">
            <div className="text-[10px] [@media(min-height:460px)]:text-xs font-bold uppercase tracking-[0.22em] text-[#e05252] mb-0.5">
              Claimed by the High Tide
            </div>
            <h2 className="text-xl [@media(min-height:460px)]:text-2xl md:text-3xl font-black tracking-wide text-[#f4ead2] mb-2.5 [@media(min-height:460px)]:mb-5 font-serif">
              OVERBOARD
            </h2>

            <div className="grid grid-cols-2 [@media(min-width:480px)]:grid-cols-4 gap-2 mb-3 [@media(min-height:460px)]:mb-5 text-left">
              <div className="bg-[#122030] border border-[#27384d] p-2 [@media(min-height:460px)]:p-2.5 rounded">
                <div className="text-[9px] uppercase tracking-wider text-[#9fb1c4]">Wave</div>
                <div className="text-lg [@media(min-height:460px)]:text-xl font-black tabular-nums text-[#3ef0a0]">{hud.wave}</div>
              </div>
              <div className="bg-[#122030] border border-[#27384d] p-2 [@media(min-height:460px)]:p-2.5 rounded">
                <div className="text-[9px] uppercase tracking-wider text-[#9fb1c4]">Best</div>
                <div className="text-lg [@media(min-height:460px)]:text-xl font-black tabular-nums text-[#d4a442]">{hud.bestWave}</div>
              </div>
              <div className="bg-[#122030] border border-[#27384d] p-2 [@media(min-height:460px)]:p-2.5 rounded">
                <div className="text-[9px] uppercase tracking-wider text-[#9fb1c4]">Kills</div>
                <div className="text-lg [@media(min-height:460px)]:text-xl font-black tabular-nums text-[#f4ead2]">{hud.kills}</div>
              </div>
              <div className="bg-[#122030] border border-[#27384d] p-2 [@media(min-height:460px)]:p-2.5 rounded">
                <div className="text-[9px] uppercase tracking-wider text-[#9fb1c4]">Headshots</div>
                <div className="text-lg [@media(min-height:460px)]:text-xl font-black tabular-nums text-[#f4be42]">{hud.headshots}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-start="true"
                onClick={onStart}
                className="w-full py-2 [@media(min-height:460px)]:py-3 bg-[#d4a442] hover:bg-[#e5b858] text-[#09121c] font-black text-xs [@media(min-height:460px)]:text-sm uppercase tracking-wider rounded cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="w-full py-2 [@media(min-height:460px)]:py-3 bg-[#162333] hover:bg-[#1f3146] text-[#c8d4e0] font-semibold text-xs [@media(min-height:460px)]:text-sm uppercase tracking-wider rounded cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Imperative Pooled Floating Doubloon Popups (16 reusable spans, zero React churn) */}
      <div
        id="floating-points-layer"
        className={`floating-points-layer ${isTouch ? 'top-10 left-12' : 'bottom-32 left-28'}`}
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'block' : 'none' }}
      >
        {Array.from({ length: 16 }).map((_, idx) => (
          <span key={idx} className="floating-point-slot" />
        ))}
      </div>

      {/* Zero-GC Full-Screen Sniper Scope Overlay (crossfaded imperatively from engine.ts) */}
      <div
        id="sniper-scope-overlay"
        data-testid="sniper-scope-overlay"
        className="sniper-scope-overlay"
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'flex' : 'none' }}
      >
        <div className="sniper-scope-vignette" />
        <svg
          id="sniper-scope-reticle"
          className="sniper-scope-reticle"
          viewBox="0 0 400 400"
          fill="none"
        >
          {/* Outer machined brass/steel scope lens ring + subtle glass highlight */}
          <circle cx="200" cy="200" r="192" stroke="#0b1117" strokeWidth="14" />
          <circle cx="200" cy="200" r="185" stroke="rgba(124, 248, 255, 0.26)" strokeWidth="1.3" />
          <path d="M 62 110 A 164 164 0 0 1 148 45" stroke="rgba(165, 243, 252, 0.14)" strokeWidth="2.4" strokeLinecap="round" />

          {/* Heavy outer stadia posts */}
          <line x1="14" y1="200" x2="112" y2="200" stroke="#05080d" strokeWidth="3.2" />
          <line x1="288" y1="200" x2="386" y2="200" stroke="#05080d" strokeWidth="3.2" />
          <line x1="200" y1="288" x2="200" y2="386" stroke="#05080d" strokeWidth="3.2" />
          <line x1="200" y1="14" x2="200" y2="112" stroke="#05080d" strokeWidth="2.4" />

          {/* Fine center hairline cross */}
          <line x1="112" y1="200" x2="195" y2="200" stroke="rgba(8, 12, 18, 0.92)" strokeWidth="1.15" />
          <line x1="205" y1="200" x2="288" y2="200" stroke="rgba(8, 12, 18, 0.92)" strokeWidth="1.15" />
          <line x1="200" y1="112" x2="200" y2="195" stroke="rgba(8, 12, 18, 0.92)" strokeWidth="1.15" />
          <line x1="200" y1="205" x2="200" y2="288" stroke="rgba(8, 12, 18, 0.92)" strokeWidth="1.15" />

          {/* Mildot rangefinder hash marks (horizontal & vertical) */}
          <circle cx="136" cy="200" r="1.9" fill="#070b10" />
          <circle cx="158" cy="200" r="1.9" fill="#070b10" />
          <circle cx="180" cy="200" r="1.7" fill="#070b10" />
          <circle cx="220" cy="200" r="1.7" fill="#070b10" />
          <circle cx="242" cy="200" r="1.9" fill="#070b10" />
          <circle cx="264" cy="200" r="1.9" fill="#070b10" />

          <circle cx="200" cy="136" r="1.9" fill="#070b10" />
          <circle cx="200" cy="158" r="1.9" fill="#070b10" />
          <circle cx="200" cy="180" r="1.7" fill="#070b10" />
          <circle cx="200" cy="220" r="1.7" fill="#070b10" />
          <circle cx="200" cy="242" r="1.9" fill="#070b10" />
          <circle cx="200" cy="264" r="1.9" fill="#070b10" />

          {/* Ballistic drop stadia bars on lower post */}
          <line x1="191" y1="228" x2="209" y2="228" stroke="#070b10" strokeWidth="1.2" />
          <line x1="187" y1="252" x2="213" y2="252" stroke="#070b10" strokeWidth="1.2" />
          <line x1="183" y1="276" x2="217" y2="276" stroke="#070b10" strokeWidth="1.2" />

          {/* Crisp illuminated center targeting dot */}
          <circle cx="200" cy="200" r="2.0" fill="#7cf8ff" opacity="0.95" />
        </svg>

        <div id="scope-breath-hud" className="scope-breath-hud">
          <span id="scope-breath-label" className="scope-breath-label">
            [SHIFT] HOLD BREATH
          </span>
          <div className="scope-breath-track">
            <div id="scope-breath-fill" className="scope-breath-fill" />
          </div>
        </div>
      </div>

      {/* Imperative Directional Crimson Damage Arcs (4 reusable rotating crescents around reticle) */}
      <div
        id="damage-indicator-layer"
        className="damage-indicator-layer"
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'flex' : 'none' }}
      >
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="damage-arc-slot">
            <svg viewBox="0 0 100 40" className="damage-arc-svg" fill="none">
              <path
                d="M12 28 Q50 4 88 28 L80 34 Q50 15 20 34 Z"
                fill="rgba(235, 36, 46, 0.92)"
                stroke="#ff9b9b"
                strokeWidth="1.2"
              />
            </svg>
          </div>
        ))}
      </div>

      {/* Pooled "+10" Hit Point Markers directly above center crosshair (10 reusable spans, zero GC) */}
      <div
        id="reticle-hit-points"
        data-testid="reticle-hit-points"
        className="reticle-hit-points"
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'block' : 'none' }}
      >
        {Array.from({ length: 10 }).map((_, idx) => (
          <span key={idx} className="reticle-point-slot" />
        ))}
      </div>

      {/* Imperative Last-Rombie Compass Pill (top-center, shown only when 1 Rombie remains at end of wave) */}
      <div
        id="last-rombie-compass"
        className="last-rombie-compass"
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'flex' : 'none' }}
      >
        <svg id="last-rombie-arrow" viewBox="0 0 24 24" className="last-rombie-arrow" fill="currentColor">
          <path d="M12 2L19 20L12 16L5 20L12 2Z" />
        </svg>
        <span id="last-rombie-dist" className="text-[10px] font-black uppercase tracking-wider text-[#f4ead2] tabular-nums">
          LAST ROMBIE
        </span>
      </div>

      {/* Dynamic Crosshair & Hitmarker HUD (always mounted for zero-churn 60 FPS transforms) */}
      <div
        id="reticle-root"
        className="reticle-root"
        aria-hidden="true"
        style={{ display: hud.phase === 'playing' && !showPortraitGuard ? 'flex' : 'none' }}
      >
        <div id="reticle-top" className="reticle-bar reticle-v" />
        <div id="reticle-bottom" className="reticle-bar reticle-v" />
        <div id="reticle-left" className="reticle-bar reticle-h" />
        <div id="reticle-right" className="reticle-bar reticle-h" />
        <div id="reticle-pip" className="reticle-pip" />
        <div id="hitmarker" className="hitmarker">
          <span className="hm-kill-ring" />
          <span className="hm-leg hm-tl" />
          <span className="hm-leg hm-tr" />
          <span className="hm-leg hm-bl" />
          <span className="hm-leg hm-br" />
        </div>
      </div>
    </div>
  );
};
