import type { CombatStats } from "./combat-stats.ts";
import { getPlayerHpBarPercent } from "./combat-stats.ts";

export interface PlayerHpBar {
  tokenId: string;
  percent: number;
}

/** Missing/invalid setting is unknown; player clients must fail closed. */
export function readPlayerHpBarVisibility(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

/** Only derived percentage is allowed across the shared-data boundary. */
export function createPlayerHpBar(
  tokenId: string,
  stats: CombatStats | null,
  showToPlayers: boolean
): PlayerHpBar | null {
  if (!showToPlayers || !tokenId) return null;
  const percent = getPlayerHpBarPercent(stats);
  return percent === null ? null : { tokenId, percent };
}

/** Build the complete player-facing map; OFF always produces an empty map. */
export function createPlayerHpBarMap(
  entries: Array<{ tokenId: string; stats: CombatStats | null }>,
  showToPlayers: boolean
): Record<string, number> {
  if (!showToPlayers) return {};
  const result: Record<string, number> = {};
  for (const entry of entries) {
    const bar = createPlayerHpBar(entry.tokenId, entry.stats, true);
    if (bar) result[bar.tokenId] = bar.percent;
  }
  return result;
}
