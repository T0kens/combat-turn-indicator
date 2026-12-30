import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";
import type { Image, Item, Label, Shape, Text } from "@owlbear-rodeo/sdk";
import { getBrowserLocalStorage, readCombatStats } from "./combat-stats";
import { getCombatStatsScope } from "./combat-runtime";

const PREFIX = "combat-turn-indicator-hp-prototype-";

interface TokenGeometry {
  width: number;
  height: number;
  center: { x: number; y: number };
  rotation: number;
  measuredBounds: { width: number; height: number };
}

/**
 * Recover the unrotated Token dimensions from its source image and grid DPI.
 * getItemBounds() is used only as a validation measurement because it returns
 * an axis-aligned box whose dimensions grow at arbitrary rotation angles.
 */
async function getTokenGeometry(token: Item): Promise<TokenGeometry> {
  if (token.type !== "IMAGE") throw new Error("Selected item is not an image Token.");
  const image = token as Image;
  const sceneDpi = await OBR.scene.grid.getDpi();
  if (!Number.isFinite(image.grid.dpi) || image.grid.dpi <= 0 ||
      !Number.isFinite(sceneDpi) || sceneDpi <= 0 ||
      !Number.isFinite(token.scale.x) || !Number.isFinite(token.scale.y)) {
    throw new Error("Token image DPI, scene DPI, or scale is invalid.");
  }
  const width = image.image.width / image.grid.dpi * sceneDpi * Math.abs(token.scale.x);
  const height = image.image.height / image.grid.dpi * sceneDpi * Math.abs(token.scale.y);
  const bounds = await OBR.scene.items.getItemBounds([token.id]);
  const radians = token.rotation * Math.PI / 180;
  const expectedBoundsWidth = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians));
  const expectedBoundsHeight = Math.abs(width * Math.sin(radians)) + Math.abs(height * Math.cos(radians));
  const tolerance = Math.max(1, Math.max(bounds.width, bounds.height) * 0.025);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0 ||
      Math.abs(bounds.width - expectedBoundsWidth) > tolerance ||
      Math.abs(bounds.height - expectedBoundsHeight) > tolerance) {
    throw new Error("Token dimensions could not be validated against Owlbear bounds. Prototype stopped safely.");
  }
  return {
    width,
    height,
    center: { x: token.position.x, y: token.position.y },
    rotation: token.rotation,
    measuredBounds: { width: bounds.width, height: bounds.height }
  };
}

/** Convert a Token-local offset (right/down positive) to a world position. */
function tokenLocalToWorld(
  geometry: TokenGeometry,
  localX: number,
  localY: number
): { x: number; y: number } {
  const radians = geometry.rotation * Math.PI / 180;
  return {
    x: geometry.center.x + localX * Math.cos(radians) - localY * Math.sin(radians),
    y: geometry.center.y + localX * Math.sin(radians) + localY * Math.cos(radians)
  };
}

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

/**
 * Isolated Label Stage 1: add one SDK-default Label to the local scene.
 * Keep its default TEXT layer, default style, pointer settings and AUTO text
 * dimensions. Only set identity, position and visible sample text.
 */
