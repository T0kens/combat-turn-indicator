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

function baseLabel(id: string, token: Item, x: number, y: number, zOffset = 20) {
  return buildLabel()
    .id(id)
    .position({ x, y })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    // Keep screen-space Labels upright; their dimensions do not inherit token scale.
    .disableAttachmentBehavior(["ROTATION"])
    .zIndex(token.zIndex + zOffset);
}

function makeCircle(id: string, token: Item, x: number, y: number, size: number, color: string, value: string): [Shape, Text] {
  const attachment = ["ROTATION", "SCALE"] as const;
  const background = buildShape()
    .id(`${id}-bg`)
    .name("Combat Stat Indicator Background")
    .shapeType("CIRCLE")
    .width(size)
    .height(size)
    .fillColor(color)
    .fillOpacity(OPACITY.indicator)
    .strokeColor(color)
    .strokeOpacity(0)
    .strokeWidth(0)
    .position({ x, y })
    .attachedTo(token.id)
    .disableAttachmentBehavior([...attachment])
    .disableHit(true)
    .disableAutoZIndex(true)
    .locked(true)
    .visible(true)
    .layer("ATTACHMENT")
    .zIndex(token.zIndex + 21)
    .build();
  const text = buildText()
    .id(`${id}-value`)
    .name("Combat Stat Indicator Value")
    .plainText(value)
    .width(size)
    .height(size)
    .padding(0)
    .fontFamily("Roboto")
    .fontSize(Math.max(1, size * 0.48))
    .fontWeight(850)
    .textAlign("CENTER")
    .textAlignVertical("MIDDLE")
    .lineHeight(1)
    .fillColor(COLORS.text)
    .fillOpacity(1)
    .position({ x, y })
    .attachedTo(token.id)
    .disableAttachmentBehavior([...attachment])
    .disableHit(true)
    .disableAutoZIndex(true)
    .locked(true)
    .visible(true)
    .layer("ATTACHMENT")
    .zIndex(token.zIndex + 22)
    .build();
  return [background, text];
}

function makeBar(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  opacity: number,
  zOffset = 18
): Label {
  return baseLabel(id, token, x, y, zOffset)
    .name("Combat HP Bar")
    .plainText(" ")
    .width(Math.max(1, width))
    .height(height)
    .padding(0)
    .fontSize(1)
    .fillColor(color)
    .fillOpacity(1)
    .backgroundColor(color)
    .backgroundOpacity(opacity)
    .cornerRadius(999)
    .build();
}

