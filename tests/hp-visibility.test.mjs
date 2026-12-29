import test from "node:test";
import assert from "node:assert/strict";
import {
  createPlayerHpBar,
  createPlayerHpBarMap,
  readPlayerHpBarVisibility
} from "../src/hp-visibility.ts";

test("HP bar visibility fails closed until a valid shared setting exists", () => {
  assert.equal(readPlayerHpBarVisibility(undefined), null);
  assert.equal(readPlayerHpBarVisibility("true"), null);
  assert.equal(readPlayerHpBarVisibility(true), true);
  assert.equal(readPlayerHpBarVisibility(false), false);
});

test("player-facing HP data contains only token ID and percentage", () => {
  const stats = { hp: { current: 12, maximum: 20, temporary: 4 }, ac: 17 };
  const bar = createPlayerHpBar("token-1", stats, true);
  assert.deepEqual(bar, { tokenId: "token-1", percent: 60 });
  assert.deepEqual(Object.keys(bar).sort(), ["percent", "tokenId"]);
  assert.equal(JSON.stringify(bar).includes("current"), false);
  assert.equal(JSON.stringify(bar).includes("maximum"), false);
  assert.equal(JSON.stringify(bar).includes("temporary"), false);
  assert.equal(JSON.stringify(bar).includes("ac"), false);
});

test("disabled visibility publishes no HP-derived state", () => {
  const stats = { hp: { current: 12, maximum: 20, temporary: 4 }, ac: 17 };
  assert.equal(createPlayerHpBar("token-1", stats, false), null);
  assert.deepEqual(createPlayerHpBarMap([{ tokenId: "token-1", stats }], false), {});
});
