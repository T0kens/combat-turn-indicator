import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";
import type { Image, Item, Label, Shape } from "@owlbear-rodeo/sdk";

const PREFIX = "combat-turn-indicator-hp-prototype-";

async function removeDiagnosticsForToken(tokenId: string): Promise<void> {
  const localItems = await OBR.scene.local.getItems();
  const ids = localItems
    .filter(item => item.id.startsWith(PREFIX) && item.id.endsWith(tokenId))
    .map(item => item.id);
  if (ids.length) await OBR.scene.local.deleteItems(ids);
}

/**
 * Diagnostic stage 1:
 * Add one large, unmistakable local shape at the selected token's world center.
 * It is deliberately unattached to isolate Local Scene rendering.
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

  await removeDiagnosticsForToken(token.id);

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
  const added = await OBR.scene.local.getItems([id]);
  const confirmed = added.find(item => item.id === id);
  if (!confirmed) {
    OBR.notification.show(
      "Diagnostic item was not found after addItems. Check the extension console.",
      "WARNING"
    );
    console.error("HP display stage 1: item not readable after addItems", {
      id, tokenId: token.id, center: bounds.center,
      width: bounds.width, height: bounds.height
    });
    return;
  }

  console.info("HP display stage 1 marker confirmed", {
    id: confirmed.id, type: confirmed.type, layer: confirmed.layer,
    position: confirmed.position,
    width: confirmed.type === "SHAPE" ? (confirmed as Shape).width : undefined,
    height: confirmed.type === "SHAPE" ? (confirmed as Shape).height : undefined,
    attachedTo: confirmed.attachedTo
  });
  OBR.notification.show(
    "Stage 1 passed: unattached marker is visible in Local Scene.",
    "SUCCESS"
  );
}

/**
 * Diagnostic stage 2:
 * Attach one rectangular marker at the token origin. Its dimensions are based
 * on the current visible bounds only to make it easy to see. No token-local
 * offsets, manual scale, or manual rotation are applied. Default attachment
 * behaviors are intentionally left enabled so movement, rotation and scale
 * inheritance can be observed independently.
 */
export async function showHpAttachmentDiagnostic(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER") {
    OBR.notification.show("Select exactly one character token.", "WARNING");
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  if (
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0 ||
    !Number.isFinite(token.position.x) ||
    !Number.isFinite(token.position.y)
  ) {
    OBR.notification.show("Stage 2 failed: invalid token geometry.", "WARNING");
    return;
  }

  await removeDiagnosticsForToken(token.id);

  const id = `${PREFIX}attachment-${token.id}`;
  const marker: Shape = buildShape()
    .id(id)
    .name("HP Attachment Diagnostic Marker")
    // Use the token origin directly. Do not transform an offset into world space.
    .position({ x: token.position.x, y: token.position.y })
    .rotation(0)
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1000)
    .width(Math.max(24, Math.min(80, bounds.width * 0.35)))
    .height(Math.max(16, Math.min(40, bounds.height * 0.35)))
    .shapeType("RECTANGLE")
    .fillColor("#ff00cc")
    .fillOpacity(0.9)
    .strokeColor("#ffffff")
    .strokeOpacity(1)
    .strokeWidth(4)
    .build();

  try {
    await OBR.scene.local.addItems([marker]);
    const added = await OBR.scene.local.getItems([id]);
    const confirmed = added.find(item => item.id === id);
    if (!confirmed) {
      OBR.notification.show(
        "Stage 2: marker was not readable after addItems. Check the extension console.",
        "WARNING"
      );
      console.error("HP attachment stage 2: item not readable after addItems", {
        id, tokenId: token.id, tokenPosition: token.position,
        bounds, requestedAttachedTo: token.id
      });
      return;
    }

    const attachmentVerified = confirmed.attachedTo === token.id;
    console.info("HP attachment stage 2 marker confirmed", {
      id: confirmed.id,
      type: confirmed.type,
      layer: confirmed.layer,
      position: confirmed.position,
      width: confirmed.type === "SHAPE" ? (confirmed as Shape).width : undefined,
      height: confirmed.type === "SHAPE" ? (confirmed as Shape).height : undefined,
      requestedAttachedTo: token.id,
      actualAttachedTo: confirmed.attachedTo,
      attachmentVerified,
      disableAttachmentBehavior: confirmed.disableAttachmentBehavior ?? []
    });

    OBR.notification.show(
      attachmentVerified
        ? "Stage 2 marker added and verified as attached to the selected Token."
        : "Stage 2 warning: marker exists, but attachedTo did not match the selected Token.",
      attachmentVerified ? "SUCCESS" : "WARNING"
    );
  } catch (error) {
    console.error("HP attachment stage 2 failed", error);
    OBR.notification.show(
      "Stage 2 failed while adding the attached marker. Check the extension console.",
      "WARNING"
    );
  }
}

