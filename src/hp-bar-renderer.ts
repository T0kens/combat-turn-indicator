import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";
import type { Image, Item, Label, Shape, Text } from "@owlbear-rodeo/sdk";
import {
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  PLAYER_AC_DATA_KEY,
  PLAYER_HEIGHT_DATA_KEY
} from "./constants";
import { getSharedCombatStatsMap } from "./combat-runtime";
import type { CombatStats } from "./combat-stats";

const PREFIX = "combat-turn-indicator-stat-bubble-";
const LEGACY_PREFIXES = [
  "combat-turn-indicator-hp-bar-",
  "combat-turn-indicator-gm-stats-",
  "combat-turn-indicator-hp-prototype-"
];
const COLORS = {
  hp: "#d94b4b",
  hpDark: "#762d36",
  temp: "#259b68",
  ac: "#318bd4",
  height: "#c5cbd2",
  text: "#ffffff"
};
const OPACITY = {
  indicator: 0.52,
  hpTrack: 0.38,
  hpFill: 0.68
};

// Local overlay items and grid DPI change far less often than Token geometry.
// Cache them so each drag/resize frame avoids two extra SDK round-trips.
let cachedLocalItems: Item[] | null = null;
let offLocalItemsChange: (() => void) | undefined;
let cachedSceneDpi: number | undefined;
let offGridChange: (() => void) | undefined;
let cachedSceneMetadata: Record<string, unknown> | null = null;
let offMetadataChange: (() => void) | undefined;
let cachedPlayerRole: "GM" | "PLAYER" | null = null;
let renderDiagnosticCount=0;
let lastRenderDiagnosticAt=0;
// Track the typography/value signature independently of SDK scene Item objects.
// This avoids reading nested SDK proxies after their callback lifetime expires.
const badgeTextAlignmentSignatures = new Map<string, string>();
// Store the correction measured from actual rendered bounds, not from raw Item
// positions. Reuse this measured offset while the Token moves or resizes.
const badgeTextAlignmentOffsets = new Map<string, { x: number; y: number }>();

// Owlbear SDK callback values can be revocable proxies. Copy them synchronously
// while the callback/API result is still valid, before caching or awaiting work.
function toPlainData<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

async function getCachedSceneMetadata(): Promise<Record<string, unknown>> {
  if (cachedSceneMetadata === null) {
    cachedSceneMetadata = toPlainData(await OBR.scene.getMetadata());
    offMetadataChange = OBR.scene.onMetadataChange(metadata => {
      cachedSceneMetadata = toPlainData(metadata);
    });
  }
  return cachedSceneMetadata;
}

async function getCachedPlayerRole(): Promise<"GM" | "PLAYER"> {
  if (cachedPlayerRole === null) cachedPlayerRole = await OBR.player.getRole();
  return cachedPlayerRole;
}

async function getCachedLocalItems(): Promise<Item[]> {
  if (cachedLocalItems === null) {
    cachedLocalItems = toPlainData(await OBR.scene.local.getItems());
    offLocalItemsChange = OBR.scene.local.onChange(items => {
      cachedLocalItems = toPlainData(items);
    });
  }
  return cachedLocalItems;
}

async function getCachedSceneDpi(): Promise<number> {
  if (cachedSceneDpi === undefined) {
    cachedSceneDpi = await OBR.scene.grid.getDpi();
    offGridChange = OBR.scene.grid.onChange(grid => {
      cachedSceneDpi = grid.dpi;
    });
  }
  return cachedSceneDpi;
}

export function resetHpBarRendererCache(): void {
  offLocalItemsChange?.();
  offGridChange?.();
  offMetadataChange?.();
  offLocalItemsChange = undefined;
  offGridChange = undefined;
  offMetadataChange = undefined;
  cachedLocalItems = null;
  cachedSceneDpi = undefined;
  cachedSceneMetadata = null;
  cachedPlayerRole = null;
  badgeTextAlignmentSignatures.clear();
  badgeTextAlignmentOffsets.clear();
}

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