export async function showHpLabelStage1Prototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Label Stage 1 requires one Character image token.", "WARNING");
    return;
  }

  const id = PREFIX + "label-stage1-" + token.id;
  try {
    const previous = await OBR.scene.local.getItems([id]);
    if (previous.some(item => item.id === id)) {
      await OBR.scene.local.deleteItems([id]);
    }

    const label: Label = buildLabel()
      .id(id)
      .name("HP Label Prototype Stage 1")
      .position({ x: token.position.x, y: token.position.y })
      .plainText("LABEL TEST")
      .build();

    await OBR.scene.local.addItems([label]);
    const added = await OBR.scene.local.getItems([id]);
    const confirmed = added.find(item => item.id === id);

    if (!confirmed || confirmed.type !== "LABEL") {
      console.error("HP Label Stage 1: Label missing or wrong type after addItems", {
        id, tokenId: token.id, returned: added
      });
      OBR.notification.show(
        "Label Stage 1 failed: Label was not found after adding it. Check the extension console.",
        "WARNING"
      );
      return;
    }

    const verified = confirmed as Label;
    console.info("HP Label Stage 1 SDK-default Label confirmed", {
      id: verified.id,
      type: verified.type,
      layer: verified.layer,
      position: verified.position,
      text: verified.text.plainText,
      textWidth: verified.text.width,
      textHeight: verified.text.height,
      style: verified.style
    });
    OBR.notification.show(
      "Label Stage 1 passed: SDK-default Label added to Local Scene. Check the Token.",
      "SUCCESS"
    );
  } catch (error) {
    console.error("HP Label Stage 1 failed while adding SDK-default Label", {
      id, tokenId: token.id, error
    });
    OBR.notification.show(
      error instanceof Error
        ? `Label Stage 1 failed: ${error.message}`
        : "Label Stage 1 failed. Check the extension console.",
      "WARNING"
    );
  }
}

/**
 * Isolated Label Stage 2: set only explicit width and height, scaled from the
 * Token's unrotated source dimensions. Keep SDK-default style, pointer,
 * padding, font, layer and unattached behavior unchanged.
 */
export async function showHpLabelStage2Prototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Label Stage 2 requires one Character image token.", "WARNING");
    return;
  }

  let geometry: TokenGeometry;
  try {
    geometry = await getTokenGeometry(token);
  } catch (error) {
    console.error("HP Label Stage 2 could not validate Token dimensions", {
      tokenId: token.id, error
    });
    OBR.notification.show(
      error instanceof Error ? error.message : "Label Stage 2 could not validate Token dimensions.",
      "WARNING"
    );
    return;
  }

  const id = PREFIX + "label-stage2-" + token.id;
  const labelWidth = geometry.width * 0.78;
  const labelHeight = geometry.height * 0.075;
  try {
    const previous = await OBR.scene.local.getItems([id]);
    if (previous.some(item => item.id === id)) {
      await OBR.scene.local.deleteItems([id]);
    }

    const label: Label = buildLabel()
      .id(id)
      .name("HP Label Prototype Stage 2")
      .position({ x: token.position.x, y: token.position.y })
      .plainText("LABEL TEST")
      .width(labelWidth)
      .height(labelHeight)
      .build();

    await OBR.scene.local.addItems([label]);
    const added = await OBR.scene.local.getItems([id]);
    const confirmed = added.find(item => item.id === id);

    if (!confirmed || confirmed.type !== "LABEL") {
      console.error("HP Label Stage 2: Label missing or wrong type after addItems", {
        id, tokenId: token.id, requestedWidth: labelWidth,
        requestedHeight: labelHeight, returned: added
      });
      OBR.notification.show(
        "Label Stage 2 failed: sized Label was not found after adding it. Check the extension console.",
        "WARNING"
      );
      return;
    }

    const verified = confirmed as Label;
    const dimensionsMatch =
      typeof verified.text.width === "number" &&
      typeof verified.text.height === "number" &&
      Math.abs(verified.text.width - labelWidth) < 0.01 &&
      Math.abs(verified.text.height - labelHeight) < 0.01;
    console.info("HP Label Stage 2 explicit dimensions confirmed", {
      id: verified.id,
      type: verified.type,
      layer: verified.layer,
      position: verified.position,
      requestedWidth: labelWidth,
      requestedHeight: labelHeight,
      actualWidth: verified.text.width,
      actualHeight: verified.text.height,
      dimensionsMatch,
      style: verified.style
    });
    OBR.notification.show(
      dimensionsMatch
        ? "Label Stage 2 passed: explicit width and height confirmed. Check the Token."
        : "Label Stage 2 warning: Label exists, but returned dimensions differ. Check the extension console.",
      dimensionsMatch ? "SUCCESS" : "WARNING"
    );
  } catch (error) {
    console.error("HP Label Stage 2 failed while adding sized Label", {
      id, tokenId: token.id, labelWidth, labelHeight, error
    });
    OBR.notification.show(
      error instanceof Error
        ? `Label Stage 2 failed: ${error.message}`
        : "Label Stage 2 failed. Check the extension console.",
      "WARNING"
    );
  }
}

