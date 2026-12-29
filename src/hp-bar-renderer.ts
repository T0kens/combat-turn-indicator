import OBR from "@owlbear-rodeo/sdk";
import type { Item, Shape, Text } from "@owlbear-rodeo/sdk";
import {
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  COMBAT_SCENE_ID_KEY
} from "./constants";
import { buildPlayerHpBarMap, buildGmCombatStatsMap } from "./combat-runtime";
import { getBrowserLocalStorage, type CombatStats } from "./combat-stats";

const BAR_PREFIX = "combat-turn-indicator-hp-bar-";
const STATS_PREFIX = "combat-turn-indicator-gm-stats-";
const BACKGROUND = "#263442";
const FILL = "#64b98a";

function barId(tokenId: string, part: "background" | "fill") {
  return `${BAR_PREFIX}${part}-${tokenId}`;
}
function statsId(tokenId: string) {
  return `${STATS_PREFIX}${tokenId}`;
}

function makeBarShape(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string
): Shape {
  return {
    id, type: "SHAPE", name: "Combat HP Bar", visible: true, locked: true,
    createdUserId: OBR.player.id, lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id, zIndex: token.zIndex + 5,
    disableAutoZIndex: true, position: { x, y }, rotation: 0, scale: { x: 1, y: 1 },
    metadata: { "com.example.combat-turn-indicator/hp-bar": true },
    layer: "ATTACHMENT", attachedTo: token.id, disableHit: true,
    width, height, shapeType: "RECTANGLE",
    style: {
      fillColor: color, fillOpacity: 1, strokeColor: color,
      strokeOpacity: 0, strokeWidth: 0, strokeDash: []
    }
  };
}

function makeGmStatsText(id: string, token: Item, x: number, y: number, stats: CombatStats): Text {
  const parts: string[] = [];
  if (stats.hp) parts.push(`HP ${stats.hp.current}/${stats.hp.maximum}`);
  if (stats.hp && stats.hp.temporary > 0) parts.push(`THP ${stats.hp.temporary}`);
  if (stats.ac !== null) parts.push(`AC ${stats.ac}`);
  const label = parts.join(" · ");
  const width = Math.max(72, Math.min(260, label.length * 7 + 12));
  return {
    id, type: "TEXT", name: "GM Combat Stats", visible: true, locked: true,
    createdUserId: OBR.player.id, lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id, zIndex: token.zIndex + 6,
    disableAutoZIndex: true, position: { x, y }, rotation: 0, scale: { x: 1, y: 1 },
    metadata: { "com.example.combat-turn-indicator/gm-stats": true },
    layer: "ATTACHMENT", attachedTo: token.id, disableHit: true,
    text: {
      plainText: label,
      richText: [{ text: label }],
      type: "PLAIN",
      width,
      height: 18,
      style: {
        fillColor: "#f1f5f9", fillOpacity: 1,
        strokeColor: "#101923", strokeOpacity: 0.95, strokeWidth: 3,
        textAlign: "CENTER", textAlignVertical: "MIDDLE",
        fontFamily: "Inter", fontSize: 10, fontWeight: 850,
        lineHeight: 1, padding: 0
      }
    }
  };
}

async function removeAllOwnedDisplays(): Promise<void> {
  const local = await OBR.scene.local.getItems();
  const owned = local.filter(item => item.id.startsWith(BAR_PREFIX) || item.id.startsWith(STATS_PREFIX));
  if (owned.length) await OBR.scene.local.deleteItems(owned.map(item => item.id));
}

