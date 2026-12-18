# AGENTS.md — Call of Booty: Rombies (Master Project Rules)

## Project Identity & Baseline
- Game: Call of Booty: Rombies — 3D Three.js + TypeScript Call of Duty Zombies-style browser shooter.
- Repo: https://github.com/frankiegluisi-cyber/Call-of-Booty.git
- Current verified baseline (Dec 18, 2026):
  - `npx tsc --noEmit`: 0 errors.
  - `npx tsx src/game/*.test.ts`: 66/66 passing across 11 test files (`ai`, `armory`, `barricades`, `combatHud`, `hitboxes`, `mercenary`, `riotDuo`, `state`, `turret`, `weapons`, `windows`).
  - `npm run build` (Vite 8 / rolldown): requires Node 20.12+.
- Never start a brand-new project or rewrite entire files. Apply surgical, modular, phased patches only.

## Mandatory 60 FPS & Rendering Rules
- Target: locked 60 FPS on desktop and mobile landscape (`100vw x 100dvh`).
- Renderer: `shadowMap.enabled = false`, cap DPR (`1.5` desktop / `1.25` mobile).
- Lighting: strictly MAX 2 lights total (`HemisphereLight` + `DirectionalLight`). Zero new `PointLight`s. Zero `RoomEnvironment` / `PMREMGenerator`.
- Materials:
  - `MeshLambertMaterial` for world, structures, enemies, NPCs, turrets, and props.
  - `MeshPhongMaterial` strictly for first-person weapon viewmodels.
  - `MeshBasicMaterial` for glowing beacons, tracers, particles, and HUD sprites.
- Memory & GC: zero per-frame heap allocations in hot loops (`update`, `render`, AI ticks). Reuse module-scoped scratch vectors, instanced pools (shadows, tracers, sparks, power-ups), and fixed DOM pools (`+10` hit markers).
- Teardown: always dispose added meshes, geometries, materials, and listeners cleanly in `engine.dispose()` and reset all state cleanly on match restart / game over.

## Active Working Systems (Do Not Break)
- Expanded Armory hub with exterior player spawn (`src/game/armory.ts`).
- Buyable South entrance door (750 Doubloons), auto-closing behind player; zombies route to windows only.
- Two breakable boarded windows (6 boards max, zombie rip/vault entry, player Hold-E repair, slower shoot-first Mercenary repair).
- Hireable Armory Mercenary (1,500 Doubloons, `mercenary-badge`, Guard + 5-round Sniper support).
- Hireable Riot Shield Duo (1,000 Doubloons, exterior terminal, closest-2 aggro + shield bash, view-cone transparency + shoot-through, 30-hit shield break + suicide bomb, follows into armory).
- Deployable Barricade Auto-Turret (front center between view cutouts, wave-scaled damage, cleans up on break).
- Stuck-zombie auto-respawn (>5s displacement check in `src/game/ai.ts`).
- Pooled `+10` crosshair hit point markers (`src/game/combatHud.ts`).
- Unified 9-weapon `WeaponSpec` system (`src/game/weapons.ts`), sniper scope + hold-breath, reload canceling, layered Web Audio (`src/game/audio.ts`).
- Mystery Box (950 Doubloons), Grenade/Claymore Station, and `Iron Kraken Rum` perk machine (2,000 Doubloons).

## Hard Exclusions (Never Do Without Explicit Request)
- Do NOT modify deployable sandbag barricade placement, HP (25 HP), 2 view cutouts, or hidden-until-damaged billboard bar.
- Do NOT add a sandbag barricade repair loop or mobile barricade button.
- Do NOT import or swap in the 5 unused root `.glb` files unless the user explicitly asks for the `.glb` pass. (When adding `.glb` loaders later, cache models, use `GLTFLoader` inside `try/catch`, and fall back to procedural meshes via `setExternalModelFactory`.)

## Workflow & Verification Protocol
1. Start complex tasks in `/plan` mode and keep edits strictly scoped to the smallest set of files.
2. Check existing helpers before writing new ones (e.g., reuse `getPackAPunchedSpec` in `src/game/weapons.ts`).
3. Keep gameplay modules cleanly separated (`state.ts`, `weapons.ts`, `ai.ts`, `armory.ts`, `mercenary.ts`, `riotDuo.ts`, `turret.ts`, `powerups.ts`, `audio.ts`, `hud.tsx`, `engine.ts`).
4. After EVERY change batch, run and pass:
   - `npx tsc --noEmit`
   - `npx tsx src/game/*.test.ts`
   - `npm run build`
5. Smoke-test in the built-in browser at desktop and mobile landscape widths to verify zero console errors and clean HUD layout.
6. End every summary with: files modified, new constants/coordinates, test count, and any remaining caveats.

## Active Backlog (Priority Order)
1. Wire Pack-a-Punch kiosk (5,000 Doubloons) using existing `getPackAPunchedSpec`.
2. Add pooled 4-drop Power-Up system (`src/game/powerups.ts`: Max Ammo, Insta-Kill, Double Points, Nuke).
3. Add `riot-duo-badge` (shield integrity pips + arming state) next to `mercenary-badge` in `src/game/hud.tsx`.
4. Additional Perk Machines (Speed Cola / Double Tap / Stamin-Up equivalents) themed as cursed pirate rums.
5. Future separate pass: `.glb` asset swaps via `WeaponAttachPoints` & `setExternalModelFactory`.
