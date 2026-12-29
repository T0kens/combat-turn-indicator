import OBR, { buildLabel } from "@owlbear-rodeo/sdk";
import type { Item, Label } from "@owlbear-rodeo/sdk";
import {
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  COMBAT_SCENE_ID_KEY
} from "./constants";
import { buildPlayerHpBarMap, buildGmCombatStatsMap } from "./combat-runtime";
import { getBrowserLocalStorage, type CombatStats } from "./combat-stats";

const PREFIX = "combat-turn-indicator-stat-bubble-";
const LEGACY_PREFIXES = ["combat-turn-indicator-hp-bar-", "combat-turn-indicator-gm-stats-"];
const COLORS = {
  hp: "#d94b4b",
  hpDark: "#762d36",
  temp: "#259b68",
  tempDark: "#14583f",
  ac: "#318bd4",
  acDark: "#1c4d79",
  text: "#ffffff"
};

function bubbleId(tokenId: string, key: string) {
  return `${PREFIX}${key}-${tokenId}`;
}

function makePill(
  id: string,
  token: Item,
  x: number,
  y: number,
  text: string,
  width: number,
  height: number,
  color: string,
  fontSize = 11
): Label {
  return buildLabel()
    .id(id)
    .name("Combat Stat Bubble")
    .plainText(text)
    .position({ x, y })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .disableAttachmentBehavior(["ROTATION", "SCALE"])
    .zIndex(token.zIndex + 20)
    .width(width)
    .height(height)
    .padding(3)
    .fontFamily("Inter")
    .fontSize(fontSize)
    .fontWeight(850)
    .fillColor(COLORS.text)
    .fillOpacity(1)
    .backgroundColor(color)
    .backgroundOpacity(1)
    .cornerRadius(999)
    .build();
}

function makeBar(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  color: string
): Label {
  return buildLabel()
    .id(id)
    .name("Combat HP Bar")
    .plainText(" ")
    .position({ x, y })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .disableAttachmentBehavior(["ROTATION", "SCALE"])
    .zIndex(token.zIndex + 18)
    .width(Math.max(1, width))
    .height(7)
    .padding(0)
    .fontSize(1)
    .fillColor(color)
    .fillOpacity(1)
    .backgroundColor(color)
    .backgroundOpacity(1)
    .cornerRadius(999)
    .build();
}

async function removeAllOwnedDisplays(): Promise<void> {
  const local = await OBR.scene.local.getItems();
  const owned = local.filter(item =>
    item.id.startsWith(PREFIX) || LEGACY_PREFIXES.some(prefix => item.id.startsWith(prefix))
  );
  if (owned.length) await OBR.scene.local.deleteItems(owned.map(item => item.id));
}

