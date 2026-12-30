export interface HPData {
  current: number;
  maximum: number;
  temporary: number;
}

/** Applies signed damage/healing while respecting D&D temporary HP and max HP rules. */
export function applyHpAdjustment(hp: HPData, amount: number): HPData {
  if (!isHPData(hp) || !Number.isFinite(amount) || amount === 0) {
    throw new TypeError("HP adjustment requires valid HP and a non-zero finite amount");
  }
  if (amount > 0) {
    return { ...hp, current: Math.min(hp.maximum, hp.current + amount) };
  }
  let damage = Math.abs(amount);
  const absorbed = Math.min(hp.temporary, damage);
  const temporary = hp.temporary - absorbed;
  damage -= absorbed;
  return { ...hp, current: Math.max(0, hp.current - damage), temporary };
}

export interface CombatStats {
  hp: HPData | null;
  ac: number | null;
  height?: number | null;
}

export interface CombatStatsScope {
  roomId: string;
  sceneId: string;
  tokenId: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_NAMESPACE = "com.example.combat-turn-indicator/combat-stats/v1";

function requireScope(scope: CombatStatsScope): void {
  for (const [field, value] of Object.entries(scope)) {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new TypeError(`Combat stats scope requires a non-empty ${field}`);
    }
  }
}

/** Shared key prefix for all stats belonging to one room and scene. */
export function getCombatStatsStoragePrefix(
  scope: Omit<CombatStatsScope, "tokenId">
): string {
  for (const [field, value] of Object.entries(scope)) {
    if (typeof value !== "string" || value.trim().length === 0) {
      throw new TypeError(`Combat stats scope requires a non-empty ${field}`);
    }
  }
  return [
    STORAGE_NAMESPACE,
    encodeURIComponent(scope.roomId),
    encodeURIComponent(scope.sceneId)
  ].join(":") + ":";
}

/** Exact stats are stored in the GM browser's local storage, scoped per token. */
export function getCombatStatsStorageKey(scope: CombatStatsScope): string {
  requireScope(scope);
  return getCombatStatsStoragePrefix(scope) + encodeURIComponent(scope.tokenId);
}

export function isHPData(value: unknown): value is HPData {
  if (!value || typeof value !== "object") return false;
  const hp = value as Partial<HPData>;
  return Number.isFinite(hp.current)
    && (hp.current as number) >= 0
    && Number.isFinite(hp.maximum)
    && (hp.maximum as number) > 0
    && Number.isFinite(hp.temporary)
    && (hp.temporary as number) >= 0;
}

export function isCombatStats(value: unknown): value is CombatStats {
  if (!value || typeof value !== "object") return false;
  const stats = value as Partial<CombatStats>;
  const validHp = stats.hp === null || isHPData(stats.hp);
  const validAc = stats.ac === null
    || (typeof stats.ac === "number" && Number.isFinite(stats.ac) && stats.ac >= 0);
  const validHeight = stats.height === undefined || stats.height === null
    || (typeof stats.height === "number" && Number.isFinite(stats.height) && stats.height > 0);
  return validHp && validAc && validHeight;
}

export function readCombatStats(
  storage: StorageLike,
  scope: CombatStatsScope
): CombatStats | null {
  const raw = storage.getItem(getCombatStatsStorageKey(scope));
  if (raw === null) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    return isCombatStats(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCombatStats(
  storage: StorageLike,
  scope: CombatStatsScope,
  stats: CombatStats
): void {
  if (!isCombatStats(stats)) {
    throw new TypeError("Invalid Combat Stats: HP, AC, and height values must be valid finite numbers");
  }
  storage.setItem(getCombatStatsStorageKey(scope), JSON.stringify(stats));
}

export function deleteCombatStats(storage: StorageLike, scope: CombatStatsScope): void {
  storage.removeItem(getCombatStatsStorageKey(scope));
}

/** Returns only a bounded percentage suitable for player-facing HP-bar rendering. */
export function getPlayerHpBarPercent(stats: CombatStats | null): number | null {
  if (!stats || !stats.hp || !isHPData(stats.hp)) return null;
  return Math.max(0, Math.min(100, (stats.hp.current / stats.hp.maximum) * 100));
}

/** Returns only valid AC values for the current room and scene. */
export function getPlayerAcMap(
  storage: StorageLike,
  scope: Omit<CombatStatsScope, "tokenId">
): Record<string, number> {
  const prefix = getCombatStatsStoragePrefix(scope);
  const result: Record<string, number> = {};
  const browserStorage = storage as StorageLike & {
    length?: number;
    key?: (index: number) => string | null;
  };
  if (typeof browserStorage.length !== "number" || typeof browserStorage.key !== "function") return result;

  for (let index = 0; index < browserStorage.length; index++) {
    const key = browserStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const tokenId = decodeURIComponent(key.slice(prefix.length));
    const stats = readCombatStats(storage, { ...scope, tokenId });
    if (stats?.ac !== null && stats?.ac !== undefined && Number.isFinite(stats.ac) && stats.ac >= 0) {
      result[tokenId] = stats.ac;
    }
  }
  return result;
}

/** Browser storage is intentionally accessed lazily so importing this module is safe in tests. */
export function getBrowserLocalStorage(): StorageLike {
  if (typeof window === "undefined" || !window.localStorage) {
    throw new Error("Browser local storage is unavailable in this extension context");
  }
  return window.localStorage;
}

/** Returns current/max/temporary HP for identical GM/player Token rendering. */
export function getPlayerHpMap(
  storage: StorageLike,
  scope: Omit<CombatStatsScope, "tokenId">
): Record<string, { current: number; maximum: number; temporary: number }> {
  const prefix = getCombatStatsStoragePrefix(scope);
  const result: Record<string, { current: number; maximum: number; temporary: number }> = {};
  const browserStorage = storage as StorageLike & { length?: number; key?: (index: number) => string | null };
  if (typeof browserStorage.length !== "number" || typeof browserStorage.key !== "function") return result;
  for (let index = 0; index < browserStorage.length; index++) {
    const key = browserStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const tokenId = decodeURIComponent(key.slice(prefix.length));
    const stats = readCombatStats(storage, { ...scope, tokenId });
    if (stats?.hp) result[tokenId] = {
      current: stats.hp.current,
      maximum: stats.hp.maximum,
      temporary: stats.hp.temporary
    };
  }
  return result;
}
