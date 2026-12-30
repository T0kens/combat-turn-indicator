import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";
import type { Item, Label, Shape } from "@owlbear-rodeo/sdk";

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


/**
 * Stage 4 diagnostic: test a red shape by itself using the exact geometry and
 * attachment settings that were visually proven in Stage 3. Only the color
 * differs, isolating multi-item rendering and custom dimensions from the test.
 */
export async function showHpLayoutPrototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Stage 4 requires one Character image token.", "WARNING");
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  if (
    !Number.isFinite(bounds.width) || bounds.width <= 0 ||
    !Number.isFinite(bounds.height) || bounds.height <= 0 ||
    !Number.isFinite(token.position.x) || !Number.isFinite(token.position.y)
  ) {
    OBR.notification.show("Stage 4F stopped: invalid Token geometry.", "WARNING");
    return;
  }

  await removeDiagnosticsForToken(token.id);

  // Add the two shapes in separate calls. Both use the exact Stage 3
  // attachment configuration; blue stays centered while red moves down.
  const baselineId = PREFIX + "stage4f-blue-reference-" + token.id;
  const baseline: Shape = buildShape()
    .id(baselineId)
    .name("HP Layout Stage 4F Blue Reference")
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

  const redId = PREFIX + "stage4f-red-hp-track-" + token.id;
  const red: Shape = buildShape()
    .id(redId)
    .name("HP Layout Stage 4F Red HP Track")
    // Match the production renderer's world-bounds positioning model:
    // center the bar horizontally and place it just inside the lower edge.
    .position({
      x: bounds.center.x,
      y: bounds.max.y - bounds.height * 0.035 - (bounds.height * 0.1) / 2
    })
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1001)
    .width(bounds.width * 0.8)
    .height(bounds.height * 0.1)
    .shapeType("RECTANGLE")
    .fillColor("#d94b4b")
    .fillOpacity(0.95)
    .strokeColor("#ffffff")
    .strokeOpacity(1)
    .strokeWidth(2)
    .build();

  try {
    await OBR.scene.local.addItems([baseline]);
    const baselineAdded = await OBR.scene.local.getItems([baselineId]);
    const baselineConfirmed = baselineAdded.find(item => item.id === baselineId);
    if (!baselineConfirmed) {
      OBR.notification.show("Stage 4F failed: blue reference missing after first add.", "WARNING");
      console.error("Stage 4F blue reference missing", { baselineId, tokenId: token.id, bounds });
      return;
    }

    // Separate insertion intentionally isolates batch-add behavior.
    await OBR.scene.local.addItems([red]);
    const added = await OBR.scene.local.getItems([baselineId, redId]);
    const blueConfirmed = added.find(item => item.id === baselineId);
    const redConfirmed = added.find(item => item.id === redId);

    const describe = (item: Item | undefined) => item ? ({
      id: item.id,
      type: item.type,
      position: item.position,
      width: item.type === "SHAPE" ? (item as Shape).width : undefined,
      height: item.type === "SHAPE" ? (item as Shape).height : undefined,
      layer: item.layer,
      attachedTo: item.attachedTo,
      visible: item.visible,
      disableAttachmentBehavior: item.disableAttachmentBehavior ?? []
    }) : null;

    const bothExist = Boolean(blueConfirmed && redConfirmed);
    console.info("Stage 4F HP track position diagnostic", {
      tokenId: token.id,
      bounds,
      blue: describe(blueConfirmed),
      red: describe(redConfirmed),
      bothExist
    });

    OBR.notification.show(
      bothExist
        ? "Stage 4F added: blue reference + red HP track moved down. Check the bar position."
        : "Stage 4F warning: blue " + (blueConfirmed ? "found" : "missing") + ", red " + (redConfirmed ? "found" : "missing") + ". Check the extension console.",
      bothExist ? "INFO" : "WARNING"
    );
  } catch (error) {
    console.error("Stage 4F HP track position diagnostic failed", error);
    OBR.notification.show("Stage 4F failed while adding the two markers. Check the extension console.", "WARNING");
  }
}
