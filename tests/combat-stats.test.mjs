import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteCombatStats,
  getCombatStatsStorageKey,
  getPlayerHpBarPercent,
  isCombatStats,
  readCombatStats,
  writeCombatStats
} from "../src/combat-stats.ts";

function createStorage() {
  const values = new Map();
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  };
}

const scope = { roomId: "room-1", sceneId: "scene-1", tokenId: "token-1" };

test("storage keys are scoped to room, scene, and token", () => {
  const key = getCombatStatsStorageKey(scope);
  assert.notEqual(key, getCombatStatsStorageKey({ ...scope, sceneId: "scene-2" }));
  assert.notEqual(key, getCombatStatsStorageKey({ ...scope, tokenId: "token-2" }));
});

test("valid stats round-trip through local storage", () => {
  const storage = createStorage();
  const stats = { hp: { current: 17, maximum: 24, temporary: 5 }, ac: 16 };
  writeCombatStats(storage, scope, stats);
  assert.deepEqual(readCombatStats(storage, scope), stats);
});

test("invalid or corrupted records are not returned", () => {
  const storage = createStorage();
  storage.setItem(getCombatStatsStorageKey(scope), "{broken");
  assert.equal(readCombatStats(storage, scope), null);
  assert.equal(isCombatStats({ hp: { current: -1, maximum: 20, temporary: 0 }, ac: 12 }), false);
  assert.equal(isCombatStats({ hp: { current: 2, maximum: 0, temporary: 0 }, ac: 12 }), false);
  assert.equal(isCombatStats({ hp: null, ac: Infinity }), false);
});

test("invalid stats cannot be written", () => {
  const storage = createStorage();
  assert.throws(() => writeCombatStats(storage, scope, {
    hp: { current: 10, maximum: 0, temporary: 0 },
    ac: 12
  }));
});

test("player HP bar exposes only a clamped percentage", () => {
  assert.equal(getPlayerHpBarPercent({ hp: { current: 15, maximum: 30, temporary: 8 }, ac: 18 }), 50);
  assert.equal(getPlayerHpBarPercent({ hp: { current: 40, maximum: 30, temporary: 0 }, ac: null }), 100);
  assert.equal(getPlayerHpBarPercent({ hp: { current: 0, maximum: 30, temporary: 0 }, ac: 12 }), 0);
  assert.equal(getPlayerHpBarPercent({ hp: null, ac: 12 }), null);
});

test("records can be deleted without affecting other tokens", () => {
  const storage = createStorage();
  writeCombatStats(storage, scope, { hp: null, ac: 15 });
  deleteCombatStats(storage, scope);
  assert.equal(readCombatStats(storage, scope), null);
});