/**
 * Isolated Label Stage 3: derive dimensions from Token-local geometry and attach
 * the Label so Token scale inheritance remains enabled. Clamp Label's built-in
 * screen-space compensation to 1:1 so the scene viewport transforms it normally.
 * No live viewport scale is read or used in any calculation.
 */
export async function showHpLabelStage3Prototype(token: Item): Promise<void> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Label Stage 3 requires one Character image token.", "WARNING");
    return;
  }

  let geometry: TokenGeometry;
  try {
    geometry = await getTokenGeometry(token);
  } catch (error) {
    console.error("HP Label Stage 3 could not validate Token dimensions", {
      tokenId: token.id, error
    });
    OBR.notification.show(
      error instanceof Error ? error.message : "Label Stage 3 could not validate Token dimensions.",
      "WARNING"
    );
    return;
  }

  const id = PREFIX + "label-stage3-" + token.id;
  // Convert the current Token dimensions back to its unscaled local dimensions.
  // Native attachment SCALE then applies Token resizing exactly once.
  // Viewport scale is never read; the Label's screen-space compensation is
  // neutralized below with fixed 1:1 limits.
  const tokenScaleX = Math.abs(token.scale.x);
  const tokenScaleY = Math.abs(token.scale.y);
  if (tokenScaleX <= 0 || tokenScaleY <= 0) {
    OBR.notification.show("Label Stage 3 failed: Token scale must be non-zero.", "WARNING");
    return;
  }
  const baseTokenWidth = geometry.width / tokenScaleX;
  const baseTokenHeight = geometry.height / tokenScaleY;
  const labelWidth = baseTokenWidth * 0.78;
  const labelHeight = baseTokenHeight * 0.075;
  try {
    const previous = await OBR.scene.local.getItems([id]);
    if (previous.some(item => item.id === id)) {
      await OBR.scene.local.deleteItems([id]);
    }

    const label: Label = buildLabel()
      .id(id)
      .name("HP Label Prototype Stage 3")
      .position(geometry.center)
      .attachedTo(token.id)
      .disableAttachmentBehavior(["ROTATION"])
      .plainText("LABEL TEST")
      .width(labelWidth)
      .height(labelHeight)
      // Owlbear Labels normally counteract viewport zoom to stay screen-sized.
      // Lock that compensation at 1:1 so the scene zoom affects Label + Token
      // together, without querying or calculating the current viewport zoom.
      .minViewScale(1)
      .maxViewScale(1)
      .build();

    await OBR.scene.local.addItems([label]);
    const added = await OBR.scene.local.getItems([id]);
    const confirmed = added.find(item => item.id === id);

    if (!confirmed || confirmed.type !== "LABEL") {
      console.error("HP Label Stage 3: Label missing or wrong type after addItems", {
        id, tokenId: token.id, requestedWidth: labelWidth,
        requestedHeight: labelHeight, returned: added
      });
      OBR.notification.show(
        "Label Stage 3 failed: attached Label was not found after adding it. Check the extension console.",
        "WARNING"
      );
      return;
    }

    const verified = confirmed as Label;
    const dimensionsMatch =
      typeof verified.text.width === "number" &&
      typeof verified.text.height === "number" &&
      Math.abs(verified.text.width - labelWidth) < 0.01 &&
      Math.abs(verified.text.height - labelHeight) < 0.01;
    const attachmentVerified = verified.attachedTo === token.id;
    const disabledBehaviors = verified.disableAttachmentBehavior ?? [];
    const scaleInheritanceEnabled = !disabledBehaviors.includes("SCALE");
    console.info("HP Label Stage 3 Token-scale / viewport-zoom diagnostic confirmed", {
      id: verified.id,
      type: verified.type,
      layer: verified.layer,
      position: verified.position,
      tokenScaleAtCreation: token.scale,
      baseTokenWidth,
      baseTokenHeight,
      requestedWidth: labelWidth,
      requestedHeight: labelHeight,
      actualWidth: verified.text.width,
      actualHeight: verified.text.height,
      dimensionsMatch,
      requestedAttachedTo: token.id,
      actualAttachedTo: verified.attachedTo,
      attachmentVerified,
      disableAttachmentBehavior: disabledBehaviors,
      scaleInheritanceEnabled,
      style: verified.style,
      viewScaleLimits: {
        minViewScale: verified.style.minViewScale,
        maxViewScale: verified.style.maxViewScale
      }
    });
    const setupVerified = dimensionsMatch && attachmentVerified && scaleInheritanceEnabled;
    OBR.notification.show(
      setupVerified
        ? "Label Stage 3 added: viewport compensation fixed at 1:1; Token SCALE inheritance enabled. Test scene zoom and Token resizing."
        : "Label Stage 3 warning: dimensions, attachment, or SCALE inheritance did not match. Check the extension console.",
      setupVerified ? "SUCCESS" : "WARNING"
    );
  } catch (error) {
    console.error("HP Label Stage 3 failed while adding Token-relative Label", {
      id, tokenId: token.id, labelWidth, labelHeight, error
    });
    OBR.notification.show(
      error instanceof Error
        ? `Label Stage 3 failed: ${error.message}`
        : "Label Stage 3 failed. Check the extension console.",
      "WARNING"
    );
  }
}

