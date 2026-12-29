import OBR, { buildShape, buildText } from "@owlbear-rodeo/sdk";
import type { Image, Item, Shape, Text } from "@owlbear-rodeo/sdk";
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

function getTokenBaseSize(token: Item, bounds?: Awaited<ReturnType<typeof OBR.scene.items.getItemBounds>>) {
  const image = token as Partial<Image>;
  const dpi = image.grid?.dpi;
  if (
    typeof dpi === "number" && dpi > 0 &&
    typeof image.image?.width === "number" && image.image.width > 0 &&
    typeof image.image?.height === "number" && image.image.height > 0
  ) {
    return { width: image.image.width / dpi, height: image.image.height / dpi };
  }

  if (!bounds) return null;
  return {
    width: bounds.width / Math.max(Math.abs(token.scale.x), 0.0001),
    height: bounds.height / Math.max(Math.abs(token.scale.y), 0.0001)
  };
}

function toWorldPosition(token: Item, localX: number, localY: number) {
  const radians = token.rotation * Math.PI / 180;
  const scaledX = localX * token.scale.x;
  const scaledY = localY * token.scale.y;
  return {
    x: token.position.x + scaledX * Math.cos(radians) - scaledY * Math.sin(radians),
    y: token.position.y + scaledX * Math.sin(radians) + scaledY * Math.cos(radians)
  };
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

function makeText(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  fontSize: number,
  value: string,
  zOffset: number
): Text {
  return buildText()
    .id(id)
    .name("Combat Stat Value")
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
    .fontSize(Math.max(1, fontSize))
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
    return oldText.text.plainText !== nextText.text.plainText ||
      oldText.text.width !== nextText.text.width ||
      oldText.text.height !== nextText.text.height ||
      JSON.stringify(oldText.text.style) !== JSON.stringify(nextText.text.style);
  }

  return true;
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
    const baseSize = getTokenBaseSize(token, bounds);
    if (!baseSize) continue;
    const tokenWidth = baseSize.width;
    const tokenHeight = baseSize.height;
    const minDimension = Math.min(tokenWidth, tokenHeight);
    if (tokenWidth <= 0 || tokenHeight <= 0 || minDimension <= 0) continue;

    const hpPercent = validPercentages.get(tokenId);
    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;
    const hasHp = role === "GM" ? !!exactStats?.hp : hpPercent !== undefined;
    const hasAc = role === "GM" && exactStats?.ac !== null && exactStats?.ac !== undefined;
    const hasTemp = role === "GM" && !!exactStats?.hp && exactStats.hp.temporary > 0;

    // Dimensions are in the token's unscaled local space. Attachments inherit token scale and rotation.
    const barWidth = tokenWidth * 0.78;
    const barHeight = tokenHeight * 0.075;
    const barBottomInset = tokenHeight * 0.035;
    const barY = tokenHeight / 2 - barBottomInset - barHeight / 2;
    const badgeSize = minDimension * 0.2;
    const badgeGap = minDimension * 0.035;
    const rightInset = tokenWidth * 0.045;

    if (hasHp) {
      const trackId = displayId(tokenId, "hp-track");
      const trackPosition = toWorldPosition(token, 0, barY);
      schedule(makeShape(
        trackId, token, trackPosition.x, trackPosition.y,
        barWidth, barHeight, COLORS.hpDark, OPACITY.hpTrack, 18
      ));

      const percent = hpPercent ?? 0;
      const fillWidth = barWidth * percent / 100;
      const fillId = displayId(tokenId, "hp-fill");
      if (fillWidth > 0.001) {
        const fillPosition = toWorldPosition(token, -barWidth / 2 + fillWidth / 2, barY);
        schedule(makeShape(
          fillId, token, fillPosition.x, fillPosition.y,
          fillWidth, barHeight, COLORS.hp, OPACITY.hpFill, 19
        ));
      }

      // Exact HP is GM-only; player clients only receive the percentage used by the fill.
      if (role === "GM" && exactStats?.hp) {
        const textId = displayId(tokenId, "hp-value");
        schedule(makeText(
          textId, token, trackPosition.x, trackPosition.y,
          barWidth, barHeight, barHeight * 0.72,
          `${exactStats.hp.current} / ${exactStats.hp.maximum}`, 22
        ));
      }
    }

    const indicators: Array<{ key: "ac" | "temp"; color: string; value: string }> = [];
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac, value: String(exactStats?.ac ?? "") });
    if (hasTemp) indicators.push({ key: "temp", color: COLORS.temp, value: String(exactStats?.hp?.temporary ?? "") });

    if (indicators.length) {
      const groupWidth = indicators.length * badgeSize + (indicators.length - 1) * badgeGap;
      const firstCenterX = tokenWidth / 2 - rightInset - groupWidth + badgeSize / 2;
      const badgeY = hasHp
        ? barY - barHeight / 2 - minDimension * 0.035 - badgeSize / 2
        : tokenHeight / 2 - minDimension * 0.045 - badgeSize / 2;

      indicators.forEach((indicator, index) => {
        const localX = firstCenterX + index * (badgeSize + badgeGap);
        const position = toWorldPosition(token, localX, badgeY);
        const circleId = displayId(tokenId, indicator.key);
        const textId = displayId(tokenId, `${indicator.key}-value`);
        schedule(makeShape(
          circleId, token, position.x, position.y,
          badgeSize, badgeSize, indicator.color, OPACITY.indicator,
          23, "CIRCLE"
        ));
        schedule(makeText(
          textId, token, position.x, position.y,
          badgeSize, badgeSize, badgeSize * 0.48,
          indicator.value, 24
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
