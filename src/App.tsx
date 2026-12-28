import { useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/engine';
import { GameHud } from './game/hud';
import { buildHudSnapshot, createInitialGameState, HudSnapshot } from './game/state';

const INITIAL_HUD: HudSnapshot = buildHudSnapshot(
  createInitialGameState(),
  null,
  false,
  60,
  0,
  0
);

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new GameEngine(container, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#070d14]">
      {/* Isolated WebGL canvas container (never re-rendered by HUD state changes) */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Decoupled React HUD & Game Shell */}
      <GameHud
        hud={hud}
        onStart={() => engineRef.current?.startGame()}
        onResume={() => engineRef.current?.resumeGame()}
        onRestart={() => engineRef.current?.startGame()}
        onReturnTitle={() => engineRef.current?.returnToTitle()}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onTogglePerf={() => engineRef.current?.togglePerfOverlay()}
        onToggleFullscreen={() => engineRef.current?.toggleFullscreen()}
        onPause={() => engineRef.current?.pauseGame()}
        onSelectWeapon={(id) => engineRef.current?.switchWeapon(id)}
        onSetControlMode={(mode) => engineRef.current?.setControlMode(mode)}
        onSetSensitivity={(val) => engineRef.current?.setLookSensitivity(val)}
        onTouchMove={(x, y, sprint) => engineRef.current?.setTouchMove(x, y, sprint)}
        onTouchLook={(dx, dy) => engineRef.current?.applyTouchLook(dx, dy)}
        onTouchFire={(held) => engineRef.current?.setTouchFire(held)}
        onTouchTapFire={() => engineRef.current?.triggerTouchTapFire()}
        onToggleAds={() => engineRef.current?.toggleAds()}
        onTouchSteady={(held) => engineRef.current?.setTouchSteady(held)}
        onToggleSniperAutoUnscope={() => engineRef.current?.toggleSniperAutoUnscope()}
        onToggleAutoSteadyScope={() => engineRef.current?.toggleAutoSteadyScope()}
        onTriggerJump={() => engineRef.current?.triggerJump()}
        onTriggerReload={() => engineRef.current?.triggerReload()}
        onTriggerInteract={() => engineRef.current?.triggerInteract()}
        onTouchInteractHeld={(held) => engineRef.current?.setTouchInteractHeld(held)}
        onThrowGrenade={() => engineRef.current?.triggerThrowGrenade()}
        onPlaceClaymore={() => engineRef.current?.triggerPlaceClaymore()}
        onToggleGamepad={() => engineRef.current?.toggleGamepadEnabled()}
        onSetGamepadDeadzone={(val) => engineRef.current?.setGamepadDeadzone(val)}
        onSetGamepadAdsMode={(mode) => engineRef.current?.setGamepadAdsMode(mode)}
        onSetGamepadCrouchMode={(mode) => engineRef.current?.setGamepadCrouchMode(mode)}
        onSetGamepadAdsSensScale={(val) => engineRef.current?.setGamepadAdsSensScale(val)}
        onActivateOverdrive={() => engineRef.current?.triggerKrakenOverdrive()}
      />
    </main>
  );
}
