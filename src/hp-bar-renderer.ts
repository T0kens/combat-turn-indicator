import OBR, { buildLabel, buildShape, buildText } from "@owlbear-rodeo/sdk";
import type { Item, Label, Shape, Text } from "@owlbear-rodeo/sdk";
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
  ac: "#318bd4",
  text: "#ffffff"
};
const OPACITY = {
  indicator: 0.52,
  hpTrack: 0.38,
  hpFill: 0.68
};

function displayId(tokenId: string, key: string) {
  return `${PREFIX}${key}-${tokenId}`;
}

function makeShape(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  opacity: number,
  zOffset: number,
  shapeType: "RECTANGLE" | "CIRCLE" = "RECTANGLE"
): Shape {
  return buildShape()
    .id(id)
    .name("Combat Stat Shape")
    .position({ x, y })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + zOffset)
    .width(Math.max(0.001, width))
    .height(Math.max(0.001, height))
    .shapeType(shapeType)
    .fillColor(color)
    .fillOpacity(opacity)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();
}

function makeHpValueText(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  value: string,
  zOffset: number
): Text {
  // HP value uses world-space Text, matching the tested token-attached prototype.
  return buildText()
    .id(id)
    .name("Combat HP Value")
    .position({ x, y })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + zOffset)
    .plainText(value)
    .width(Math.max(0.001, width))
    .height(Math.max(0.001, height))
    .padding(0)
    .fontFamily("Roboto")
    .fontSize(Math.max(0.001, height * 0.48))
    .fontWeight(850)
    .textAlign("CENTER")
    .textAlignVertical("MIDDLE")
    .lineHeight(1)
    .fillColor(COLORS.text)
    .fillOpacity(1)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();
}

function makeText(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  fontSize: number,
  value: string,
  zOffset: number,
  viewportScale: number
): Label {
  // Labels use screen-pixel dimensions. This keeps text readable while the token
  // and its world-space shapes scale, and prevents attachment scaling from clipping glyphs.
  const screenWidth = Math.max(1, width * viewportScale);
  const screenHeight = Math.max(1, height * viewportScale);
  const screenFontSize = Math.max(1, fontSize * viewportScale);
  return buildLabel()
    .id(id)
    .name("Combat Stat Value")
    .position({ x, y })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .disableAttachmentBehavior(["ROTATION"])
    .zIndex(token.zIndex + zOffset)
    .plainText(value)
    .width(screenWidth)
    .height(screenHeight)
    .padding(0)
    .fontFamily("Roboto")
    // Keep font size proportional to its world-space text box, as in the tested prototype.
    .fontSize(screenFontSize)
    .fontWeight(850)
    .textAlign("CENTER")
    .textAlignVertical("MIDDLE")
    .lineHeight(1)
    .fillColor(COLORS.text)
    .fillOpacity(1)
    .strokeOpacity(0)
    .strokeWidth(0)
    .backgroundColor("#000000")
    .backgroundOpacity(0)
    .cornerRadius(999)
    .build();
}

async function removeAllOwnedDisplays(): Promise<void> {
  const local = await OBR.scene.local.getItems();
  const owned = local.filter(item =>
    item.id.startsWith(PREFIX) ||
    item.id.startsWith("combat-turn-indicator-worldspace-prototype-") ||
    LEGACY_PREFIXES.some(prefix => item.id.startsWith(prefix))
  );
  if (owned.length) await OBR.scene.local.deleteItems(owned.map(item => item.id));
}

function needsUpdate(oldItem: Item, nextItem: Item): boolean {
  if (oldItem.type !== nextItem.type) return true;
  if (
    oldItem.zIndex !== nextItem.zIndex ||
    oldItem.position.x !== nextItem.position.x ||
    oldItem.position.y !== nextItem.position.y ||
    oldItem.attachedTo !== nextItem.attachedTo ||
    oldItem.layer !== nextItem.layer ||
    JSON.stringify(oldItem.disableAttachmentBehavior ?? []) !== JSON.stringify(nextItem.disableAttachmentBehavior ?? [])
  ) return true;

  if (oldItem.type === "SHAPE" && nextItem.type === "SHAPE") {
    const oldShape = oldItem as Shape;
    const nextShape = nextItem as Shape;
    return oldShape.width !== nextShape.width ||
      oldShape.height !== nextShape.height ||
      oldShape.shapeType !== nextShape.shapeType ||
      JSON.stringify(oldShape.style) !== JSON.stringify(nextShape.style);
  }

  if (oldItem.type === "TEXT" && nextItem.type === "TEXT") {
    const oldText = oldItem as Text;
    const nextText = nextItem as Text;
    return JSON.stringify(oldText.text) !== JSON.stringify(nextText.text);
  }

  if (oldItem.type === "LABEL" && nextItem.type === "LABEL") {
    const oldLabel = oldItem as Label;
    const nextLabel = nextItem as Label;
    return JSON.stringify(oldLabel.text) !== JSON.stringify(nextLabel.text) ||
      JSON.stringify(oldLabel.style) !== JSON.stringify(nextLabel.style);
  }

  return true;
}

