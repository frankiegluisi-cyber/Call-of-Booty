# Call of Booty: Rombies — Engineering & Design Guide

## Vision
A tight, responsive, cursed-pirate Call of Duty Zombies wave shooter built in Three.js + TypeScript for desktop and mobile landscape (`100vw x 100dvh`). Prioritize **instant game feel, clear sightlines, and locked 60 FPS** over bloated features or heavy visual effects.

## How To Work In This Repo
- Treat this codebase as production. Make small, isolated, reviewable changes—never rewrite a working file to solve a localized bug.
- Use `/plan` before touching more than two files.
- Push back honestly before coding if a request hurts frame rate, breaks mobile playability, risks regressions, or has a cleaner design—state the risk and suggest the better alternative.
- Every task finishes with: exact files changed, verification output, known caveats, and the highest-impact next step.

## Architecture Map (`src/game/`)
- `engine.ts` — Main game loop, scene setup, camera, input wiring, and full `dispose()` teardown.
- `state.ts` — Pure simulation state, waves, economy (Doubloons), scores, and match resets.
- `weapons.ts` — Unified `WeaponSpec` registry (9 weapons, ballistics, ADS/sniper scope, reload cancel, and `getPackAPunchedSpec` helper).
- `ai.ts` — Throttled 15 Hz zombie AI, targeting, breach routing, and >5s stuck-zombie auto-relocation.
- `armory.ts` — Expanded Armory hub, auto-closing entrance door, and two breakable/repairable boarded windows.
- `mercenary.ts` & `riotDuo.ts` — Companion AI (Armory guard/sniper + Riot Shield intercept/bash/suicide-bomb duo).
- `turret.ts` — Wave-scaled auto-turret defense attachment.
- `glbAssets.ts` — `GLTFLoader` + `DRACOLoader` + `KHR_materials_pbrSpecularGlossiness` pipeline, `setExternalModelFactory`, `WeaponAttachPoints`, procedural fallbacks, and `window.__glbStatus`.
- `combatHud.ts` & `hud.tsx` — React HUD, crosshair bloom, sniper overlay, and pooled `+10` hit point markers.
- `audio.ts` — Zero-asset procedural Web Audio synthesizer.

## 3D Asset & Performance Budget
- **Frame target:** 60 FPS steady on mid-tier laptops and phones.
- **Renderer:** `shadowMap.enabled = false`. Cap DPR at `1.5` desktop / `1.25` mobile.
- **Lighting:** Hard cap of 2 scene lights (`HemisphereLight` + `DirectionalLight`). No dynamic `PointLight`s, no `RoomEnvironment`, no `PMREMGenerator`.
- **Materials:** `MeshLambertMaterial` for world/enemies/NPCs/props, `MeshPhongMaterial` only for first-person viewmodels, `MeshBasicMaterial` for emissive beacons, tracers, and particles.
- **Memory & GC:** Zero heap allocations inside frame loops or 15 Hz AI ticks. Reuse scratch vectors, instanced pools, and fixed DOM pools. Cleanly dispose geometries, materials, textures, `AnimationMixer`s, and event listeners in `engine.dispose()`.
- **GLB pipeline:** Root `.glb` files are served via `vite.config.ts` (`/models/` + `/draco/`). Optimize triangle counts and merge static meshes in Blender *before* adding new models. Always wrap loads in `try/catch` with procedural fallback meshes and update `window.__glbStatus`.

## Gunplay & Game-Feel Standards
- Shots, tracers, and hitboxes must feel crisp and fair: Head > Torso > Limb priority, immediate hitmarker + `+10` feedback, unmistakable audio cues, and zero friendly-fire obstruction from companion NPCs.
- Keep world prompts readable at a glance, economy numbers consistent, and mobile landscape touch controls unobstructed.
- Every timed ability, drop, companion, or animation state must reset cleanly on wave restart and game over.

## Verification Checklist (Required After Every Change)
1. `npx tsc --noEmit` — 0 errors.
2. `npx tsx src/game/*.test.ts` — 100% passing (add targeted unit tests for every new mechanic).
3. `npm run build` — clean Vite build (Node 20.12+).
4. Browser smoke check — zero console errors, verify `window.__glbStatus` and affected HUD/gameplay in the preview.

## Repo Hygiene
- Keep `vite.config.ts` model/draco routes intact.
- Do not delete `.aistudio/` inside Google AI Studio (exclude it only from standalone export ZIPs).
- When `src/game/glbAssets.test.ts` is updated, prefer `fileURLToPath(import.meta.url)` over `import.meta.dirname` so tests pass on both Node 18 and Node 20+.

## Current Priorities
1. Add a Riot Duo status/shield-integrity HUD badge beside `mercenary-badge`.
2. Wire Pack-a-Punch (using existing `getPackAPunchedSpec`) and a pooled 4-drop Power-Up system (Max Ammo, Insta-Kill, Double Points, Nuke).
3. Consolidate cloned zombie hit-flash materials and add more cursed-rum perk machines.