/**
 * Stage 4: render saved GM HP data as one Token-attached Label.
 * The bar is a single-line segmented glyph bar because Owlbear Label text has
 * one shared text color; separate colored fill shapes would no longer be one Label.
 */
export async function showHpLabelStage4Prototype(token: Item): Promise<boolean> {
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("HP Label Stage 4 requires one Character image Token.", "WARNING");
    return false;
  }

  let geometry: TokenGeometry;
  try {
    geometry = await getTokenGeometry(token);
  } catch (error) {
    OBR.notification.show(
      error instanceof Error ? error.message : "HP Label Stage 4 could not validate Token dimensions.",
      "WARNING"
    );
    return false;
  }

  let stats;
  try {
    const scope = await getCombatStatsScope(token.id);
    stats = readCombatStats(getBrowserLocalStorage(), scope);
  } catch (error) {
    console.error("HP Label Stage 4 could not read saved Combat Stats", { tokenId: token.id, error });
    OBR.notification.show(
      error instanceof Error ? error.message : "Could not read saved Combat Stats.",
      "WARNING"
    );
    return false;
  }

  if (!stats?.hp) {
    OBR.notification.show("No saved HP data for this Token. Enter Current HP and Max HP in Manage Combat Stats first.", "WARNING");
    return false;
  }

  const tokenScaleX = Math.abs(token.scale.x);
  const tokenScaleY = Math.abs(token.scale.y);
  if (tokenScaleX <= 0 || tokenScaleY <= 0) {
    OBR.notification.show("HP Label Stage 4 failed: Token scale must be non-zero.", "WARNING");
    return false;
  }

  const baseTokenWidth = geometry.width / tokenScaleX;
  const baseTokenHeight = geometry.height / tokenScaleY;
  const labelWidth = baseTokenWidth * 0.78;
  const labelHeight = baseTokenHeight * 0.16;
  const localY = baseTokenHeight / 2 - labelHeight / 2 - baseTokenHeight * 0.035;
  const labelPosition = tokenLocalToWorld(geometry, 0, localY);

  const hpPercent = Math.max(0, Math.min(100, (stats.hp.current / stats.hp.maximum) * 100));
  const segmentCount = 12;
  const filledSegments = Math.round((hpPercent / 100) * segmentCount);
  const hpBar = "▰".repeat(filledSegments) + "▱".repeat(segmentCount - filledSegments);
  const hpValue = `${stats.hp.current} / ${stats.hp.maximum}`;
  const tempValue = stats.hp.temporary > 0 ? `  +${stats.hp.temporary} THP` : "";
  const labelText = `${hpValue}${tempValue}\n${hpBar}  ${Math.round(hpPercent)}%`;

  const id = PREFIX + "label-stage4-" + token.id;
  try {
    const previous = await OBR.scene.local.getItems([id]);
    if (previous.some(item => item.id === id)) {
      await OBR.scene.local.deleteItems([id]);
    }

    const label: Label = buildLabel()
      .id(id)
      .name("HP Label Prototype Stage 4")
      .position(labelPosition)
      .attachedTo(token.id)
      .disableAttachmentBehavior(["ROTATION"])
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
      // Keep Label and Token in the same scene-scale space; never read Viewport Zoom.
      .minViewScale(1)
      .maxViewScale(1)
      .build();

    await OBR.scene.local.addItems([label]);
    const added = await OBR.scene.local.getItems([id]);
    const confirmed = added.find(item => item.id === id);
    if (!confirmed || confirmed.type !== "LABEL") {
      OBR.notification.show("HP Label Stage 4 failed: Label was not found after adding it.", "WARNING");
      console.error("HP Label Stage 4 missing after addItems", { id, tokenId: token.id, labelText });
      return false;
    }

    const verified = confirmed as Label;
    const passed = verified.attachedTo === token.id &&
      !(verified.disableAttachmentBehavior ?? []).includes("SCALE") &&
      verified.text.plainText === labelText;
    console.info("HP Label Stage 4 saved HP Label confirmed", {
      id: verified.id,
      tokenId: token.id,
      hp: stats.hp,
      hpPercent,
      segments: { filled: filledSegments, total: segmentCount },
      labelText: verified.text.plainText,
      width: verified.text.width,
      height: verified.text.height,
      attachedTo: verified.attachedTo,
      disableAttachmentBehavior: verified.disableAttachmentBehavior ?? [],
      minViewScale: verified.style.minViewScale,
      maxViewScale: verified.style.maxViewScale,
      passed
    });
    OBR.notification.show(
      passed
        ? "HP Label Stage 4 added from saved Combat Stats. Check the Token."
        : "HP Label Stage 4 warning: Label settings did not match the requested setup.",
      passed ? "SUCCESS" : "WARNING"
    );
    return passed;
  } catch (error) {
    console.error("HP Label Stage 4 failed", { tokenId: token.id, error });
    OBR.notification.show(
      error instanceof Error ? `HP Label Stage 4 failed: ${error.message}` : "HP Label Stage 4 failed.",
      "WARNING"
    );
    return false;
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
export async function showHpLayoutPrototype(token: Item, thpValue = 8): Promise<void> {
  if (!Number.isInteger(thpValue) || thpValue < 0 || thpValue > 999) {
    OBR.notification.show("THP must be a whole number from 0 to 999.", "WARNING");
    return;
  }
  if (token.layer !== "CHARACTER" || token.type !== "IMAGE") {
    OBR.notification.show("Stage 4 requires one Character image token.", "WARNING");
    return;
  }

  let geometry: TokenGeometry;
  try {
    geometry = await getTokenGeometry(token);
  } catch (error) {
    console.error("Stage 4M Token geometry validation failed", {
      tokenId: token.id,
      rotation: token.rotation,
      scale: token.scale,
      error
    });
    OBR.notification.show(
      error instanceof Error ? error.message : "Stage 4M could not validate Token dimensions.",
      "WARNING"
    );
    return;
  }

  const tokenWidth = geometry.width;
  const tokenHeight = geometry.height;
  const trackWidth = tokenWidth * 0.8;
  const trackHeight = tokenHeight * 0.1;
  const barLocalY = tokenHeight / 2 - tokenHeight * 0.035 - trackHeight / 2;
  const badgeSize = Math.min(tokenWidth, tokenHeight) * 0.2;
  const badgeLocalX = tokenWidth / 2 - tokenWidth * 0.045 - badgeSize / 2;
  const badgeLocalY = barLocalY - trackHeight / 2 - badgeSize / 2;

  const centerPosition = tokenLocalToWorld(geometry, 0, 0);
  const barPosition = tokenLocalToWorld(geometry, 0, barLocalY);
  const fillPosition = tokenLocalToWorld(geometry, -trackWidth / 4, barLocalY);
  const badgePosition = tokenLocalToWorld(geometry, badgeLocalX, badgeLocalY);

  await removeDiagnosticsForToken(token.id);

  // Stage 4J compares direct TEXT rendering against the previous LABEL attempt.
  // The blue reference stays centered; HP track, fill, and text sit near the lower edge.
  const baselineId = PREFIX + "stage4m-blue-reference-" + token.id;
  const baseline: Shape = buildShape()
    .id(baselineId)
    .name("HP Layout Stage 4M Blue Reference")
    .position(centerPosition)
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1000)
    .width(Math.max(24, Math.min(80, tokenWidth * 0.35)))
    .height(Math.max(16, Math.min(40, tokenHeight * 0.35)))
    .shapeType("RECTANGLE")
    .fillColor("#00d5ff")
    .fillOpacity(0.9)
    .strokeColor("#ffffff")
    .strokeOpacity(1)
    .strokeWidth(4)
    .build();

  const redId = PREFIX + "stage4m-red-hp-track-" + token.id;
  const red: Shape = buildShape()
    .id(redId)
    .name("HP Layout Stage 4J Red HP Track")
    .position(barPosition)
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
  const fillId = PREFIX + "stage4m-red-hp-fill-" + token.id;
  const fill: Shape = buildShape()
    .id(fillId)
    .name("HP Layout Stage 4J Red HP Fill")
    .position(fillPosition)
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

  // Stage 4L: add one green THP badge at the upper-right edge of the HP bar.
  // AC is intentionally not added yet; this isolates the THP circle and value.
  // The badge and its text share one Token-local center, transformed to world space.
  const thpTextPosition = badgePosition;
  const thpBadgeId = PREFIX + "stage4m-thp-badge-" + token.id;
  const thpBadge: Shape = buildShape()
    .id(thpBadgeId)
    .name("HP Layout Stage 4L THP Badge")
    .position(badgePosition)
    .rotation(0)
    .attachedTo(token.id)
    .disableAttachmentBehavior(["ROTATION"])
    .layer("ATTACHMENT")
    .locked(true)
    .visible(true)
    .disableHit(true)
    .disableAutoZIndex(true)
    .zIndex(token.zIndex + 1004)
    .width(badgeSize)
    .height(badgeSize)
    .shapeType("CIRCLE")
    .fillColor("#259b68")
    .fillOpacity(0.78)
    .strokeOpacity(0)
    .strokeWidth(0)
    .build();

  const thpTextId = PREFIX + "stage4m-thp-value-" + token.id;
  // Use world-space dimensions derived only from the Token badge size.
  // Native TEXT inherits Token scaling, so no viewport zoom compensation is used.
  const thpText: Text = {
    id: thpTextId,
    name: "HP Layout Stage 4L THP Value",
    type: "TEXT",
    visible: true,
    locked: true,
    createdUserId: OBR.player.id,
    lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id,
    zIndex: token.zIndex + 1005,
    position: thpTextPosition,
    rotation: 0,
    scale: { x: 1, y: 1 },
    metadata: {},
    layer: "ATTACHMENT",
    attachedTo: token.id,
    disableHit: true,
    disableAutoZIndex: true,
    disableAttachmentBehavior: ["ROTATION"],
    text: {
      plainText: String(thpValue),
      richText: [{ type: "paragraph", children: [{ text: String(thpValue) }] }],
      type: "PLAIN",
      width: badgeSize,
      height: badgeSize,
      style: {
        fillColor: "#ffffff",
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeOpacity: 0,
        strokeWidth: 0,
        textAlign: "CENTER",
        textAlignVertical: "MIDDLE",
        fontFamily: "Roboto",
        fontSize: badgeSize * 0.48,
        fontWeight: 850,
        lineHeight: 1,
        padding: 0
      }
    }
  };

  const hpTextId = PREFIX + "stage4m-hp-value-" + token.id;
  const hpText: Text = {
    id: hpTextId,
    name: "HP Layout Stage 4J Direct Text Value",
    type: "TEXT",
    visible: true,
    locked: true,
    createdUserId: OBR.player.id,
    lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id,
    zIndex: token.zIndex + 1003,
    position: barPosition,
    rotation: 0,
    scale: { x: 1, y: 1 },
    metadata: {},
    layer: "ATTACHMENT",
    attachedTo: token.id,
    disableHit: true,
    disableAutoZIndex: true,
    disableAttachmentBehavior: ["ROTATION"],
    text: {
      plainText: "37 / 52",
      richText: [{ type: "paragraph", children: [{ text: "37 / 52" }] }],
      type: "PLAIN",
      width: trackWidth,
      height: trackHeight,
      style: {
        fillColor: "#ffffff",
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeOpacity: 0,
        strokeWidth: 0,
        textAlign: "CENTER",
        textAlignVertical: "MIDDLE",
        fontFamily: "Roboto",
        fontSize: trackHeight * 0.48,
        fontWeight: 850,
        lineHeight: 1,
        padding: 0
      }
    }
  };

  try {
    await OBR.scene.local.addItems([baseline]);
    const baselineAdded = await OBR.scene.local.getItems([baselineId]);
    const baselineConfirmed = baselineAdded.find(item => item.id === baselineId);
    if (!baselineConfirmed) {
      OBR.notification.show("Stage 4J failed: blue reference missing after first add.", "WARNING");
      console.error("Stage 4M blue reference missing", { baselineId, tokenId: token.id, geometry });
      return;
    }

    // Insert each layer separately, as proven in Stage 4C.
    await OBR.scene.local.addItems([red]);
    const trackAdded = await OBR.scene.local.getItems([redId]);
    const trackConfirmed = trackAdded.find(item => item.id === redId);
    if (!trackConfirmed) {
      OBR.notification.show("Stage 4J failed: HP track missing after second add.", "WARNING");
      console.error("Stage 4J HP track missing", { redId, tokenId: token.id, geometry });
      return;
    }

    await OBR.scene.local.addItems([fill]);
    const fillAdded = await OBR.scene.local.getItems([fillId]);
    const fillConfirmedAfterAdd = fillAdded.find(item => item.id === fillId);
    if (!fillConfirmedAfterAdd) {
      OBR.notification.show("Stage 4J failed: HP fill missing after third add.", "WARNING");
      console.error("Stage 4J HP fill missing", { fillId, tokenId: token.id, geometry });
      return;
    }

    await OBR.scene.local.addItems([hpText]);
    const hpTextAdded = await OBR.scene.local.getItems([hpTextId]);
    if (!hpTextAdded.some(item => item.id === hpTextId)) {
      OBR.notification.show("Stage 4L failed: HP value text missing before THP test.", "WARNING");
      return;
    }

    await OBR.scene.local.addItems([thpBadge]);
    const badgeAdded = await OBR.scene.local.getItems([thpBadgeId]);
    if (!badgeAdded.some(item => item.id === thpBadgeId)) {
      OBR.notification.show("Stage 4L failed: THP circle missing after add.", "WARNING");
      console.error("Stage 4L THP circle missing", { thpBadgeId, tokenId: token.id, geometry });
      return;
    }

    await OBR.scene.local.addItems([thpText]);

    // Measure the actual world bounds returned by Owlbear instead of assuming
    // that a TEXT item's position is the visual center of its rendered box.
    const [badgeBounds, textBounds] = await Promise.all([
      OBR.scene.local.getItemBounds([thpBadgeId]),
      OBR.scene.local.getItemBounds([thpTextId])
    ]);
    const textCorrection = {
      x: badgeBounds.center.x - textBounds.center.x,
      y: badgeBounds.center.y - textBounds.center.y
    };
    if (
      Number.isFinite(textCorrection.x) &&
      Number.isFinite(textCorrection.y) &&
      (Math.abs(textCorrection.x) > 0.0001 || Math.abs(textCorrection.y) > 0.0001)
    ) {
      await OBR.scene.local.updateItems([thpText], drafts => {
        const draft = drafts[0] as unknown as Text;
        draft.position = {
          x: draft.position.x + textCorrection.x,
          y: draft.position.y + textCorrection.y
        };
      });
    }
    const correctedTextBounds = await OBR.scene.local.getItemBounds([thpTextId]);
    console.info("Stage 4L measured THP text alignment", {
      badgeCenter: badgeBounds.center,
      textCenterBefore: textBounds.center,
      textBoundsBefore: { width: textBounds.width, height: textBounds.height },
      correctionApplied: textCorrection,
      textCenterAfter: correctedTextBounds.center,
      textBoundsAfter: { width: correctedTextBounds.width, height: correctedTextBounds.height }
    });

    const added = await OBR.scene.local.getItems([baselineId, redId, fillId, hpTextId, thpBadgeId, thpTextId]);
    const blueConfirmed = added.find(item => item.id === baselineId);
    const redConfirmed = added.find(item => item.id === redId);
    const fillConfirmed = added.find(item => item.id === fillId);
    const textConfirmed = added.find(item => item.id === hpTextId);
    const thpBadgeConfirmed = added.find(item => item.id === thpBadgeId);
    const thpTextConfirmed = added.find(item => item.id === thpTextId);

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

    const allExist = Boolean(
      blueConfirmed && redConfirmed && fillConfirmed && textConfirmed &&
      thpBadgeConfirmed && thpTextConfirmed
    );
    console.info("Stage 4M Token-local geometry diagnostic", {
      tokenId: token.id,
      geometry,
      localOffsets: {
        bar: { x: 0, y: barLocalY },
        fill: { x: -trackWidth / 4, y: barLocalY },
        thp: { x: badgeLocalX, y: badgeLocalY }
      },
      worldPositions: {
        bar: barPosition,
        fill: fillPosition,
        thp: badgePosition
      },
      blue: describe(blueConfirmed),
      track: describe(redConfirmed),
      fill: describe(fillConfirmed),
      hpText: describe(textConfirmed),
      thpBadge: describe(thpBadgeConfirmed),
      thpText: describe(thpTextConfirmed),
      fillPercent: 50,
      hpValue: "37 / 52",
      thpValue,
      allExist
    });

    OBR.notification.show(
      allExist
        ? "Stage 4L added: HP track + fill + HP value + green THP circle and value. Check the Token."
        : "Stage 4L warning: one or more prototype items are missing. Check the extension console.",
      allExist ? "INFO" : "WARNING"
    );
  } catch (error) {
    console.error("Stage 4J direct TEXT diagnostic failed", error);
    OBR.notification.show("Stage 4J failed while adding the four layers. Check the extension console.", "WARNING");
  }
}