function makeHpText(id: string, token: Item, x: number, y: number, width: number, height: number, text: string): Label {
  return baseLabel(id, token, x, y, 22)
    .name("Combat HP Value")
    .plainText(text)
    .width(Math.max(1, width))
    .height(height)
    .padding(0)
    .fontFamily("Roboto")
    .fontSize(Math.max(7, Math.min(10, width * 0.075)))
    .fontWeight(850)
    .textAlign("CENTER")
    .textAlignVertical("MIDDLE")
    .fillColor(COLORS.text)
    .fillOpacity(1)
    .backgroundColor("#000000")
    .backgroundOpacity(0)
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

function needsUpdate(old: Label, next: Label): boolean {
  return old.zIndex !== next.zIndex
    || old.text.plainText !== next.text.plainText
    || Math.abs(old.position.x - next.position.x) > 0.5
    || Math.abs(old.position.y - next.position.y) > 0.5
    || old.text.width !== next.text.width
    || old.text.height !== next.text.height
    || old.text.style.fontFamily !== next.text.style.fontFamily
    || old.text.style.fontSize !== next.text.style.fontSize
    || old.text.style.fillColor !== next.text.style.fillColor
    || old.text.style.fillOpacity !== next.text.style.fillOpacity
    || old.text.style.fontWeight !== next.text.style.fontWeight
    || old.text.style.textAlign !== next.text.style.textAlign
    || old.text.style.textAlignVertical !== next.text.style.textAlignVertical
    || old.text.style.strokeColor !== next.text.style.strokeColor
    || old.text.style.strokeOpacity !== next.text.style.strokeOpacity
    || old.text.style.strokeWidth !== next.text.style.strokeWidth
    || old.text.style.lineHeight !== next.text.style.lineHeight
    || old.text.style.padding !== next.text.style.padding
    || old.style.backgroundColor !== next.style.backgroundColor
    || old.style.backgroundOpacity !== next.style.backgroundOpacity
    || old.style.cornerRadius !== next.style.cornerRadius
    || old.style.maxViewScale !== next.style.maxViewScale
    || old.style.minViewScale !== next.style.minViewScale;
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
    .filter(item => item.id.startsWith(PREFIX) || LEGACY_PREFIXES.some(prefix => item.id.startsWith(prefix)))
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

  const schedule = (next: Label) => {
    const oldItem = existing.get(next.id);
    if (!oldItem) {
      additions.push(next);
    } else if (oldItem.type === "LABEL") {
      const old = oldItem as Label;
      if (needsUpdate(old, next)) updates.push({ old, next });
    } else {
      void OBR.scene.local.deleteItems([next.id]);
      additions.push(next);
    }
  };

  const scheduleWorldItem = (next: Shape | Text) => {
    const old = existing.get(next.id);
    if (!old) {
      additions.push(next);
      return;
    }
    if (old.type !== next.type) {
      void OBR.scene.local.deleteItems([next.id]);
      additions.push(next);
      return;
    }
    const changed = old.zIndex !== next.zIndex
      || Math.abs(old.position.x - next.position.x) > 0.001
      || Math.abs(old.position.y - next.position.y) > 0.001
      || old.attachedTo !== next.attachedTo
      || JSON.stringify(old.disableAttachmentBehavior) !== JSON.stringify(next.disableAttachmentBehavior)
      || (old.type === "SHAPE" && next.type === "SHAPE" && (
        (old as Shape).width !== next.width || (old as Shape).height !== next.height || (old as Shape).shapeType !== next.shapeType
        || JSON.stringify((old as Shape).style) !== JSON.stringify(next.style)
      ))
      || (old.type === "TEXT" && next.type === "TEXT" && JSON.stringify((old as Text).text) !== JSON.stringify(next.text));
    if (changed) updates.push({ old, next });
  };

  for (const tokenId of tokenIds) {
    const token = tokenById.get(tokenId);
    if (!token || token.layer === "ATTACHMENT") continue;

    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    // Label width/height are screen-space pixels; bounds and positions are world units.
    // Convert token bounds to pixels for fitting, then convert pixel offsets back to world units.
    const tokenScreenWidth = bounds.width * scale;
    const tokenScreenHeight = bounds.height * scale;
    const hpPercent = validPercentages.get(tokenId);
    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;
    const hasHp = role === "GM" ? !!exactStats?.hp : hpPercent !== undefined;
    const hasAc = role === "GM" && exactStats?.ac !== null && exactStats?.ac !== undefined;
    const hasTemp = role === "GM" && !!exactStats?.hp && exactStats.hp.temporary > 0;

    // HP stays inside the lower edge of the token, with its value centered independently of the fill.
    let barWidth = 0;
    let barHeight = 0;
    let barY = 0;
    if (hasHp && hpPercent !== undefined || (role === "GM" && exactStats?.hp)) {
      barWidth = Math.max(1, Math.min(tokenScreenWidth * 0.78, 120));
      barHeight = Math.max(6, Math.min(12, tokenScreenHeight * 0.12));
      const bottomInset = Math.max(2, tokenScreenHeight * 0.035);
      barY = bounds.max.y - (bottomInset + barHeight / 2) / scale;

      const trackId = displayId(tokenId, "hp-track");
      wanted.add(trackId);
      schedule(makeBar(trackId, token, bounds.center.x, barY, barWidth, barHeight, COLORS.hpDark, OPACITY.hpTrack, 18));

      const percent = hpPercent ?? 0;
      const fillWidth = barWidth * percent / 100;
      const fillId = displayId(tokenId, "hp-fill");
      if (fillWidth > 0.5) {
        wanted.add(fillId);
        const fill = makeBar(
          fillId, token,
          bounds.center.x + (-barWidth / 2 + fillWidth / 2) / scale,
          barY, fillWidth, barHeight, COLORS.hp, OPACITY.hpFill, 19
        );
        schedule(fill);
      }

      // Exact HP values remain GM-only. Player clients receive only the shared percentage.
      if (role === "GM" && exactStats?.hp) {
        const textId = displayId(tokenId, "hp-value");
        wanted.add(textId);
        schedule(makeHpText(
          textId, token, bounds.center.x, barY, barWidth, barHeight,
          `${exactStats.hp.current} / ${exactStats.hp.maximum}`,
        ));
      }
    }

    // AC and THP are native world-space shape/text items, not screen-space Labels.
    // Their dimensions are calculated from token bounds in world units; viewport zoom is never used.
    const indicators: Array<{ key: string; color: string }> = [];
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac });
    if (hasTemp) indicators.push({ key: "temp", color: COLORS.temp });

    if (indicators.length) {
      const size = Math.max(1, Math.min(bounds.width, bounds.height) * 0.29);
      const gap = size * 0.16;
      const rightInset = bounds.width * 0.04;
      const groupWidth = indicators.length * size + (indicators.length - 1) * gap;
      const firstCenterX = bounds.max.x - rightInset - groupWidth + size / 2;
      const circleGapAboveBar = size * 0.14;
      const circleY = hasHp
        ? barY - (barHeight / (2 * scale) + circleGapAboveBar + size / 2)
        : bounds.max.y - (bounds.height * 0.04 + size / 2);

      indicators.forEach((indicator, index) => {
        const id = displayId(tokenId, indicator.key);
        const value = indicator.key === "ac"
          ? String(exactStats?.ac ?? "")
          : String(exactStats?.hp?.temporary ?? "");
        const [background, text] = makeCircle(
          id, token,
          firstCenterX + index * (size + gap),
          circleY,
          size,
          indicator.color,
          value
        );
        wanted.add(background.id);
        wanted.add(text.id);
        scheduleWorldItem(background);
        scheduleWorldItem(text);
      });
    }
  }

  for (const [id] of existing) {
    if (!wanted.has(id)) await OBR.scene.local.deleteItems([id]);
  }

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
    console.warn("Could not synchronize combat stat bubbles", error);
  });
  return queue;
}

let lastViewportScale: number | null = null;
let viewportScaleTimer: ReturnType<typeof setInterval> | undefined;

/** Refit screen-space labels only when zoom changes enough to affect token-bound fitting. */
export function startCombatStatViewportSync(): void {
  if (viewportScaleTimer) return;
  void OBR.viewport.getScale().then(scale => { lastViewportScale = scale; });
  viewportScaleTimer = setInterval(() => {
    void OBR.viewport.getScale().then(scale => {
      if (lastViewportScale === null || Math.abs(scale - lastViewportScale) > 0.001) {
        lastViewportScale = scale;
        void syncPlayerHpBars();
      }
    }).catch(error => console.warn("Could not check viewport scale", error));
  }, 300);
}
