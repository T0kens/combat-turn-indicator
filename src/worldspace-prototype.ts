import OBR, { buildShape, buildText } from "@owlbear-rodeo/sdk";
import type { Item } from "@owlbear-rodeo/sdk";

const PREFIX = "combat-turn-indicator-worldspace-prototype-";

function makeShape(
  id: string,
  token: Item,
  position: { x: number; y: number },
  width: number,
  height: number,
  color: string,
  opacity: number,
  zIndex: number,
  shapeType: "RECTANGLE" | "CIRCLE" = "RECTANGLE"
) {
  return buildShape()
    .id(id)
    .name("World-space prototype shape")
    .position(position)
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(zIndex)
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
  position: { x: number; y: number },
  size: number,
  value: string,
  zIndex: number
) {
  return buildText()
    .id(id)
    .name("World-space prototype value")
    .position(position)
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(zIndex)
    .plainText(value)
    .width(size)
    .height(size)
    .padding(0)
    .fontFamily("Roboto")
    .fontSize(size * 0.48)
    .fontWeight(850)
    .textAlign("CENTER")
    .textAlignVertical("MIDDLE")
    .lineHeight(1)
    .fillColor("#ffffff")
    .fillOpacity(1)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();
}

/**
 * Temporary GM-only visual test. Click the same context-menu entry again to remove it.
 * Every dimension is derived from token world bounds; attachment SCALE remains enabled.
 */
export async function toggleWorldSpacePrototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER") return;

  const prefix = PREFIX + token.id + "-";
  const existing = await OBR.scene.local.getItems();
  const owned = existing.filter(item => item.id.startsWith(prefix));
  if (owned.length) {
    await OBR.scene.local.deleteItems(owned.map(item => item.id));
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  const minDimension = Math.min(bounds.width, bounds.height);
  const badgeSize = minDimension * 0.2;
  const badgeGap = minDimension * 0.035;
  const rightInset = bounds.width * 0.045;
  const barWidth = bounds.width * 0.78;
  const barHeight = bounds.height * 0.075;
  const barBottomInset = bounds.height * 0.035;
  const barY = bounds.max.y - barBottomInset - barHeight / 2;
  const badgeY = barY - barHeight / 2 - minDimension * 0.035 - badgeSize / 2;
  const groupWidth = badgeSize * 2 + badgeGap;
  const firstBadgeX = bounds.max.x - rightInset - groupWidth + badgeSize / 2;
  const acPosition = { x: firstBadgeX, y: badgeY };
  const thpPosition = { x: firstBadgeX + badgeSize + badgeGap, y: badgeY };
  const barPosition = { x: bounds.center.x, y: barY };
  const barFillWidth = barWidth * 0.67;
  const barFillPosition = {
    x: bounds.center.x - barWidth / 2 + barFillWidth / 2,
    y: barY
  };
  const z = token.zIndex + 30;
  const items: Item[] = [
    makeShape(prefix + "hp-track", token, barPosition, barWidth, barHeight, "#762d36", 0.42, z),
    makeShape(prefix + "hp-fill", token, barFillPosition, barFillWidth, barHeight, "#d94b4b", 0.72, z + 1),
    makeShape(prefix + "ac-circle", token, acPosition, badgeSize, badgeSize, "#318bd4", 0.72, z + 2, "CIRCLE"),
    makeText(prefix + "ac-value", token, acPosition, badgeSize, "18", z + 3),
    makeShape(prefix + "thp-circle", token, thpPosition, badgeSize, badgeSize, "#259b68", 0.72, z + 2, "CIRCLE"),
    makeText(prefix + "thp-value", token, thpPosition, badgeSize, "12", z + 3)
  ];
  await OBR.scene.local.addItems(items);
}
