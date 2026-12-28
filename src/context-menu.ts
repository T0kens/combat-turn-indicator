import OBR from "@owlbear-rodeo/sdk";
import { CONTEXT_MENU_ID, ITEM_ACTIVE_KEY, TURN_METADATA_KEY } from "./constants";
import { activateTurn, endTurn } from "./turn-state";

export async function registerContextMenu(): Promise<void> {
  await OBR.contextMenu.create({
    id: CONTEXT_MENU_ID,
    icons: [
      {
        icon: "/icons/your-turn.svg",
        label: "Your Turn",
        filter: {
          min: 1,
          max: 1,
          permissions: ["UPDATE"],
          every: [
            { key: "layer", value: "CHARACTER" },
            { key: ["metadata", ITEM_ACTIVE_KEY], value: true, operator: "!=" }
          ]
        }
      },
      {
        icon: "/icons/end-turn.svg",
        label: "End Turn",
        filter: {
          min: 1,
          max: 1,
          permissions: ["UPDATE"],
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

      const metadata = await OBR.scene.getMetadata();
      const active = metadata[TURN_METADATA_KEY] as { tokenId?: string } | null;
      if (active?.tokenId === item.id) await endTurn(item.id);
      else await activateTurn(item);
    }
  });
}