function makeHpLabel(
  id: string,
  tokenCenter: { x: number; y: number },
  tokenWidth: number,
  tokenHeight: number,
  tokenZIndex: number,
  stats: CombatStats
): Label {
  const labelWidth = tokenWidth * 0.78;
  const labelHeight = tokenHeight * 0.16;
  // Keep the HP Label inside the Token, anchored to its 0-degree bottom edge.
  // This leaves the area below the Token clear for Owlbear's name label.
  const bottomInset = tokenHeight * 0.04;
  const position = {
    x: tokenCenter.x,
    y: tokenCenter.y + tokenHeight / 2 - bottomInset - labelHeight / 2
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
    // Disable the SDK's default DOWN pointer so the HP Label has a clean,
    // rounded-rectangle silhouette with no speech-bubble tip.
    .pointerWidth(0)
    .pointerHeight(0)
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

async function renderHpBars(sceneItemsSnapshot?: Item[]): Promise<void> {
  const renderStartedAt=performance.now();
  renderDiagnosticCount++;
  const [metadata, role] = await Promise.all([getCachedSceneMetadata(), getCachedPlayerRole()]);
  let playerHpValues: Record<string, unknown> = {};
  let playerAcValues: Record<string, unknown> = {};
  let playerHeightValues: Record<string, unknown> = {};
  let gmStats: Record<string, CombatStats> = {};

  const rawAcMap = metadata[PLAYER_AC_DATA_KEY];
  if (rawAcMap && typeof rawAcMap === "object") {
    playerAcValues = rawAcMap as Record<string, unknown>;
  }
  const rawHeightMap = metadata[PLAYER_HEIGHT_DATA_KEY];
  if (rawHeightMap && typeof rawHeightMap === "object") {
    playerHeightValues = rawHeightMap as Record<string, unknown>;
  }

  if (role === "GM") {
    const sharedStats = await getSharedCombatStatsMap(metadata);
    gmStats = sharedStats;
    playerHpValues = Object.fromEntries(Object.entries(sharedStats).filter(([, stats]) => !!stats.hp).map(([id, stats]) => [id, stats.hp]));
  } else {
    // HP visibility is independent from AC visibility. Players may see AC
    // even when the GM has disabled the player-facing HP bar.
    if (metadata[PLAYER_HP_BAR_VISIBILITY_KEY] === true) {
      const rawMap = metadata[PLAYER_HP_BAR_DATA_KEY];
      playerHpValues = rawMap && typeof rawMap === "object" ? rawMap as Record<string, unknown> : {};
    }
  }

  const validAcValues = new Map<string, number>(
    Object.entries(playerAcValues).filter((entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0
    )
  );

  const validHeightValues = new Map<string, number>(
    Object.entries(role === "GM" ? Object.fromEntries(Object.entries(gmStats).map(([id, stats]) => [id, stats.height])) : playerHeightValues).filter((entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0
    )
  );

  const validPlayerHpValues = new Map<string, { current: number; maximum: number; temporary: number }>();
  for (const [id, value] of Object.entries(playerHpValues)) {
    if (!value || typeof value !== "object") continue;
    const hp = value as { current?: unknown; maximum?: unknown; temporary?: unknown };
    // Older shared metadata contains current/max only. Keep those players' HP
    // Labels working and treat the not-yet-published THP value as zero.
    const temporary = hp.temporary === undefined ? 0 : hp.temporary;
    if (typeof hp.current === "number" && Number.isFinite(hp.current) && hp.current >= 0 &&
        typeof hp.maximum === "number" && Number.isFinite(hp.maximum) && hp.maximum > 0 &&
        typeof temporary === "number" && Number.isFinite(temporary) && temporary >= 0) {
      validPlayerHpValues.set(id, { current: hp.current, maximum: hp.maximum, temporary });
    }
  }
  const tokenIds = [...new Set([...validPlayerHpValues.keys(), ...validAcValues.keys(), ...validHeightValues.keys(), ...Object.keys(gmStats)])];
  const local = await getCachedLocalItems();
  const existing = new Map(local
    .filter(item =>
      item.id.startsWith(PREFIX) ||
      item.id.startsWith("combat-turn-indicator-worldspace-prototype-") ||
      LEGACY_PREFIXES.some(prefix => item.id.startsWith(prefix))
    )
    .map(item => [item.id, item]));

  if (!tokenIds.length) {
    const now=performance.now();
    if(now-lastRenderDiagnosticAt>=1000){
      console.info("[Combat Stats Diagnostic] render has no tracked stat tokens", {
        renderCount:renderDiagnosticCount,role,localOverlayItems:existing.size,
        sceneSnapshotProvided:!!sceneItemsSnapshot
      });
      renderDiagnosticCount=0;
      lastRenderDiagnosticAt=now;
    }
    if (existing.size) {
      const existingIds = [...existing.keys()];
      await OBR.scene.local.deleteItems(existingIds);
      const removed = new Set(existingIds);
      cachedLocalItems = (cachedLocalItems ?? []).filter(item => !removed.has(item.id));
    }
    return;
  }

  // Scene item change events already provide the complete latest item list.
  // Reuse that snapshot during Token drag/resize instead of making another SDK
  // round-trip to fetch the same Token geometry for every animation frame.
  const tokenIdSet = new Set(tokenIds);
  const tokens = sceneItemsSnapshot
    ? sceneItemsSnapshot.filter(item => tokenIdSet.has(item.id))
    : await OBR.scene.items.getItems(tokenIds);
  const tokenById = new Map(tokens.map(token => [token.id, token]));
  const sceneDpi = await getCachedSceneDpi();
  const wanted = new Set<string>();
  const additions: Item[] = [];
  const updates: Array<{ old: Item; next: Item }> = [];
  const replacements = new Set<string>();
  const badgeTextAlignments: Array<{ shapeId: string; textId: string }> = [];

  const schedule = (next: Item, replaceWhenChanged = false): boolean => {
    wanted.add(next.id);

    // Calculate alignment independently of whether the TEXT item's content
    // needs an update. Existing badges from before this cache was introduced
    // may have the right text/style but an incorrect rendered center.
    let needsAlignment = false;
    if (next.type === "TEXT") {
      const nextText = (next as Text).text;
      const signature = [
        nextText.plainText, nextText.width, nextText.height,
        nextText.style.fontSize, nextText.style.fontFamily,
        nextText.style.fontWeight, nextText.style.textAlign,
        nextText.style.textAlignVertical, nextText.style.fillColor,
        nextText.style.fillOpacity
      ].join("|");
      needsAlignment = badgeTextAlignmentSignatures.get(next.id) !== signature;
      badgeTextAlignmentSignatures.set(next.id, signature);
    }

    const oldItem = existing.get(next.id);
    if (!oldItem) {
      additions.push(next);
      return needsAlignment;
    }
    if (oldItem.type !== next.type) {
      replacements.add(next.id);
      additions.push(next);
      return needsAlignment;
    }
    if (!needsUpdate(oldItem, next)) return needsAlignment;

    if (replaceWhenChanged) {
      replacements.add(next.id);
      additions.push(next);
    } else {
      updates.push({ old: oldItem, next });
    }

    return needsAlignment;
  };

  for (const tokenId of tokenIds) {
    const token = tokenById.get(tokenId);
    if (!token || token.layer === "ATTACHMENT") continue;

    // Recover unrotated dimensions directly from the Token image and grid DPI.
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
    // Use the Token's own position as the stable center anchor. getItemBounds()
    // returns a rotation-dependent axis-aligned bounding box, so its measured
    // center can introduce small position shifts at intermediate angles.
    // Item.position remains the same rotation pivot at every angle.
    const tokenCenter = token.position;
    const referenceOffsetToWorld = (offsetX: number, offsetY: number) => ({
      x: tokenCenter.x + offsetX,
      y: tokenCenter.y + offsetY
    });
    // Fixed 0-degree reference: Token rotation never affects Stat Block placement.
    const referenceHalfHeight = tokenHeight / 2;

    const exactStats = role === "GM" ? gmStats[tokenId] : undefined;
    const playerHp = validPlayerHpValues.get(tokenId);
    const displayStats = role === "GM" ? exactStats : playerHp ? { hp: { ...playerHp }, ac: null } : undefined;
    const hasHp = !!displayStats?.hp;
    const acValue = role === "GM" ? exactStats?.ac : validAcValues.get(tokenId);
    const hasAc = acValue !== null && acValue !== undefined;
    const heightValue = role === "GM" ? exactStats?.height : validHeightValues.get(tokenId);
    const hasHeight = typeof heightValue === "number" && Number.isFinite(heightValue) && heightValue > 0;

    // HP Label sits inside the Token with a small inset from its 0-degree
    // bottom edge. Place the badge row above the Label using edge-to-edge
    // spacing, rather than a fixed position near the Token's bottom edge.
    const hpLabelHeight = tokenHeight * 0.16;
    const hpLabelBottomInset = tokenHeight * 0.04;
    const hpLabelTopY = referenceHalfHeight - hpLabelBottomInset - hpLabelHeight;
    // Reduce both badges uniformly to 75% of their previous diameter.
    const badgeSize = minDimension * 0.15;
    const badgeGap = badgeSize * 0.175;
    // Keep the confirmed 10% Token-height gap above HP Label.
    const badgeToLabelGap = tokenHeight * 0.1;
    const rightInset = tokenWidth * 0.045;
    const badgeRowY = hpLabelTopY - badgeToLabelGap - badgeSize / 2;

    if (displayStats?.hp) {
      // GM and players use the exact same HP Label layout. THP is rendered
      // separately as a green bubble above this Label.
      const labelId = displayId(tokenId, "hp-label");
      // Update the existing Label in place while the Token is moving/resizing.
      // Recreating it on every geometry change caused delete/add churn and
      // visible lag during continuous drag and resize interactions.
      schedule(makeHpLabel(
        labelId, tokenCenter, tokenWidth, tokenHeight, token.zIndex, displayStats
      ));
    }

    const indicators: Array<{ key: "height" | "thp" | "ac"; color: string; value: string }> = [];
    // AC and THP occupy the same right-aligned row above the HP Label.
    // AC remains blue; THP is green and appears only when its value is positive.
    const temporaryHp = displayStats?.hp?.temporary ?? 0;
    // Right-aligned row: THP is always the left badge and AC the right badge.
    if (hasHeight) indicators.push({ key: "height", color: COLORS.height, value: `${heightValue}′` });
    if (temporaryHp > 0) indicators.push({ key: "thp", color: COLORS.temp, value: String(temporaryHp) });
    if (hasAc) indicators.push({ key: "ac", color: COLORS.ac, value: String(acValue) });

    if (indicators.length) {
      const groupWidth = indicators.length * badgeSize + (indicators.length - 1) * badgeGap;
      const firstCenterX = tokenWidth / 2 - rightInset - groupWidth + badgeSize / 2;
      const badgeLocalY = hasHp
        ? badgeRowY
        : referenceHalfHeight - tokenHeight * 0.04 - badgeSize / 2;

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

        // Reuse the correction measured from the actual rendered bounds.
        // Do not infer text alignment from the raw positions of cached Items:
        // Owlbear's TEXT baseline/visual bounds do not necessarily match them.
        const alignmentOffset = badgeTextAlignmentOffsets.get(textId) ?? { x: 0, y: 0 };
        const alignedTextPosition = {
          x: position.x + alignmentOffset.x,
          y: position.y + alignmentOffset.y
        };
        const nextText = makeText(
          textId, token, alignedTextPosition.x, alignedTextPosition.y,
          badgeSize, badgeSize, badgeSize * 0.48,
          indicator.value, 33
        );
        const needsTextAlignment = schedule(nextText);
        // Only measure centering when text dimensions/style/value changed.
        // During drag, position-only updates reuse the existing correction.
        if (needsTextAlignment) badgeTextAlignments.push({ shapeId: circleId, textId });
      });
    }
  }

  const removals = [...existing.keys()].filter(id => !wanted.has(id) || replacements.has(id));
  if (removals.length) {
    await OBR.scene.local.deleteItems(removals);
    const removed = new Set(removals);
    cachedLocalItems = (cachedLocalItems ?? []).filter(item => !removed.has(item.id));
  }

  // Apply the complete overlay update in one normal Local Scene operation.
  // The experimental fastUpdate split could leave cached geometry ahead of
  // the rendered item dimensions, causing badges to remain enlarged after
  // Token resize-down. Keep position, dimensions, and style in one update.
  if (updates.length) {
    await OBR.scene.local.updateItems(updates.map(({ old }) => old), drafts => {
      drafts.forEach((draft, index) => {
        Object.assign(draft as unknown as Item, updates[index].next);
      });
    });
    const updatedById = new Map(updates.map(({ next }) => [next.id, next]));
    cachedLocalItems = (cachedLocalItems ?? []).map(item => updatedById.get(item.id) ?? item);
  }
  if (additions.length) {
    await OBR.scene.local.addItems(additions);
    const cachedIds = new Set((cachedLocalItems ?? []).map(item => item.id));
    cachedLocalItems = [...(cachedLocalItems ?? []), ...additions.filter(item => !cachedIds.has(item.id))];
  }

  // Align each Height/THP/AC number by the actual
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
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

      // The measured bounds correction is relative to the offset already
      // applied to this text. Accumulate it so future Token movement can reuse
      // the complete, proven correction without measuring on every frame.
      const previousOffset = badgeTextAlignmentOffsets.get(pair.textId) ?? { x: 0, y: 0 };
      badgeTextAlignmentOffsets.set(pair.textId, {
        x: previousOffset.x + x,
        y: previousOffset.y + y
      });
      if (Math.abs(x) > 0.0001 || Math.abs(y) > 0.0001) {
        corrections.push({ item: textItem, x, y });
      }
    }

    if (corrections.length) {
      const correctedById = new Map<string, Text>();
      await OBR.scene.local.updateItems(corrections.map(entry => entry.item), drafts => {
        drafts.forEach((draft, index) => {
          const correction = corrections[index];
          draft.position = {
            x: draft.position.x + correction.x,
            y: draft.position.y + correction.y
          };
          correctedById.set(draft.id, { ...draft, position: { ...draft.position } } as Text);
        });
      });
      // Keep the measured centering offset in cache; otherwise the next frame
      // would calculate from a stale pre-correction position and drift.
      cachedLocalItems = (cachedLocalItems ?? []).map(item => correctedById.get(item.id) ?? item);
    }
  }

  const diagnosticNow=performance.now();
  if(diagnosticNow-lastRenderDiagnosticAt>=1000){
    console.info("[Combat Stats Diagnostic] render summary", {
      renderCount:renderDiagnosticCount,
      durationMs:Number((diagnosticNow-renderStartedAt).toFixed(2)),
      role,
      sceneSnapshotProvided:!!sceneItemsSnapshot,
      sceneItems:sceneItemsSnapshot?.length ?? null,
      trackedTokens:tokenIds.length,
      localOverlayItems:existing.size,
      updates:updates.length,
      additions:additions.length,
      removals:removals.length,
      badgeTextAlignments:badgeTextAlignments.length
    });
    renderDiagnosticCount=0;
    lastRenderDiagnosticAt=diagnosticNow;
  }
}

// Coalesce bursts of scene changes into a single render using the latest scene state.
// The previous promise chain queued one full render per event, which could build up
// while a Token was being rotated or dragged.
let renderInFlight: Promise<void> | null = null;
let renderRequested = false;
let pendingSceneItemsSnapshot: Item[] | undefined;

export function syncPlayerHpBars(sceneItemsSnapshot?: Item[]): Promise<void> {
  renderRequested = true;
  // Keep only the newest event snapshot while a render is in flight.
  if (sceneItemsSnapshot) pendingSceneItemsSnapshot = sceneItemsSnapshot;

  if (!renderInFlight) {
    renderInFlight = (async () => {
      while (renderRequested) {
        renderRequested = false;
        const latestSceneItems = pendingSceneItemsSnapshot;
        pendingSceneItemsSnapshot = undefined;
        await renderHpBars(latestSceneItems);
      }
    })()
      .catch(error => {
        console.error("[Combat Stats Diagnostic] renderer failed", error);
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
