import OBR from "@owlbear-rodeo/sdk";
import type { ContextMenuContext, Item } from "@owlbear-rodeo/sdk";
import { CONTEXT_MENU_ID, ITEM_ACTIVE_KEY, CONDITION_MODAL_ID } from "./constants";
import { activateTurn, endTurn } from "./turn-state";
import {
  showHpDisplayPrototype,
  showHpAttachmentDiagnostic,
  showHpHorizontalAttachmentDiagnostic,
  removeHpDisplayPrototype,
  showHpLabelStage1Prototype,
  showHpLabelStage2Prototype,
  showHpLabelStage3Prototype
} from "./hp-display-prototype";

const assetUrl = (path: string) => new URL(path, window.location.href).toString();

async function runPrototypeAction(
  context: ContextMenuContext,
  label: string,
  action: (token: Item) => Promise<void>
): Promise<void> {
  if (context.items.length !== 1) {
    OBR.notification.show(`${label}: select exactly one Character token.`, "WARNING");
    return;
  }
  try {
    await action(context.items[0]);
  } catch (error) {
    console.error(`${label} action failed`, error);
    OBR.notification.show(`${label} failed. Check the extension console.`, "WARNING");
  }
}

async function createContextMenu(
  menu: Parameters<typeof OBR.contextMenu.create>[0]
): Promise<void> {
  try {
    await OBR.contextMenu.create(menu);
    console.info("Context menu registered", menu.id);
  } catch (error) {
    // Keep a single failed menu from preventing the remaining tools from loading.
    console.error("Context menu registration failed", menu.id, error);
  }
}

export async function registerContextMenu(): Promise<void> {
  // Context-menu registrations can outlive a background reload. Remove every
  // menu owned by this extension before recreating it, otherwise a duplicate
  // ID can reject registration and prevent all later menus (including Stage 4).
  const menuIds = [
    CONTEXT_MENU_ID,
    `${CONTEXT_MENU_ID}/manage-conditions`,
    `${CONTEXT_MENU_ID}/manage-combat-stats`,
    `${CONTEXT_MENU_ID}/hp-display-prototype`,
    `${CONTEXT_MENU_ID}/hp-attachment-diagnostic`,
    `${CONTEXT_MENU_ID}/hp-horizontal-attachment-diagnostic`,
    `${CONTEXT_MENU_ID}/hp-layout-prototype`,
    `${CONTEXT_MENU_ID}/remove-hp-display-prototype`,
    `${CONTEXT_MENU_ID}/worldspace-prototype`,
    `${CONTEXT_MENU_ID}/hp-label-stage1-prototype`,
    `${CONTEXT_MENU_ID}/hp-label-stage2-prototype`,
    `${CONTEXT_MENU_ID}/hp-label-stage3-prototype`
  ];
  for (const id of menuIds) {
    try {
      await OBR.contextMenu.remove(id);
    } catch (error) {
      // A menu that does not exist yet is expected on first installation.
      console.debug("Context menu cleanup skipped", id, error);
    }
  }

  console.info("Registering Combat Turn Indicator context menus", menuIds);
  await createContextMenu({
    id: CONTEXT_MENU_ID,
    icons: [
      {
        icon: assetUrl("icons/your-turn.svg"),
        label: "Your Turn",
        filter: {
          min: 1, max: 1, permissions: ["UPDATE"],
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: ["metadata", ITEM_ACTIVE_KEY], value: true, operator: "!=" }
          ]
        }
      },
      {
        icon: assetUrl("icons/end-turn.svg"),
        label: "End Turn",
        filter: {
          min: 1, max: 1, permissions: ["UPDATE"],
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: ["metadata", ITEM_ACTIVE_KEY], value: true }
          ]
        }
      }
    ],
    async onClick(context) {
      if (context.items.length !== 1) return;
      const item = context.items[0];
      if (item.layer !== "CHARACTER") return;
      if (item.metadata?.[ITEM_ACTIVE_KEY] === true) await endTurn(item.id);
      else await activateTurn(item);
    }
  });

  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/manage-conditions`,
    icons: [{
      icon: assetUrl("icons/conditions.svg"),
      label: "Manage Conditions",
      filter: { min: 1, max: 1, every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      if (context.items.length !== 1) return;
      const item = context.items[0];
      if (item.layer !== "CHARACTER") return;
      await OBR.modal.open({
        id: CONDITION_MODAL_ID,
        url: `${assetUrl("conditions.html")}?itemId=${encodeURIComponent(item.id)}`,
        width: 540,
        height: 720
      });
    }
  });


  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/manage-combat-stats`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Manage Combat Stats",
      filter: { min: 1, max: 1, roles: ["GM"] }
    }],
    embed: {
      url: assetUrl("combat-stats.html"),
      height: 260
    }
  });

  // Isolated HP display prototype: manual context-menu action only.
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/hp-display-prototype`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Display Prototype",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "HP Display Prototype", showHpDisplayPrototype);
    }
  });

  // Stage 2: verify native Owlbear attachment behavior independently.
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/hp-attachment-diagnostic`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Attachment (Stage 2)",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "Stage 2", showHpAttachmentDiagnostic);
    }
  });

  // Stage 3: keep position and scale attachment, but disable inherited rotation.
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/hp-horizontal-attachment-diagnostic`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Horizontal Attachment (Stage 3)",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "Stage 3", showHpHorizontalAttachmentDiagnostic);
    }
  });

  // Label Stage 1: isolated SDK-default Label test; does not touch production HP bars.
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/hp-label-stage1-prototype`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Label Prototype (Stage 1)",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "HP Label Stage 1", showHpLabelStage1Prototype);
    }
  });

  // Label Stage 2: explicit dimensions only; production HP bars remain untouched.
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/hp-label-stage2-prototype`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Label Prototype (Stage 2)",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "HP Label Stage 2", showHpLabelStage2Prototype);
    }
  });

  // Label Stage 3: Token-relative dimensions and native Token scale attachment.
  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/hp-label-stage3-prototype`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Label Prototype (Stage 3)",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "HP Label Stage 3", showHpLabelStage3Prototype);
    }
  });

  // Stage 4: full HP layout prototype using verified horizontal attachment.
  await createContextMenu({
    id: CONTEXT_MENU_ID + "/hp-layout-prototype",
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test HP Layout Prototype (Stage 4)",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    embed: {
      url: assetUrl("hp-prototype.html"),
      height: 160
    }
  });

  await createContextMenu({
    id: `${CONTEXT_MENU_ID}/remove-hp-display-prototype`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Remove HP Display Prototype",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      await runPrototypeAction(context, "Remove HP Prototype", removeHpDisplayPrototype);
    }
  });
}
