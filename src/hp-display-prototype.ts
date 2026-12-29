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
 * Stage 4A: reproduce the exact Stage 3 marker construction.
 * This deliberately creates ONE shape at token.position. It isolates the
 * attachment/rendering foundation before any offsets, badges, or labels exist.
 */
export async function showHpLayoutPrototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Stage 4A requires one Character image token.", "WARNING");
    return;
  }

  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  if (
    !Number.isFinite(bounds.width) || bounds.width <= 0 ||
    !Number.isFinite(bounds.height) || bounds.height <= 0 ||
    !Number.isFinite(token.position.x) || !Number.isFinite(token.position.y)
  ) {
    OBR.notification.show("Stage 4A stopped: invalid Token geometry.", "WARNING");
    return;
  }

  await removeDiagnosticsForToken(token.id);

  // Intentionally copied from the Stage 3 proven path: no bounds.center,
  // no positional offsets, no manual transforms, and no extra layout items.
  const id = PREFIX + "stage4-baseline-" + token.id;
  const marker: Shape = buildShape()
    .id(id)
    .name("HP Layout Stage 4A Baseline Marker")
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
      OBR.notification.show("Stage 4A failed: Owlbear did not return the marker after creation.", "WARNING");
      console.error("Stage 4A marker missing after addItems", { id, tokenId: token.id, tokenPosition: token.position, bounds });
      return;
    }

    const checks = {
      exists: confirmed.id === id,
      attached: confirmed.attachedTo === token.id,
      correctLayer: confirmed.layer === "ATTACHMENT",
      visibleFlag: confirmed.visible === true,
      rotationDisabled: (confirmed.disableAttachmentBehavior ?? []).includes("ROTATION"),
      position: confirmed.position,
      width: confirmed.type === "SHAPE" ? (confirmed as Shape).width : undefined,
      height: confirmed.type === "SHAPE" ? (confirmed as Shape).height : undefined
    };
    console.info("HP Layout Stage 4A baseline diagnostic (data verification only)", {
      tokenId: token.id, tokenPosition: token.position, bounds, checks
    });
    if (!checks.attached || !checks.correctLayer || !checks.visibleFlag || !checks.rotationDisabled) {
      OBR.notification.show("Stage 4A warning: baseline marker settings do not match Stage 3.", "WARNING");
      return;
    }

    // Do not claim visual success: Owlbear's item API cannot confirm rendered pixels.
    OBR.notification.show("Stage 4A baseline marker created. Check whether the pink rectangle is visible on the Token.", "INFO");
  } catch (error) {
    console.error("HP Layout Stage 4A baseline creation failed", error);
    OBR.notification.show("Stage 4A failed while creating the baseline marker. Check the extension console.", "WARNING");
  }
}
