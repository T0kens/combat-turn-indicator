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

  const [bounds, viewportScale] = await Promise.all([
    OBR.scene.items.getItemBounds([token.id]),
    OBR.viewport.getScale()
  ]);
  if (
    !Number.isFinite(bounds.width) || bounds.width <= 0 ||
    !Number.isFinite(bounds.height) || bounds.height <= 0 ||
    !Number.isFinite(token.position.x) || !Number.isFinite(token.position.y) ||
    !Number.isFinite(viewportScale) || viewportScale <= 0
  ) {
    OBR.notification.show("Stage 4I stopped: invalid Token geometry.", "WARNING");
    return;
  }

  await removeDiagnosticsForToken(token.id);

  // Add three shapes and one label sequentially using the proven attachment configuration.
  // The blue reference stays centered; HP track, fill, and value sit near the lower edge.
  const baselineId = PREFIX + "stage4i-blue-reference-" + token.id;
  const baseline: Shape = buildShape()
    .id(baselineId)
    .name("HP Layout Stage 4I Blue Reference")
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

  const trackWidth = bounds.width * 0.8;
  const trackHeight = bounds.height * 0.1;
  const barY = bounds.max.y - bounds.height * 0.035 - trackHeight / 2;
  const redId = PREFIX + "stage4i-red-hp-track-" + token.id;
  const red: Shape = buildShape()
    .id(redId)
    .name("HP Layout Stage 4I Red HP Track")
    .position({ x: bounds.center.x, y: barY })
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1001)
    .width(trackWidth)
    .height(trackHeight)
    .shapeType("RECTANGLE")
    .fillColor("#762d36")
    .fillOpacity(0.85)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();

  // 50% HP fill, anchored to the track's left edge.
  const fillWidth = trackWidth * 0.5;
  const fillId = PREFIX + "stage4i-red-hp-fill-" + token.id;
  const fill: Shape = buildShape()
    .id(fillId)
    .name("HP Layout Stage 4I Red HP Fill")
    .position({
      x: bounds.center.x - trackWidth / 2 + fillWidth / 2,
      y: barY
    })
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1002)
    .width(fillWidth)
    .height(trackHeight)
    .shapeType("RECTANGLE")
    .fillColor("#d94b4b")
    .fillOpacity(0.95)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();

  const hpTextId = PREFIX + "stage4i-hp-value-" + token.id;
  const screenWidth = Math.max(1, trackWidth * viewportScale);
  const screenHeight = Math.max(1, trackHeight * viewportScale);
  const hpText: Label = buildLabel()
    .id(hpTextId)
    .name("HP Layout Stage 4I HP Value")
    .position({ x: bounds.center.x, y: barY })
    .attachedTo(token.id)
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .disableAttachmentBehavior(["ROTATION"])
    .zIndex(token.zIndex + 1003)
    .plainText("37 / 52")
    .width(screenWidth)
    .height(screenHeight)
    .padding(0)
    .fontFamily("Roboto")
    .fontSize(Math.max(1, trackHeight * 0.48 * viewportScale))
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

  try {
    await OBR.scene.local.addItems([baseline]);
    const baselineAdded = await OBR.scene.local.getItems([baselineId]);
    const baselineConfirmed = baselineAdded.find(item => item.id === baselineId);
    if (!baselineConfirmed) {
      OBR.notification.show("Stage 4I failed: blue reference missing after first add.", "WARNING");
      console.error("Stage 4I blue reference missing", { baselineId, tokenId: token.id, bounds });
      return;
    }

    // Insert each layer separately, as proven in Stage 4C.
    await OBR.scene.local.addItems([red]);
    const trackAdded = await OBR.scene.local.getItems([redId]);
    const trackConfirmed = trackAdded.find(item => item.id === redId);
    if (!trackConfirmed) {
      OBR.notification.show("Stage 4I failed: HP track missing after second add.", "WARNING");
      console.error("Stage 4I HP track missing", { redId, tokenId: token.id, bounds });
      return;
    }

    await OBR.scene.local.addItems([fill]);
    const fillAdded = await OBR.scene.local.getItems([fillId]);
    const fillConfirmedAfterAdd = fillAdded.find(item => item.id === fillId);
    if (!fillConfirmedAfterAdd) {
      OBR.notification.show("Stage 4I failed: HP fill missing after third add.", "WARNING");
      console.error("Stage 4I HP fill missing", { fillId, tokenId: token.id, bounds });
      return;
    }

    await OBR.scene.local.addItems([hpText]);
    const added = await OBR.scene.local.getItems([baselineId, redId, fillId, hpTextId]);
    const blueConfirmed = added.find(item => item.id === baselineId);
    const redConfirmed = added.find(item => item.id === redId);
    const fillConfirmed = added.find(item => item.id === fillId);
    const textConfirmed = added.find(item => item.id === hpTextId);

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

    const allExist = Boolean(blueConfirmed && redConfirmed && fillConfirmed && textConfirmed);
    console.info("Stage 4I HP text diagnostic", {
      tokenId: token.id,
      bounds,
      viewportScale,
      blue: describe(blueConfirmed),
      track: describe(redConfirmed),
      fill: describe(fillConfirmed),
      text: describe(textConfirmed),
      fillPercent: 50,
      textValue: "37 / 52",
      allExist
    });

    OBR.notification.show(
      allExist
        ? "Stage 4I added: HP track + 50% fill + centered 37 / 52 text. Check the Token."
        : "Stage 4I warning: blue " + (blueConfirmed ? "found" : "missing") + ", track " + (redConfirmed ? "found" : "missing") + ", fill " + (fillConfirmed ? "found" : "missing") + ", text " + (textConfirmed ? "found" : "missing") + ". Check the extension console.",
      allExist ? "INFO" : "WARNING"
    );
  } catch (error) {
    console.error("Stage 4I HP text diagnostic failed", error);
    OBR.notification.show("Stage 4I failed while adding the four layers. Check the extension console.", "WARNING");
  }
}