/**
 * Diagnostic stage 3:
 * Keep native attachment for position and scale, but disable inherited rotation.
 * This verifies the horizontal-display requirement without changing the real renderer.
 */
export async function showHpHorizontalAttachmentDiagnostic(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER") {
    OBR.notification.show("Select exactly one character token.", "WARNING");
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  if (
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0 ||
    !Number.isFinite(token.position.x) ||
    !Number.isFinite(token.position.y)
  ) {
    OBR.notification.show("Stage 3 failed: invalid token geometry.", "WARNING");
    return;
  }

  await removeDiagnosticsForToken(token.id);

  const id = `${PREFIX}horizontal-attachment-${token.id}`;
  const marker: Shape = buildShape()
    .id(id)
    .name("HP Horizontal Attachment Diagnostic Marker")
    .position({ x: token.position.x, y: token.position.y })
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1000)
    .width(Math.max(24, Math.min(80, bounds.width * 0.35)))
    .height(Math.max(16, Math.min(40, bounds.height * 0.35)))
    .shapeType("RECTANGLE")
    .fillColor("#00d5ff")
    .fillOpacity(0.9)
    .strokeColor("#ffffff")
    .strokeOpacity(1)
    .strokeWidth(4)
    .build();

  try {
    await OBR.scene.local.addItems([marker]);
    const added = await OBR.scene.local.getItems([id]);
    const confirmed = added.find(item => item.id === id);
    if (!confirmed) {
      OBR.notification.show(
        "Stage 3: marker was not readable after addItems. Check the extension console.",
        "WARNING"
      );
      console.error("HP horizontal attachment stage 3: item not readable after addItems", {
        id, tokenId: token.id, tokenPosition: token.position, bounds
      });
      return;
    }

    const attachmentVerified = confirmed.attachedTo === token.id;
    const rotationDisabled = (confirmed.disableAttachmentBehavior ?? []).includes("ROTATION");
    console.info("HP horizontal attachment stage 3 marker confirmed", {
      id: confirmed.id,
      type: confirmed.type,
      layer: confirmed.layer,
      position: confirmed.position,
      rotation: confirmed.rotation,
      scale: confirmed.scale,
      requestedAttachedTo: token.id,
      actualAttachedTo: confirmed.attachedTo,
      attachmentVerified,
      disableAttachmentBehavior: confirmed.disableAttachmentBehavior ?? [],
      rotationDisabled
    });

    const passed = attachmentVerified && rotationDisabled;
    OBR.notification.show(
      passed
        ? "Stage 3 marker added: POSITION and SCALE remain attached; ROTATION is disabled. Test it in the scene."
        : "Stage 3 warning: attachment or rotation setting did not match the request.",
      passed ? "SUCCESS" : "WARNING"
    );
  } catch (error) {
    console.error("HP horizontal attachment stage 3 failed", error);
    OBR.notification.show(
      "Stage 3 failed while adding the horizontal attachment marker. Check the extension console.",
      "WARNING"
    );
  }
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


