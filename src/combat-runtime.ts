import OBR from "@owlbear-rodeo/sdk";
import {
  COMBAT_SCENE_ID_KEY,
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  PLAYER_AC_DATA_KEY
} from "./constants";
import {
  getBrowserLocalStorage,
  getCombatStatsStorageKey,
  readCombatStats,
  getPlayerHpBarPercent,
  getPlayerAcMap,
  type CombatStatsScope,
  type StorageLike,
  type CombatStats
} from "./combat-stats";

export async function ensureCombatSceneId(): Promise<string> {
  const metadata = await OBR.scene.getMetadata();
  const existing = metadata[COMBAT_SCENE_ID_KEY];
  if (typeof existing === "string" && existing.trim()) return existing;
  if (await OBR.player.getRole() !== "GM") {
    throw new Error("The GM must initialize Combat HP for this scene first.");
  }
  const sceneId = crypto.randomUUID();
  await OBR.scene.setMetadata({ [COMBAT_SCENE_ID_KEY]: sceneId });
  return sceneId;
}

export async function getCombatStatsScope(tokenId: string): Promise<CombatStatsScope> {
  if (!OBR.room.id) throw new Error("Owlbear room is not ready.");
  const sceneId = await ensureCombatSceneId();
  return { roomId: OBR.room.id, sceneId, tokenId };
}

export async function getPlayerHpBarSetting(): Promise<boolean | null> {
  const metadata = await OBR.scene.getMetadata();
  const value = metadata[PLAYER_HP_BAR_VISIBILITY_KEY];
  return typeof value === "boolean" ? value : null;
}

function sceneStoragePrefix(scope: Omit<CombatStatsScope, "tokenId">): string {
  return [
    "com.example.combat-turn-indicator/combat-stats/v1",
    encodeURIComponent(scope.roomId),
    encodeURIComponent(scope.sceneId)
  ].join(":") + ":";
}

export function buildPlayerHpBarMap(
  storage: StorageLike,
  scope: Omit<CombatStatsScope, "tokenId">
): Record<string, number> {
  const prefix = sceneStoragePrefix(scope);
  const result: Record<string, number> = {};
  const browserStorage = storage as StorageLike & { length?: number; key?: (index: number) => string | null };
  if (typeof browserStorage.length !== "number" || typeof browserStorage.key !== "function") return result;
  for (let index = 0; index < browserStorage.length; index++) {
    const key = browserStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const tokenId = decodeURIComponent(key.slice(prefix.length));
    const stats = readCombatStats(storage, { ...scope, tokenId });
    const percent = getPlayerHpBarPercent(stats);
    if (percent !== null) result[tokenId] = percent;
  }
  return result;
}


export function buildGmCombatStatsMap(
  storage: StorageLike,
  scope: Omit<CombatStatsScope, "tokenId">
): Record<string, CombatStats> {
  const prefix = sceneStoragePrefix(scope);
  const result: Record<string, CombatStats> = {};
  const browserStorage = storage as StorageLike & { length?: number; key?: (index: number) => string | null };
  if (typeof browserStorage.length !== "number" || typeof browserStorage.key !== "function") return result;
  for (let index = 0; index < browserStorage.length; index++) {
    const key = browserStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const tokenId = decodeURIComponent(key.slice(prefix.length));
    const stats = readCombatStats(storage, { ...scope, tokenId });
    if (stats && (stats.hp || stats.ac !== null)) result[tokenId] = stats;
  }
  return result;
}

export async function publishPlayerHpBarMap(): Promise<void> {
  if (await OBR.player.getRole() !== "GM") return;
  const enabled = await getPlayerHpBarSetting();
  if (enabled !== true) {
    await OBR.scene.setMetadata({ [PLAYER_HP_BAR_DATA_KEY]: {} });
    return;
  }
  const sceneId = await ensureCombatSceneId();
  const map = buildPlayerHpBarMap(getBrowserLocalStorage(), {
    roomId: OBR.room.id,
    sceneId
  });
  await OBR.scene.setMetadata({ [PLAYER_HP_BAR_DATA_KEY]: map });
}

export async function publishPlayerHpBarForToken(tokenId: string): Promise<void> {
  if (await OBR.player.getRole() !== "GM") return;
  const enabled = await getPlayerHpBarSetting();
  const sceneId = await ensureCombatSceneId();
  const scope = { roomId: OBR.room.id, sceneId };
  const storage = getBrowserLocalStorage();
  const metadata = await OBR.scene.getMetadata();

  const hpMap: Record<string, number> = metadata[PLAYER_HP_BAR_DATA_KEY]
    && typeof metadata[PLAYER_HP_BAR_DATA_KEY] === "object"
    ? { ...(metadata[PLAYER_HP_BAR_DATA_KEY] as Record<string, number>) }
    : {};
  const stats = readCombatStats(storage, { ...scope, tokenId });
  const percent = enabled ? getPlayerHpBarPercent(stats) : null;
  if (percent === null) delete hpMap[tokenId];
  else hpMap[tokenId] = percent;

  // AC is intentionally shared with all room participants, independently of
  // the HP visibility setting. Only the AC number is published, never exact HP.
  const acMap: Record<string, number> = metadata[PLAYER_AC_DATA_KEY]
    && typeof metadata[PLAYER_AC_DATA_KEY] === "object"
    ? { ...(metadata[PLAYER_AC_DATA_KEY] as Record<string, number>) }
    : {};
  if (stats?.ac !== null && stats?.ac !== undefined && Number.isFinite(stats.ac) && stats.ac > 0) {
    acMap[tokenId] = stats.ac;
  } else {
    delete acMap[tokenId];
  }

  await OBR.scene.setMetadata({
    [PLAYER_HP_BAR_DATA_KEY]: hpMap,
    [PLAYER_AC_DATA_KEY]: acMap
  });
}

export async function setPlayerHpBarSetting(show: boolean): Promise<void> {
  if (await OBR.player.getRole() !== "GM") throw new Error("Only the GM can change HP visibility.");
  const sceneId = await ensureCombatSceneId();
  const scope = { roomId: OBR.room.id, sceneId };
  const storage = getBrowserLocalStorage();
  const playerHpBars = show ? buildPlayerHpBarMap(storage, scope) : {};
  const playerAcValues = getPlayerAcMap(storage, scope);
  await OBR.scene.setMetadata({
    [PLAYER_HP_BAR_VISIBILITY_KEY]: show,
    [PLAYER_HP_BAR_DATA_KEY]: playerHpBars,
    [PLAYER_AC_DATA_KEY]: playerAcValues
  });
}

export function getStatsStorage() {
  return getBrowserLocalStorage();
}
