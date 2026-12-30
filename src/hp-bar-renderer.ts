import OBR, { buildShape } from "@owlbear-rodeo/sdk";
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
    // Deliberately unattached: geometry and world position are calculated here.
    // POINTER renders above the Token without Owlbear Attachment transforms.
    .layer("POINTER")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + zOffset)
    .width(width)
    .height(height)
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
  // TEXT geometry and font size are calculated manually from Token dimensions.
  // Native Attachment SCALE is disabled below to prevent double scaling.
  // Never multiply dimensions by viewport zoom.
  return {
    id,
    name: "Combat Stat Value",
    type: "TEXT",
    visible: true,
    locked: true,
    createdUserId: OBR.player.id,
    lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id,
    zIndex: token.zIndex + zOffset,
    position: { x, y },
    rotation: 0,
    scale: { x: 1, y: 1 },
    metadata: {},
    layer: "POINTER",
    // Deliberately unattached: geometry and world position are calculated here.
    // This prevents native Attachment position/rotation/scale transforms.
    disableHit: true,
    disableAutoZIndex: true,
    text: {
      plainText: value,
      richText: [{ type: "paragraph", children: [{ text: value }] }],
      type: "PLAIN",
      width,
      height,
      style: {
        fillColor: COLORS.text,
        fillOpacity: 1,
        strokeColor: COLORS.text,
        strokeOpacity: 0,
        strokeWidth: 0,
        textAlign: "CENTER",
        textAlignVertical: "MIDDLE",
        fontFamily: "Roboto",
        fontSize,
        fontWeight: 850,
        lineHeight: 1,
        padding: 0
      }
    }
  };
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
  const sceneDpi = await OBR.scene.grid.getDpi();
  const wanted = new Set<string>();
  const additions: Item[] = [];
  const updates: Array<{ old: Item; next: Item }> = [];
  const replacements = new Set<string>();
  const badgeTextAlignments: Array<{ shapeId: string; textId: string }> = [];
  const hpBarAlignments: Array<{ tokenCenterX: number; trackId: string; fillId?: string; textId?: string }> = [];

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

    // Recover the unrotated image dimensions, as verified by the Stage 4 prototype.
    // getItemBounds() is an axis-aligned box and becomes misleading at rotated angles.
    if (token.type !== "IMAGE") continue;
    const image = token as Image;
    if (
      !Number.isFinite(image.image.width) || image.image.width <= 0 ||
      !Number.isFinite(image.image.height) || image.image.height <= 0 ||
      !Number.isFinite(image.grid.dpi) || image.grid.dpi <= 0 ||
      !Number.isFinite(sceneDpi) || sceneDpi <= 0 ||
      !Number.isFinite(token.scale.x) || !Number.isFinite(token.scale.y)
    ) continue;

    const tokenWidth = image.image.width / image.grid.dpi * sceneDpi * Math.abs(token.scale.x);
    const tokenHeight = image.image.height / image.grid.dpi * sceneDpi * Math.abs(token.scale.y);
    const minDimension = Math.min(tokenWidth, tokenHeight);
    if (!Number.isFinite(tokenWidth) || !Number.isFinite(tokenHeight) ||
        tokenWidth <= 0 || tokenHeight <= 0 || minDimension <= 0) continue;

    // World-space overlay geometry: no Attachment and no Token rotation.
    // Offsets are already scaled by tokenWidth/tokenHeight below, so this
    // function only translates the 0-degree reference offsets by Token position.
    // Use Owlbear's measured Token bounds center as the shared world-space anchor.
    // The AABB dimensions are deliberately NOT used for overlay sizing because
    // they change with rotation; only its center is used here.
    const tokenBounds = await OBR.scene.items.getItemBounds([token.id]);
    const tokenCenter = tokenBounds.center;
    const referenceOffsetToWorld = (offsetX: number, offsetY: number) => ({
      x: tokenCenter.x + offsetX,
      y: tokenCenter.y + offsetY
    });

    const hpPercent = validPercentages.get(tokenId);
    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;
    const hasHp = role === "GM" ? !!exactStats?.hp : hpPercent !== undefined;
    const hasAc = role === "GM" && exactStats?.ac !== null && exactStats?.ac !== undefined;
    const hasTemp = role === "GM" && !!exactStats?.hp && exactStats.hp.temporary > 0;

    // Use one fixed base proportion for the HP track. Its rendered dimensions
    // grow/shrink with the Token dimensions; the track itself stays centered.
    // The badge diameter remains unchanged and still uses the shorter token dimension.
    const HP_BAR_WIDTH_RATIO = 0.78;
    const barWidth = tokenWidth * HP_BAR_WIDTH_RATIO;
    const barHeight = tokenHeight * 0.075;
    const barBottomInset = tokenHeight * 0.035;
    const badgeSize = minDimension * 0.2;
    const barLocalY = tokenHeight / 2 - barBottomInset - barHeight / 2;
    const badgeGap = badgeSize * 0.175;
    const rightInset = tokenWidth * 0.045;

    if (hasHp) {
      const trackId = displayId(tokenId, "hp-track");
      // Center the HP track horizontally on the actual measured Token bounds.
      // Preserve its original vertical offset near the Token's lower edge.
      // Keep all dimensions unchanged.
      const trackPosition = {
        x: tokenCenter.x,
        y: tokenCenter.y + barLocalY
      };
      schedule(makeShape(
        trackId, token, trackPosition.x, trackPosition.y,
        barWidth, barHeight, COLORS.hpDark, OPACITY.hpTrack, 30
      ));

      const percent = hpPercent ?? 0;
      const fillWidth = barWidth * percent / 100;
      const fillId = displayId(tokenId, "hp-fill");
      if (fillWidth > 0.001) {
        // Keep the fill's left edge fixed relative to the centered track.
        // Express its center as a remaining-width offset, without calculating
        // separate left/right edge coordinates.
        const fillPosition = {
          x: trackPosition.x - (barWidth - fillWidth) / 2,
          y: trackPosition.y
        };
        schedule(makeShape(
          fillId, token, fillPosition.x, fillPosition.y,
          fillWidth, barHeight, COLORS.hp, OPACITY.hpFill, 31
        ));
      }

      // Exact HP is GM-only; player clients only receive the percentage used by the fill.
      let hpTextId: string | undefined;
      if (role === "GM" && exactStats?.hp) {
        hpTextId = displayId(tokenId, "hp-value");
        schedule(makeText(
          hpTextId, token, trackPosition.x, trackPosition.y,
          barWidth, barHeight, barHeight * 0.48,
          `${exactStats.hp.current} / ${exactStats.hp.maximum}`, 33
        ));
      }
      hpBarAlignments.push({
        tokenCenterX: tokenCenter.x,
        trackId,
        fillId: fillWidth > 0.001 ? fillId : undefined,
        textId: hpTextId
      });
    }

    const indicators: Array<{ key: "ac" | "temp"; color: string; value: string }> = [];
    // Build from left to right: THP first, AC last (rightmost).
    if (hasTemp) indicators.push({ key: "temp", color: COLORS.temp, value: String(exactStats?.hp?.temporary ?? "") });
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac, value: String(exactStats?.ac ?? "") });

    if (indicators.length) {
      const groupWidth = indicators.length * badgeSize + (indicators.length - 1) * badgeGap;
      const firstCenterX = tokenWidth / 2 - rightInset - groupWidth + badgeSize / 2;
      const badgeLocalY = hasHp
        ? barLocalY - barHeight / 2 - badgeSize / 2
        : tokenHeight / 2 - minDimension * 0.045 - badgeSize / 2;

      indicators.forEach((indicator, index) => {
        const localX = firstCenterX + index * (badgeSize + badgeGap);
        const position = referenceOffsetToWorld(localX, badgeLocalY);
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
          indicator.value, 33
        ));
        // Stage 4 alignment: TEXT position is not necessarily its rendered
        // visual center, so measure it against the corresponding circle later.
        badgeTextAlignments.push({ shapeId: circleId, textId });
      });
    }
  }

  const removals = [...existing.keys()].filter(id => !wanted.has(id) || replacements.has(id));
  if (removals.length) await OBR.scene.local.deleteItems(removals);

  // Apply all overlay geometry changes in one Local Scene update. During Token
  // rotation, THP adds two more moving overlays; updating each item separately
  // can flood the scene update pipeline and make the rotation handle unresponsive.
  if (updates.length) {
    const oldItems = updates.map(({ old }) => old);
    const nextItems = updates.map(({ next }) => next);
    await OBR.scene.local.updateItems(oldItems, drafts => {
      drafts.forEach((draft, index) => {
        Object.assign(draft as unknown as Item, nextItems[index]);
      });
    });
  }
  if (additions.length) await OBR.scene.local.addItems(additions);

  // Align the HP track by its measured visual bounds, not by assuming what
  // Shape.position represents. Correct X only; preserve every item's Y value.
  if (hpBarAlignments.length) {
    const hpIds = hpBarAlignments.flatMap(entry =>
      [entry.trackId, entry.fillId, entry.textId].filter((id): id is string => !!id)
    );
    const hpItems = await OBR.scene.local.getItems(hpIds);
    const hpById = new Map(hpItems.map(item => [item.id, item]));
    const hpCorrections: Array<{ item: Item; x: number }> = [];

    for (const entry of hpBarAlignments) {
      const track = hpById.get(entry.trackId);
      if (!track || track.type !== "SHAPE") continue;
      const trackShape = track as Shape;
      const trackBounds = await OBR.scene.local.getItemBounds([entry.trackId]);
      const trackDeltaX = entry.tokenCenterX - trackBounds.center.x;
      if (Math.abs(trackDeltaX) > 0.0001) {
        hpCorrections.push({ item: track, x: trackDeltaX });
      }

      // Keep the fill's left edge aligned with the track's left edge.
      if (entry.fillId) {
        const fill = hpById.get(entry.fillId);
        if (fill?.type === "SHAPE") {
          const fillBounds = await OBR.scene.local.getItemBounds([entry.fillId]);
          const fillShape = fill as Shape;
          const desiredFillCenterX = entry.tokenCenterX - trackShape.width / 2 + fillShape.width / 2;
          const deltaX = desiredFillCenterX - fillBounds.center.x;
          if (Math.abs(deltaX) > 0.0001) hpCorrections.push({ item: fill, x: deltaX });
        }
      }

      // Keep the GM's HP text centered on the complete track as well.
      if (entry.textId) {
        const hpText = hpById.get(entry.textId);
        if (hpText?.type === "TEXT") {
          const textBounds = await OBR.scene.local.getItemBounds([entry.textId]);
          const deltaX = entry.tokenCenterX - textBounds.center.x;
          if (Math.abs(deltaX) > 0.0001) hpCorrections.push({ item: hpText, x: deltaX });
        }
      }
    }

    if (hpCorrections.length) {
      await OBR.scene.local.updateItems(hpCorrections.map(entry => entry.item), drafts => {
        drafts.forEach((draft, index) => {
          draft.position = { x: draft.position.x + hpCorrections[index].x, y: draft.position.y };
        });
      });
    }
  }

  // Match the proven Stage 4 method: align each THP/AC number by the actual
  // rendered bounds centers of its circle and text, not by their raw positions.
  if (badgeTextAlignments.length) {
    const textIds = badgeTextAlignments.map(pair => pair.textId);
    const textItems = await OBR.scene.local.getItems(textIds);
    const textById = new Map(textItems.filter(item => item.type === "TEXT").map(item => [item.id, item as Text]));
    const corrections: Array<{ item: Text; x: number; y: number }> = [];

    for (const pair of badgeTextAlignments) {
      const textItem = textById.get(pair.textId);
      if (!textItem) continue;
      const [circleBounds, textBounds] = await Promise.all([
        OBR.scene.local.getItemBounds([pair.shapeId]),
        OBR.scene.local.getItemBounds([pair.textId])
      ]);
      const x = circleBounds.center.x - textBounds.center.x;
      const y = circleBounds.center.y - textBounds.center.y;
      if (Number.isFinite(x) && Number.isFinite(y) && (Math.abs(x) > 0.0001 || Math.abs(y) > 0.0001)) {
        corrections.push({ item: textItem, x, y });
      }
    }

    if (corrections.length) {
      await OBR.scene.local.updateItems(corrections.map(entry => entry.item), drafts => {
        drafts.forEach((draft, index) => {
          const correction = corrections[index];
          draft.position = {
            x: draft.position.x + correction.x,
            y: draft.position.y + correction.y
          };
        });
      });
    }
  }
}

// Coalesce bursts of scene changes into a single render using the latest scene state.
// The previous promise chain queued one full render per event, which could build up
// while a Token was being rotated or dragged.
let renderInFlight: Promise<void> | null = null;
let renderRequested = false;

export function syncPlayerHpBars(): Promise<void> {
  renderRequested = true;

  if (!renderInFlight) {
    renderInFlight = (async () => {
      while (renderRequested) {
        renderRequested = false;
        await renderHpBars();
      }
    })()
      .catch(error => {
        console.warn("Could not synchronize combat stat displays", error);
      })
      .finally(() => {
        renderInFlight = null;
        // A request can arrive while the previous render is settling.
        if (renderRequested) void syncPlayerHpBars();
      });
  }

  return renderInFlight;
}