async function renderHpBars(): Promise<void> {
  const [metadata, role] = await Promise.all([OBR.scene.getMetadata(), OBR.player.getRole()]);
  let percentages: Record<string, unknown> = {};
  let gmStats: Record<string, CombatStats> = {};

  if (role === "GM") {
    const sceneId = metadata[COMBAT_SCENE_ID_KEY];
    if (typeof sceneId === "string" && OBR.room.id) {
      const scope = { roomId: OBR.room.id, sceneId };
      const storage = getBrowserLocalStorage();
      percentages = buildPlayerHpBarMap(storage, scope);
      gmStats = buildGmCombatStatsMap(storage, scope);
    }
  } else {
    if (metadata[PLAYER_HP_BAR_VISIBILITY_KEY] !== true) {
      await removeAllOwnedDisplays();
      return;
    }
    const rawMap = metadata[PLAYER_HP_BAR_DATA_KEY];
    percentages = rawMap && typeof rawMap === "object" ? rawMap as Record<string, unknown> : {};
  }

  const validPercentages = new Map<string, number>(
    Object.entries(percentages).filter((entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0 && entry[1] <= 100
    )
  );
  const tokenIds = [...new Set([...validPercentages.keys(), ...Object.keys(gmStats)])];
  const local = await OBR.scene.local.getItems();
  const existing = new Map(local
    .filter(item => item.id.startsWith(BAR_PREFIX) || item.id.startsWith(STATS_PREFIX))
    .map(item => [item.id, item]));
  if (!tokenIds.length) {
    if (existing.size) await OBR.scene.local.deleteItems([...existing.keys()]);
    return;
  }

  const tokens = await OBR.scene.items.getItems(tokenIds);
  const tokenById = new Map(tokens.map(token => [token.id, token]));
  const wanted = new Set<string>();
  const additions: Item[] = [];
  const updates: Array<{ old: Item; next: Shape | Text }> = [];

  for (const tokenId of tokenIds) {
    const token = tokenById.get(tokenId);
    if (!token || token.layer === "ATTACHMENT") continue;
    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    const centerX = (bounds.min.x + bounds.max.x) / 2;
    const hpPercent = validPercentages.get(tokenId);

    if (hpPercent !== undefined) {
      const width = Math.max(14, Math.min(bounds.width, 120));
      const height = Math.max(4, Math.min(7, bounds.height * 0.055));
      const y = bounds.max.y - height * 1.8;
      const backgroundId = barId(tokenId, "background");
      const fillId = barId(tokenId, "fill");
      wanted.add(backgroundId);
      if (hpPercent > 0) wanted.add(fillId);
      const background = makeBarShape(backgroundId, token, centerX, y, width, height, BACKGROUND);
      const fillWidth = width * hpPercent / 100;
      const fillCenterX = centerX - width / 2 + fillWidth / 2;
      const fill = makeBarShape(fillId, token, fillCenterX, y, Math.max(0.5, fillWidth), height, FILL);
      const nextBars = hpPercent > 0 ? [background, fill] : [background];
      for (const next of nextBars) {
        const old = existing.get(next.id);
        if (!old) additions.push(next);
        else {
          const shape = old as Shape;
          const changed = Math.abs(shape.position.x - next.position.x) > 0.5
            || Math.abs(shape.position.y - next.position.y) > 0.5
            || Math.abs(shape.width - next.width) > 0.5
            || Math.abs(shape.height - next.height) > 0.5
            || shape.style.fillColor !== next.style.fillColor;
          if (changed) updates.push({ old, next });
        }
      }
    }

    const exactStats = gmStats[tokenId];
    if (role === "GM" && exactStats && (exactStats.hp || exactStats.ac !== null)) {
      const id = statsId(tokenId);
      wanted.add(id);
      const next = makeGmStatsText(id, token, centerX, bounds.min.y - 12, exactStats);
      const old = existing.get(id);
      if (!old) additions.push(next);
      else {
        const text = old as Text;
        const changed = text.text?.plainText !== next.text.plainText
          || Math.abs(text.position.x - next.position.x) > 0.5
          || Math.abs(text.position.y - next.position.y) > 0.5
          || text.text?.width !== next.text.width;
        if (changed) updates.push({ old, next });
      }
    }
  }

  for (const id of existing.keys()) {
    if (!wanted.has(id)) await OBR.scene.local.deleteItems([id]);
  }
  for (const { old, next } of updates) {
    await OBR.scene.local.updateItems([old], drafts => {
      const draft = drafts[0] as unknown as Shape | Text;
      draft.position = next.position;
      draft.zIndex = next.zIndex;
      if (next.type === "SHAPE" && draft.type === "SHAPE") {
        draft.width = next.width;
        draft.height = next.height;
        draft.style.fillColor = next.style.fillColor;
      } else if (next.type === "TEXT" && draft.type === "TEXT") {
        draft.text = next.text;
      }
    }, true);
  }
  if (additions.length) await OBR.scene.local.addItems(additions);
}

let queue: Promise<void> = Promise.resolve();
export function syncPlayerHpBars(): Promise<void> {
  queue = queue.catch(() => undefined).then(renderHpBars).catch(error => {
    console.warn("Could not synchronize player HP bars", error);
  });
  return queue;
}