function itemWidth(text: string): number {
  return Math.max(38, Math.ceil(text.length * 7 + 18));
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
    .filter(item => item.id.startsWith(PREFIX) || LEGACY_PREFIXES.some(prefix => item.id.startsWith(prefix)))
    .map(item => [item.id, item]));

  if (!tokenIds.length) {
    if (existing.size) await OBR.scene.local.deleteItems([...existing.keys()]);
    return;
  }

  const tokens = await OBR.scene.items.getItems(tokenIds);
  const tokenById = new Map(tokens.map(token => [token.id, token]));
  const wanted = new Set<string>();
  const additions: Label[] = [];
  const updates: Array<{ old: Label; next: Label }> = [];

  for (const tokenId of tokenIds) {
    const token = tokenById.get(tokenId);
    if (!token || token.layer === "ATTACHMENT") continue;

    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    const centerX = bounds.center.x;
    const hpPercent = validPercentages.get(tokenId);
    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;

    const pills: Array<{ key: string; text: string; color: string }> = [];
    if (role === "GM" && exactStats?.hp) {
      pills.push({
        key: "hp",
        text: `HP ${exactStats.hp.current}/${exactStats.hp.maximum}`,
        color: COLORS.hp
      });
    }
    if (role === "GM" && exactStats?.hp && exactStats.hp.temporary > 0) {
      pills.push({
        key: "temp",
        text: `THP ${exactStats.hp.temporary}`,
        color: COLORS.temp
      });
    }
    if (role === "GM" && exactStats && exactStats.ac !== null) {
      pills.push({
        key: "ac",
        text: `AC ${exactStats.ac}`,
        color: COLORS.ac
      });
    }

    if (pills.length) {
      const gap = 4;
      const widths = pills.map(pill => itemWidth(pill.text));
      const totalWidth = widths.reduce((sum, width) => sum + width, 0) + gap * (pills.length - 1);
      let cursor = centerX - totalWidth / 2;
      const y = bounds.min.y - 13;
      for (let index = 0; index < pills.length; index++) {
        const pill = pills[index];
        const width = widths[index];
        const id = bubbleId(tokenId, pill.key);
        wanted.add(id);
        const next = makePill(id, token, cursor + width / 2, y, pill.text, width, 22, pill.color);
        const oldItem = existing.get(id);
        if (!oldItem) additions.push(next);
        else if (oldItem.type === "LABEL") {
          const old = oldItem as Label;
          if (
            old.text.plainText !== next.text.plainText ||
            Math.abs(old.position.x - next.position.x) > 0.5 ||
            Math.abs(old.position.y - next.position.y) > 0.5 ||
            old.text.width !== next.text.width ||
            old.text.height !== next.text.height ||
            old.style.backgroundColor !== next.style.backgroundColor
          ) updates.push({ old, next });
        } else {
          await OBR.scene.local.deleteItems([id]);
          additions.push(next);
        }
        cursor += width + gap;
      }
    }

    if (hpPercent !== undefined) {
      const width = Math.max(8, Math.min(bounds.width * 0.72, 120));
      const centerY = bounds.max.y - Math.max(8, bounds.height * 0.09);
      const backgroundId = bubbleId(tokenId, "hp-track");
      const fillId = bubbleId(tokenId, "hp-fill");
      wanted.add(backgroundId);
      const background = makeBar(backgroundId, token, centerX, centerY, width, COLORS.hpDark);
      const oldBackground = existing.get(backgroundId);
      if (!oldBackground) additions.push(background);
      else if (oldBackground.type === "LABEL") {
        const old = oldBackground as Label;
        if (Math.abs(old.position.x - background.position.x) > 0.5 ||
            Math.abs(old.position.y - background.position.y) > 0.5 ||
            old.text.width !== background.text.width) updates.push({ old, next: background });
      }

      const fillWidth = width * hpPercent / 100;
      if (fillWidth > 0) {
        wanted.add(fillId);
        const fill = makeBar(fillId, token, centerX - width / 2 + fillWidth / 2, centerY, fillWidth, COLORS.hp);
        const oldFill = existing.get(fillId);
        if (!oldFill) additions.push(fill);
        else if (oldFill.type === "LABEL") {
          const old = oldFill as Label;
          if (Math.abs(old.position.x - fill.position.x) > 0.5 ||
              Math.abs(old.position.y - fill.position.y) > 0.5 ||
              old.text.width !== fill.text.width) updates.push({ old, next: fill });
        }
      }
    }
  }

  for (const [id, item] of existing) {
    if (!wanted.has(id)) await OBR.scene.local.deleteItems([id]);
  }

  for (const { old, next } of updates) {
    await OBR.scene.local.updateItems([old], drafts => {
      const draft = drafts[0] as unknown as Label;
      draft.position = next.position;
      draft.zIndex = next.zIndex;
      draft.text = next.text;
      draft.style = next.style;
    });
  }
  if (additions.length) await OBR.scene.local.addItems(additions);
}

let queue: Promise<void> = Promise.resolve();
export function syncPlayerHpBars(): Promise<void> {
  queue = queue.catch(() => undefined).then(renderHpBars).catch(error => {
    console.warn("Could not synchronize combat stat bubbles", error);
  });
  return queue;
}