/** Stage 4: complete sample HP layout using verified horizontal attachment. */
export async function showHpLayoutPrototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Stage 4 requires one Character image token.", "WARNING");
    return;
  }
  const image = token as Image;
  const dpi = image.grid?.dpi;
  const pixelWidth = image.image?.width;
  const pixelHeight = image.image?.height;
  if (
    typeof dpi !== "number" || dpi <= 0 ||
    typeof pixelWidth !== "number" || pixelWidth <= 0 ||
    typeof pixelHeight !== "number" || pixelHeight <= 0 ||
    !Number.isFinite(token.scale.x) || !Number.isFinite(token.scale.y)
  ) {
    OBR.notification.show("Stage 4 stopped: token image dimensions or grid DPI are unavailable.", "WARNING");
    return;
  }
  const tokenWidth = pixelWidth / dpi;
  const tokenHeight = pixelHeight / dpi;
  if (!Number.isFinite(tokenWidth) || !Number.isFinite(tokenHeight) || tokenWidth <= 0 || tokenHeight <= 0) {
    OBR.notification.show("Stage 4 stopped: invalid token base dimensions.", "WARNING");
    return;
  }
  await removeDiagnosticsForToken(token.id);

  const radians = token.rotation * Math.PI / 180;
  const toWorld = (localX: number, localY: number) => ({
    x: token.position.x + localX * token.scale.x * Math.cos(radians) - localY * token.scale.y * Math.sin(radians),
    y: token.position.y + localX * token.scale.x * Math.sin(radians) + localY * token.scale.y * Math.cos(radians)
  });
  const makeId = (part: string) => PREFIX + "stage4-" + part + "-" + token.id;
  const makeShapeItem = (
    part: string, x: number, y: number, width: number, height: number,
    color: string, opacity: number, z: number, circle = false
  ): Shape => {
    const position = toWorld(x, y);
    return buildShape()
      .id(makeId(part))
      .name("HP Layout Prototype - " + part)
      .position(position)
      .attachedTo(token.id)
      .disableAttachmentBehavior(["ROTATION"])
      .layer("ATTACHMENT")
      .locked(true)
      .visible(true)
      .disableHit(true)
      .disableAutoZIndex(true)
      .zIndex(token.zIndex + 1000 + z)
      .width(Math.max(0.001, width))
      .height(Math.max(0.001, height))
      .shapeType(circle ? "CIRCLE" : "RECTANGLE")
      .fillColor(color)
      .fillOpacity(opacity)
      .strokeOpacity(0)
      .strokeWidth(0)
      .build();
  };
  const makeLabelItem = (
    part: string, x: number, y: number, width: number, height: number,
    fontSize: number, value: string, z: number
  ): Label => {
    const position = toWorld(x, y);
    return buildLabel()
      .id(makeId(part))
      .name("HP Layout Prototype - " + part)
      .position(position)
      .attachedTo(token.id)
      .disableAttachmentBehavior(["ROTATION"])
      .layer("ATTACHMENT")
      .locked(true)
      .visible(true)
      .disableHit(true)
      .disableAutoZIndex(true)
      .zIndex(token.zIndex + 1000 + z)
      .plainText(value)
      .width(Math.max(1, width))
      .height(Math.max(1, height))
      .padding(0)
      .fontFamily("Roboto")
      .fontSize(Math.max(1, fontSize))
      .fontWeight(850)
      .textAlign("CENTER")
      .textAlignVertical("MIDDLE")
      .lineHeight(1)
      .fillColor("#ffffff")
      .fillOpacity(1)
      .strokeOpacity(0)
      .strokeWidth(0)
      .backgroundColor("#000000")
      .backgroundOpacity(0)
      .cornerRadius(999)
      .build();
  };

  const barWidth = tokenWidth * 0.78;
  const barHeight = tokenHeight * 0.075;
  const barBottomInset = tokenHeight * 0.035;
  const barY = tokenHeight / 2 - barBottomInset - barHeight / 2;
  const badgeSize = Math.min(tokenWidth, tokenHeight) * 0.2;
  const badgeGap = badgeSize * 0.175;
  const rightInset = tokenWidth * 0.045;
  const groupWidth = badgeSize * 2 + badgeGap;
  const firstBadgeX = tokenWidth / 2 - rightInset - groupWidth + badgeSize / 2;
  const badgeY = barY - barHeight / 2 - badgeSize / 2;

  const items: Item[] = [
    makeShapeItem("hp-track", 0, barY, barWidth, barHeight, "#762d36", 0.48, 40),
    makeShapeItem("hp-fill", -barWidth * 0.25, barY, barWidth * 0.5, barHeight, "#d94b4b", 0.78, 41),
    makeLabelItem("hp-value", 0, barY, barWidth, barHeight, barHeight * 0.62, "37 / 52", 42),
    makeShapeItem("thp-badge", firstBadgeX, badgeY, badgeSize, badgeSize, "#259b68", 0.78, 43, true),
    makeLabelItem("thp-value", firstBadgeX, badgeY, badgeSize, badgeSize, badgeSize * 0.48, "8", 44),
    makeShapeItem("ac-badge", firstBadgeX + badgeSize + badgeGap, badgeY, badgeSize, badgeSize, "#318bd4", 0.78, 43, true),
    makeLabelItem("ac-value", firstBadgeX + badgeSize + badgeGap, badgeY, badgeSize, badgeSize, badgeSize * 0.48, "18", 44)
  ];

  try {
    await OBR.scene.local.addItems(items);
    const added = await OBR.scene.local.getItems(items.map(item => item.id));
    const confirmedIds = new Set(added.map(item => item.id));
    const missing = items.filter(item => !confirmedIds.has(item.id)).map(item => item.id);
    const invalid = added.filter(item =>
      item.attachedTo !== token.id ||
      !(item.disableAttachmentBehavior ?? []).includes("ROTATION")
    );
    console.info("HP layout stage 4 prototype", {
      tokenId: token.id,
      baseSize: { width: tokenWidth, height: tokenHeight },
      tokenScale: token.scale,
      tokenRotation: token.rotation,
      expectedItems: items.length,
      confirmedItems: added.length,
      missing,
      invalidAttachmentSettings: invalid.map(item => item.id)
    });
    if (missing.length || invalid.length) {
      OBR.notification.show("Stage 4 warning: not all prototype elements were verified. Check the extension console.", "WARNING");
      return;
    }
    OBR.notification.show("Stage 4 HP layout prototype added and verified (7 sample elements).", "SUCCESS");
  } catch (error) {
    console.error("HP layout stage 4 failed", error);
    OBR.notification.show("Stage 4 failed while adding the HP layout. Check the extension console.", "WARNING");
  }
}
