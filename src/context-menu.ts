import OBR from "@owlbear-rodeo/sdk";
import { CONTEXT_MENU_ID, ITEM_ACTIVE_KEY, CONDITION_MODAL_ID } from "./constants";
import { activateTurn, endTurn } from "./turn-state";
import { toggleWorldSpacePrototype } from "./worldspace-prototype";

const assetUrl = (path: string) => new URL(path, window.location.href).toString();

export async function registerContextMenu(): Promise<void> {
  await OBR.contextMenu.create({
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

  await OBR.contextMenu.create({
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

  await OBR.contextMenu.create({
    id: `${CONTEXT_MENU_ID}/worldspace-prototype`,
    icons: [{
      icon: assetUrl("icons/combat-stats.svg"),
      label: "Test Token-Scaled Stats",
      filter: { min: 1, max: 1, roles: ["GM"], every: [{ key: "layer", value: "CHARACTER" }] }
    }],
    async onClick(context) {
      if (context.items.length !== 1) return;
      await toggleWorldSpacePrototype(context.items[0]);
    }
  });

  await OBR.contextMenu.create({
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
}
