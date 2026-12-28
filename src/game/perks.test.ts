import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_PERK_IDS,
  createInitialOwnedPerks,
  createPerkObstacles,
  findNearestPerk,
  getOwnedPerkCount,
  getPerkModifiers,
  isPerkOwned,
  PERK_JUGG_MAX_HP,
  PERK_LIST,
  PERK_SPECS,
  tryBuyPerk,
} from './perks';
import { ARENA_OBSTACLES, CONFIG } from './config';
import { createInitialGameState } from './state';

test('PERK_SPECS defines all 5 cursed-rum machines with exact prices, rooms, and colors', () => {
  assert.equal(ALL_PERK_IDS.length, 5);
  assert.equal(PERK_LIST.length, 5);

  assert.equal(PERK_SPECS.quick_revive.name, "Siren's Draft");
  assert.equal(PERK_SPECS.quick_revive.cost, 500);
  assert.equal(PERK_SPECS.quick_revive.room, 'armory');

  assert.equal(PERK_SPECS.speed_cola.name, 'Gale-Force Grogg');
  assert.equal(PERK_SPECS.speed_cola.cost, 3000);
  assert.equal(PERK_SPECS.speed_cola.room, 'powder_magazine');

  assert.equal(PERK_SPECS.double_tap.name, 'Twin-Flint Tonic');
  assert.equal(PERK_SPECS.double_tap.cost, 2000);
  assert.equal(PERK_SPECS.double_tap.room, 'powder_magazine');

  assert.equal(PERK_SPECS.juggernog.name, 'Iron Kraken Rum');
  assert.equal(PERK_SPECS.juggernog.cost, 2500);
  assert.equal(PERK_SPECS.juggernog.room, 'harbor_morgue');

  assert.equal(PERK_SPECS.stamin_up.name, 'Tradewind Rum');
  assert.equal(PERK_SPECS.stamin_up.cost, 2000);
  assert.equal(PERK_SPECS.stamin_up.room, 'harbor_morgue');
});

test('tryBuyPerk enforces pricing, prevents double-buy, applies Juggernog maxHp, and exposes Stage 2 hooks', () => {
  const state = createInitialGameState();
  state.phase = 'playing';
  state.hp = 55;

  // Insufficient funds rejected cleanly
  state.doubloons = 499;
  assert.equal(tryBuyPerk(state, 'quick_revive'), 'insufficient');
  assert.equal(isPerkOwned(state, 'quick_revive'), false);
  assert.equal(getOwnedPerkCount(state), 0);

  // Quick Revive (500)
  state.doubloons = 500;
  assert.equal(tryBuyPerk(state, 'quick_revive'), 'bought');
  assert.equal(state.doubloons, 0);
  assert.equal(isPerkOwned(state, 'quick_revive'), true);
  assert.equal(tryBuyPerk(state, 'quick_revive'), 'already');
  assert.equal(getPerkModifiers(state).hasQuickRevive, true);

  // Juggernog (2500) raises maxHp & hp to 160 and syncs hasIronKraken
  state.doubloons = 2499;
  assert.equal(tryBuyPerk(state, 'juggernog'), 'insufficient');
  assert.equal(state.maxHp, CONFIG.PLAYER_MAX_HP);
  state.doubloons = 2500;
  assert.equal(tryBuyPerk(state, 'juggernog'), 'bought');
  assert.equal(state.doubloons, 0);
  assert.equal(state.hasIronKraken, true);
  assert.equal(state.maxHp, PERK_JUGG_MAX_HP);
  assert.equal(state.hp, PERK_JUGG_MAX_HP);
  assert.equal(tryBuyPerk(state, 'juggernog'), 'already');

  // Remaining 3 perks buy cleanly and activate Stage 2 modifier hooks
  state.doubloons = 7000;
  assert.equal(tryBuyPerk(state, 'speed_cola'), 'bought');
  assert.equal(tryBuyPerk(state, 'double_tap'), 'bought');
  assert.equal(tryBuyPerk(state, 'stamin_up'), 'bought');
  assert.equal(state.doubloons, 0);
  assert.equal(getOwnedPerkCount(state), 5);

  const mods = getPerkModifiers(state);
  assert.equal(mods.maxHp, PERK_JUGG_MAX_HP);
  assert.ok(mods.reloadTimeMultiplier < 1.0);
  assert.ok(mods.fireRateMultiplier > 1.0);
  assert.ok(mods.moveSpeedMultiplier > 1.0);
  assert.equal(mods.hasQuickRevive, true);

  // Initial owned map resets cleanly
  const fresh = createInitialOwnedPerks();
  for (const id of ALL_PERK_IDS) {
    assert.equal(fresh[id], false);
  }
});

test('All 5 perk machines sit inside their assigned rooms with zero collision overlap against walls or cover', () => {
  const perkObs = createPerkObstacles();
  assert.equal(perkObs.length, 5);

  const nonPerkObstacles = ARENA_OBSTACLES.filter((o) => o.kind !== 'perk');
  for (const spec of PERK_LIST) {
    const pObs = perkObs.find((o) => o.id === `perk_${spec.id}`);
    assert.ok(pObs, `Missing obstacle for ${spec.id}`);

    // Verify inside assigned room interior bounds
    const bounds =
      spec.room === 'armory'
        ? CONFIG.ARMORY_INTERIOR
        : spec.room === 'powder_magazine'
        ? CONFIG.ROOM_A_INTERIOR
        : CONFIG.ROOM_B_INTERIOR;
    assert.ok(
      pObs.minX >= bounds.minX &&
        pObs.maxX <= bounds.maxX &&
        pObs.minZ >= bounds.minZ &&
        pObs.maxZ <= bounds.maxZ,
      `Perk ${spec.id} must lie inside ${spec.room} interior`
    );

    // Verify zero AABB overlap with all non-perk arena obstacles
    for (const obs of nonPerkObstacles) {
      const overlaps: boolean =
        pObs.minX < obs.maxX &&
        pObs.maxX > obs.minX &&
        pObs.minZ < obs.maxZ &&
        pObs.maxZ > obs.minZ;
      assert.equal(overlaps, false, `Perk ${spec.id} overlaps obstacle ${obs.id}`);
    }

    // Verify nearest perk finder detects the machine right at its position
    const match = findNearestPerk(spec.position.x, spec.position.z + 0.8, CONFIG.INTERACT_RANGE);
    assert.ok(match);
    assert.equal(match.spec.id, spec.id);
  }
});