async function renderHpBars(): Promise<void> {
  const [metadata, role, viewportScale] = await Promise.all([OBR.scene.getMetadata(), OBR.player.getRole(), OBR.viewport.getScale()]);
  const scale = Math.max(viewportScale, 0.01);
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
    .filter(item =>
      item.id.startsWith(PREFIX) ||
      item.id.startsWith("combat-turn-indicator-worldspace-prototype-") ||
      LEGACY_PREFIXES.some(prefix => item.id.startsWith(prefix))
    )
    .map(item => [item.id, item]));

  if (!tokenIds.length) {
    if (existing.size) await OBR.scene.local.deleteItems([...existing.keys()]);
    return;
  }

  const tokens = await OBR.scene.items.getItems(tokenIds);
  const tokenById = new Map(tokens.map(token => [token.id, token]));
  const wanted = new Set<string>();
  const additions: Item[] = [];
  const updates: Array<{ old: Item; next: Item }> = [];
  const replacements = new Set<string>();

  const schedule = (next: Item) => {
    wanted.add(next.id);
    const oldItem = existing.get(next.id);
    if (!oldItem) {
      additions.push(next);
    } else if (oldItem.type !== next.type) {
      replacements.add(next.id);
      additions.push(next);
    } else if (needsUpdate(oldItem, next)) {
      updates.push({ old: oldItem, next });
    }
  };

  for (const tokenId of tokenIds) {
    const token = tokenById.get(tokenId);
    if (!token || token.layer === "ATTACHMENT") continue;

    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    // Use the exact world-bounds geometry from the tested Token-Scaled Stats prototype.
    // Attached shapes/text inherit token transforms, so do not apply a second scale/rotation here.
    const tokenWidth = bounds.width;
    const tokenHeight = bounds.height;
    const minDimension = Math.min(tokenWidth, tokenHeight);
    if (tokenWidth <= 0 || tokenHeight <= 0 || minDimension <= 0) continue;

    const hpPercent = validPercentages.get(tokenId);
    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;
    const hasHp = role === "GM" ? !!exactStats?.hp : hpPercent !== undefined;
    const hasAc = role === "GM" && exactStats?.ac !== null && exactStats?.ac !== undefined;
    const hasTemp = role === "GM" && !!exactStats?.hp && exactStats.hp.temporary > 0;

    // Use the AC badge diameter as the single size unit for the HP display.
    // AC itself is intentionally unchanged: its diameter remains minDimension * 0.2.
    const badgeSize = minDimension * 0.2;
    const barWidth = badgeSize * 3.9;
    const barHeight = badgeSize * 0.375;
    const barBottomInset = badgeSize * 0.175;
    const tokenCenter = bounds.center;
    const barY = bounds.max.y - barBottomInset - barHeight / 2;
    const badgeGap = badgeSize * 0.175;
    const rightInset = tokenWidth * 0.045;

    if (hasHp) {
      const trackId = displayId(tokenId, "hp-track");
      const trackPosition = { x: tokenCenter.x, y: barY };
      schedule(makeShape(
        trackId, token, trackPosition.x, trackPosition.y,
        barWidth, barHeight, COLORS.hpDark, OPACITY.hpTrack, 30
      ));

      const percent = hpPercent ?? 0;
      const fillWidth = barWidth * percent / 100;
      const fillId = displayId(tokenId, "hp-fill");
      if (fillWidth > 0.001) {
        const fillPosition = {
          x: tokenCenter.x - barWidth / 2 + fillWidth / 2,
          y: barY
        };
        schedule(makeShape(
          fillId, token, fillPosition.x, fillPosition.y,
          fillWidth, barHeight, COLORS.hp, OPACITY.hpFill, 31
        ));
      }

      // Exact HP is GM-only; player clients only receive the percentage used by the fill.
      if (role === "GM" && exactStats?.hp) {
        const textId = displayId(tokenId, "hp-value");
        schedule(makeHpValueText(
          textId, token, trackPosition.x, trackPosition.y,
          barWidth, barHeight,
          `${exactStats.hp.current} / ${exactStats.hp.maximum}`, 33
        ));
      }
    }

    const indicators: Array<{ key: "ac" | "temp"; color: string; value: string }> = [];
    // Build from left to right: THP first, AC last (rightmost).
    if (hasTemp) indicators.push({ key: "temp", color: COLORS.temp, value: String(exactStats?.hp?.temporary ?? "") });
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac, value: String(exactStats?.ac ?? "") });

    if (indicators.length) {
      const groupWidth = indicators.length * badgeSize + (indicators.length - 1) * badgeGap;
      const firstCenterX = tokenCenter.x + tokenWidth / 2 - rightInset - groupWidth + badgeSize / 2;
      const badgeY = hasHp
        ? barY - barHeight / 2 - badgeSize / 2
        : tokenCenter.y + tokenHeight / 2 - minDimension * 0.045 - badgeSize / 2;

      indicators.forEach((indicator, index) => {
        const centerX = firstCenterX + index * (badgeSize + badgeGap);
        const position = { x: centerX, y: badgeY };
        const circleId = displayId(tokenId, indicator.key);
        const textId = displayId(tokenId, `${indicator.key}-value`);
        schedule(makeShape(
          circleId, token, position.x, position.y,
          badgeSize, badgeSize, indicator.color, OPACITY.indicator,
          32, "CIRCLE"
        ));
        schedule(makeText(
          textId, token, position.x, position.y,
          badgeSize, badgeSize, badgeSize * 0.48,
          indicator.value, 33, scale
        ));
      });
    }
  }

  const removals = [...existing.keys()].filter(id => !wanted.has(id) || replacements.has(id));
  if (removals.length) await OBR.scene.local.deleteItems(removals);

  for (const { old, next } of updates) {
    await OBR.scene.local.updateItems([old], drafts => {
      Object.assign(drafts[0] as unknown as Item, next);
    });
  }
  if (additions.length) await OBR.scene.local.addItems(additions);
}

let queue: Promise<void> = Promise.resolve();
export function syncPlayerHpBars(): Promise<void> {
  queue = queue.catch(() => undefined).then(renderHpBars).catch(error => {
    console.warn("Could not synchronize combat stat displays", error);
  });
  return queue;
}
