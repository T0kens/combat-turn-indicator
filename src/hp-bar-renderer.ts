import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";
import type { Image, Item, Label, Shape, Text } from "@owlbear-rodeo/sdk";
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

function makeRoundedBarParts(
  id: string,
  token: Item,
  x: number,
  y: number,
  width: number,
  height: number,
  color: string,
  opacity: number,
  zOffset: number
): Shape[] {
  // Build a capsule from native SHAPE items only. Owlbear's ShapeType has no
  // rounded-rectangle option, so two circular caps overlap a center rectangle.
  // For a very short fill, use a horizontal ellipse so the left/right ends
  // remain rounded without creating negative-width geometry.
  if (width <= height) {
    return [makeShape(id, token, x, y, width, height, color, opacity, zOffset, "CIRCLE")];
  }

  return [
    makeShape(
      `${id}-left-cap`, token, x, y,
      height, height, color, opacity, zOffset, "CIRCLE"
    ),
    makeShape(
      id, token, x + height / 2, y,
      width - height, height, color, opacity, zOffset
    ),
    makeShape(
      `${id}-right-cap`, token, x + width - height, y,
      height, height, color, opacity, zOffset, "CIRCLE"
    )
  ];
}

function makeHpLabel(
  id: string,
  tokenCenter: { x: number; y: number },
  tokenWidth: number,
  tokenHeight: number,
  tokenRotation: number,
  tokenZIndex: number,
  stats: CombatStats
): Label {
  const labelWidth = tokenWidth * 0.78;
  const labelHeight = tokenHeight * 0.16;
  // Use the rotated Token's axis-aligned bottom edge, not a Token-local offset.
  // This keeps the Label horizontally aligned and directly below the Token
  // at every rotation angle.
  const radians = tokenRotation * Math.PI / 180;
  const rotatedHalfHeight = (
    Math.abs(Math.sin(radians)) * tokenWidth +
    Math.abs(Math.cos(radians)) * tokenHeight
  ) / 2;
  const gap = tokenHeight * 0.035;
  const position = {
    x: tokenCenter.x,
    y: tokenCenter.y + rotatedHalfHeight + gap + labelHeight / 2
  };
  const hpPercent = Math.max(0, Math.min(100, (stats.hp!.current / stats.hp!.maximum) * 100));
  const segmentCount = 12;
  const filledSegments = Math.round(hpPercent / 100 * segmentCount);
  const hpBar = "▰".repeat(filledSegments) + "▱".repeat(segmentCount - filledSegments);
  const labelText = `${stats.hp!.current} / ${stats.hp!.maximum}\n${hpBar}`;

  return buildLabel()
    .id(id)
    .name("Combat HP Label")
    .position(position)
    .rotation(0)
    .layer("POINTER")
    .zIndex(tokenZIndex + 30)
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    // Deliberately world-space and unattached: the renderer calculates the
    // scaled dimensions and the below-Token position on every Token change.
    // This prevents inherited rotation and double-applied Token scaling.
    .plainText(labelText)
    .width(labelWidth)
    .height(labelHeight)
    .padding(labelHeight * 0.08)
    .fontFamily("Roboto")
    .fontSize(labelHeight * 0.27)
    .fontWeight(750)
    .lineHeight(1)
    .textAlign("CENTER")
    .textAlignVertical("MIDDLE")
    .fillColor("#ffffff")
    .fillOpacity(1)
    .backgroundColor("#762d36")
    .backgroundOpacity(0.9)
    .cornerRadius(labelHeight * 0.18)
    .minViewScale(1)
    .maxViewScale(1)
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

  if (oldItem.type === "LABEL" && nextItem.type === "LABEL") {
    const oldLabel = oldItem as Label;
    const nextLabel = nextItem as Label;
    return oldLabel.text.width !== nextLabel.text.width ||
      oldLabel.text.height !== nextLabel.text.height ||
      JSON.stringify(oldLabel.text) !== JSON.stringify(nextLabel.text) ||
      JSON.stringify(oldLabel.style) !== JSON.stringify(nextLabel.style);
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

  const schedule = (next: Item, replaceWhenChanged = false) => {
    wanted.add(next.id);
    const oldItem = existing.get(next.id);
    if (!oldItem) {
      additions.push(next);
    } else if (oldItem.type !== next.type) {
      replacements.add(next.id);
      additions.push(next);
    } else if (needsUpdate(oldItem, next)) {
      if (replaceWhenChanged) {
        // Recreate HP overlays when their geometry changes instead of relying
        // on an in-place position update. This forces Owlbear to rebuild them
        // from the newly calculated coordinates.
        replacements.add(next.id);
        additions.push(next);
      } else {
        updates.push({ old: oldItem, next });
      }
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

    const baseTokenWidth = image.image.width / image.grid.dpi * sceneDpi;
    const baseTokenHeight = image.image.height / image.grid.dpi * sceneDpi;
    const tokenWidth = baseTokenWidth * Math.abs(token.scale.x);
    const tokenHeight = baseTokenHeight * Math.abs(token.scale.y);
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
    // Bottom edge of the rotated Token's axis-aligned bounds. The HP display
    // itself remains horizontal; rotation is used only to find the lower edge.
    const rotationRadians = token.rotation * Math.PI / 180;
    const rotatedHalfHeight = (
      Math.abs(Math.sin(rotationRadians)) * tokenWidth +
      Math.abs(Math.cos(rotationRadians)) * tokenHeight
    ) / 2;
    const belowTokenGap = tokenHeight * 0.035;

    const hpPercent = validPercentages.get(tokenId);
    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;
    const hasHp = role === "GM" ? !!exactStats?.hp : hpPercent !== undefined;
    const hasAc = role === "GM" && exactStats?.ac !== null && exactStats?.ac !== undefined;

    // Use one fixed base proportion for the HP track. Its rendered dimensions
    // grow/shrink with the Token dimensions; the track itself stays centered.
    // The badge diameter remains unchanged and still uses the shorter token dimension.
    const HP_BAR_WIDTH_RATIO = 0.78;
    const barWidth = tokenWidth * HP_BAR_WIDTH_RATIO;
    const baseBarHeight = tokenHeight * 0.075;
    const barHeight = baseBarHeight * 2;
    const barBottomInset = tokenHeight * 0.035;
    const badgeSize = minDimension * 0.2;
    // Keep the original HP overlay Y anchor unchanged while doubling its height.
    const barLocalY = tokenHeight / 2 - barBottomInset - baseBarHeight / 2;
    const badgeGap = badgeSize * 0.175;
    const rightInset = tokenWidth * 0.045;

    if (role === "GM" && exactStats?.hp) {
      // GM uses the approved single-Label HP format.
      // The Label is unattached, so current scaled Token dimensions are applied once.
      const labelId = displayId(tokenId, "hp-label");
      schedule(makeHpLabel(
        labelId, tokenCenter, tokenWidth, tokenHeight, token.rotation, token.zIndex, exactStats
      ), true);
    } else if (role !== "GM" && hasHp) {
      // Players receive only the red HP bar; exact HP values remain GM-only.
      const trackId = displayId(tokenId, "hp-track");
      // Center the player HP track horizontally and place it below the
      // rotated Token bounds, using the same scale-aware geometry as the GM Label.
      const trackPosition = {
        // Shape.position is the top-left anchor. Place the bar fully below
        // the rotated Token bounds, centered horizontally on the Token.
        x: tokenCenter.x - barWidth / 2,
        y: tokenCenter.y + rotatedHalfHeight + belowTokenGap
      };
      for (const part of makeRoundedBarParts(
        trackId, token, trackPosition.x, trackPosition.y,
        barWidth, barHeight, COLORS.hpDark, OPACITY.hpTrack, 30
      )) {
        schedule(part, true);
      }

      const percent = hpPercent ?? 0;
      const fillWidth = barWidth * percent / 100;
      const fillId = displayId(tokenId, "hp-fill");
      if (fillWidth > 0.001) {
        // The fill shares the track's left edge; its width alone reflects HP%.
        const fillPosition = {
          // Shape.position is its top-left anchor; share the track's left edge.
          x: trackPosition.x,
          y: trackPosition.y
        };
        for (const part of makeRoundedBarParts(
          fillId, token, fillPosition.x, fillPosition.y,
          fillWidth, barHeight, COLORS.hp, OPACITY.hpFill, 31
        )) {
          schedule(part, true);
        }
      }

    }

    const indicators: Array<{ key: "ac"; color: string; value: string }> = [];
    // HP display is limited to Current HP / Max HP and the HP bar; AC remains separate.
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac, value: String(exactStats?.ac ?? "") });

    if (indicators.length) {
      const groupWidth = indicators.length * badgeSize + (indicators.length - 1) * badgeGap;
      const firstCenterX = tokenWidth / 2 - rightInset - groupWidth + badgeSize / 2;
      const badgeLocalY = hasHp
        ? barLocalY - baseBarHeight / 2 - badgeSize / 2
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
