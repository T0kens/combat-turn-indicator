import OBR, { buildShape, buildText } from "@owlbear-rodeo/sdk";
import type { Image, Item, Shape, Text } from "@owlbear-rodeo/sdk";

const PREFIX = "combat-turn-indicator-hp-prototype-";
const BAR_WIDTH_RATIO = 0.78;
const BAR_HEIGHT_RATIO = 0.075;
const BOTTOM_INSET_RATIO = 0.035;
const DEMO_HP_PERCENT = 50;

type TokenGeometry = {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
};

/**
 * Read unscaled image dimensions in scene units.
 * This intentionally avoids using rotated world AABB dimensions as token-local size.
 */
function getTokenGeometry(token: Item, bounds: Awaited<ReturnType<typeof OBR.scene.items.getItemBounds>>): TokenGeometry | null {
  const image = token as Partial<Image>;
  const dpi = image.grid?.dpi;
  const imageWidth = image.image?.width;
  const imageHeight = image.image?.height;

  let width: number;
  let height: number;

  if (
    typeof dpi === "number" && dpi > 0 &&
    typeof imageWidth === "number" && imageWidth > 0 &&
    typeof imageHeight === "number" && imageHeight > 0
  ) {
    width = imageWidth / dpi;
    height = imageHeight / dpi;
  } else {
    // Safe fallback for unrotated tokens only. A rotated axis-aligned bounds box
    // cannot reliably recover both original dimensions at every angle.
    const normalizedRotation = ((token.rotation % 180) + 180) % 180;
    const isNearAxisAligned = Math.min(normalizedRotation, 180 - normalizedRotation) < 0.5;
    if (!isNearAxisAligned) return null;
    width = bounds.width / Math.max(Math.abs(token.scale.x), 0.0001);
    height = bounds.height / Math.max(Math.abs(token.scale.y), 0.0001);
  }

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;

  return {
    width,
    height,
    centerX: token.position.x,
    centerY: token.position.y,
    rotation: token.rotation,
    scaleX: token.scale.x,
    scaleY: token.scale.y
  };
}

/** Transform a token-local point into scene coordinates. */
function localToWorld(geometry: TokenGeometry, localX: number, localY: number) {
  const radians = geometry.rotation * Math.PI / 180;
  const scaledX = localX * geometry.scaleX;
  const scaledY = localY * geometry.scaleY;
  return {
    x: geometry.centerX + scaledX * Math.cos(radians) - scaledY * Math.sin(radians),
    y: geometry.centerY + scaledX * Math.sin(radians) + scaledY * Math.cos(radians)
  };
}

function makePrototypeShape(
  id: string,
  token: Item,
  position: { x: number; y: number },
  width: number,
  height: number,
  color: string,
  opacity: number,
  zOffset: number
): Shape {
  return buildShape()
    .id(id)
    .name("HP Display Prototype")
    .position(position)
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + zOffset)
    .width(Math.max(0.001, width))
    .height(Math.max(0.001, height))
    .shapeType("RECTANGLE")
    .fillColor(color)
    .fillOpacity(opacity)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();
}

function makePrototypeText(
  id: string,
  token: Item,
  position: { x: number; y: number },
  width: number,
  height: number,
  fontSize: number
): Text {
  return buildText()
    .id(id)
    .name("HP Display Prototype Value")
    .position(position)
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 3)
    .plainText("24 / 48")
    .width(width)
    .height(height)
    .padding(0)
    .fontFamily("Roboto")
    .fontSize(fontSize)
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
 * Adds a local-only, disposable HP display sample to the selected token.
 * It does not read or modify real HP data and is not connected to the live renderer.
 */
export async function showHpDisplayPrototype(token: Item): Promise<void> {
  if (token.layer === "ATTACHMENT") {
    OBR.notification.show("Select a character token, not an attachment.", "WARNING");
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  const geometry = getTokenGeometry(token, bounds);
  if (!geometry) {
    OBR.notification.show(
      "Cannot safely determine this token's base size. Try an image token or an unrotated token.",
      "WARNING"
    );
    return;
  }

  const width = geometry.width;
  const height = geometry.height;
  const barWidth = width * BAR_WIDTH_RATIO;
  const barHeight = height * BAR_HEIGHT_RATIO;
  const bottomInset = height * BOTTOM_INSET_RATIO;
  const localBarY = height / 2 - bottomInset - barHeight / 2;

  // The anchor follows the token's rotated lower edge, while the display itself
  // disables inherited rotation so the bar and number stay screen-horizontal.
  const barPosition = localToWorld(geometry, 0, localBarY);
  const track = makePrototypeShape(
    `${PREFIX}track-${token.id}`,
    token,
    barPosition,
    barWidth,
    barHeight,
    "#762d36",
    0.42,
    40
  );

  const fillWidth = barWidth * DEMO_HP_PERCENT / 100;
  const fillPosition = localToWorld(geometry, -barWidth / 2 + fillWidth / 2, localBarY);
  const fill = makePrototypeShape(
    `${PREFIX}fill-${token.id}`,
    token,
    fillPosition,
    fillWidth,
    barHeight,
    "#d94b4b",
    0.72,
    41
  );

  const value = makePrototypeText(
    `${PREFIX}value-${token.id}`,
    token,
    barPosition,
    barWidth,
    barHeight,
    barHeight * 0.48
  );

  const localItems = await OBR.scene.local.getItems();
  const oldIds = localItems
    .filter(item => item.id.startsWith(PREFIX) && item.id.endsWith(token.id))
    .map(item => item.id);
  if (oldIds.length) await OBR.scene.local.deleteItems(oldIds);
  await OBR.scene.local.addItems([track, fill, value]);
  OBR.notification.show("HP Display Prototype added (50% sample).", "SUCCESS");
}

export async function removeHpDisplayPrototype(token: Item): Promise<void> {
  const localItems = await OBR.scene.local.getItems();
  const ids = localItems
    .filter(item => item.id.startsWith(PREFIX) && item.id.endsWith(token.id))
    .map(item => item.id);
  if (ids.length) await OBR.scene.local.deleteItems(ids);
  OBR.notification.show(
    ids.length ? "HP Display Prototype removed." : "No HP Display Prototype found on this token.",
    "SUCCESS"
  );
}
