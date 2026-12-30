import OBR from "@owlbear-rodeo/sdk";
import { CONTEXT_MENU_ID, ITEM_ACTIVE_KEY, CONDITION_MODAL_ID } from "./constants";
import { activateTurn, endTurn } from "./turn-state";

const assetUrl = (path: string) => new URL(path, window.location.href).toString();

// Owlbear can retain a context-menu page after its menu registration is
// refreshed. A versioned URL forces the updated production modal to load.
const combatStatsUrl = new URL(assetUrl("combat-stats.html"));
combatStatsUrl.searchParams.set("v", "0.9.45");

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
  // current and retired menu ID before recreating the production menus, so old
  // prototype entries cannot remain visible after an extension update.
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

  console.info("Registering production Combat Turn Indicator context menus");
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
      filter: { min: 1, max: 1 }
    }],
    async onClick(context) {
      if (context.items.length !== 1) return;
      await OBR.modal.open({
        id: `${CONTEXT_MENU_ID}/manage-combat-stats-window`,
        url: `${combatStatsUrl.toString()}&itemId=${encodeURIComponent(context.items[0].id)}`,
        width: 560,
        height: 680
      });
    }
  });
}
