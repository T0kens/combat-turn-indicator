import OBR, { buildShape } from "@owlbear-rodeo/sdk";
import type { Item, Shape } from "@owlbear-rodeo/sdk";

const PREFIX = "combat-turn-indicator-hp-prototype-";

/**
 * Diagnostic stage 1:
 * Add one large, unmistakable local shape at the selected token's world center.
 * It is deliberately NOT attached to the token and does not use token-local
 * geometry, scale, or rotation. This isolates Local Scene rendering from
 * attachment transforms.
 */
export async function showHpDisplayPrototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER") {
    OBR.notification.show("Select exactly one character token.", "WARNING");
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  if (
    !Number.isFinite(bounds.center.x) ||
    !Number.isFinite(bounds.center.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    OBR.notification.show("Diagnostic failed: invalid token bounds.", "WARNING");
    return;
  }

  // Remove any previous HP prototype items for this token before adding the marker.
  const localItems = await OBR.scene.local.getItems();
  const oldIds = localItems
    .filter(item => item.id.startsWith(PREFIX) && item.id.endsWith(token.id))
    .map(item => item.id);
  if (oldIds.length) await OBR.scene.local.deleteItems(oldIds);

  const id = `${PREFIX}diagnostic-${token.id}`;
  const marker: Shape = buildShape()
    .id(id)
    .name("HP Display Diagnostic Marker")
    .position({ x: bounds.center.x, y: bounds.center.y })
    .rotation(0)
    .layer("POINTER")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1000)
    .width(Math.max(20, bounds.width * 0.5))
    .height(Math.max(20, bounds.height * 0.5))
    .shapeType("RECTANGLE")
    .fillColor("#ff00cc")
    .fillOpacity(0.9)
    .strokeColor("#ffffff")
    .strokeOpacity(1)
    .strokeWidth(4)
    .build();

  await OBR.scene.local.addItems([marker]);

  // Read the item back: do not report success based only on addItems resolving.
  const added = await OBR.scene.local.getItems([id]);
  const confirmed = added.find(item => item.id === id);
  if (!confirmed) {
    OBR.notification.show(
      "Diagnostic item was not found after addItems. Check the extension console.",
      "WARNING"
    );
    console.error("HP display diagnostic: addItems returned but item was not readable", {
      id,
      tokenId: token.id,
      center: bounds.center,
      width: bounds.width,
      height: bounds.height
    });
    return;
  }

  console.info("HP display diagnostic marker confirmed", {
    id: confirmed.id,
    type: confirmed.type,
    layer: confirmed.layer,
    position: confirmed.position,
    width: confirmed.type === "SHAPE" ? (confirmed as Shape).width : undefined,
    height: confirmed.type === "SHAPE" ? (confirmed as Shape).height : undefined,
    attachedTo: confirmed.attachedTo
  });
  OBR.notification.show(
    "Diagnostic marker added and verified in Local Scene (unattached, POINTER layer).",
    "SUCCESS"
  );
}

export async function removeHpDisplayPrototype(token: Item): Promise<void> {
  const localItems = await OBR.scene.local.getItems();
  const ids = localItems
    .filter(item => item.id.startsWith(PREFIX) && item.id.endsWith(token.id))
    .map(item => item.id);
  if (ids.length) await OBR.scene.local.deleteItems(ids);
  OBR.notification.show(
    ids.length ? "HP Display diagnostic removed." : "No HP Display diagnostic found on this token.",
    "SUCCESS"
  );
}
