import OBR from "@owlbear-rodeo/sdk";
import { showHpLabelStage4Prototype } from "./hp-display-prototype";
import "./hp-prototype-panel.css";

const tokenName = document.getElementById("token-name") as HTMLElement;
const applyButton = document.getElementById("apply") as HTMLButtonElement;
const status = document.getElementById("status") as HTMLElement;

let selectedTokenId: string | null = null;

function setStatus(message: string, isError = false): void {
  status.textContent = message;
  status.style.color = isError ? "#ff9b9b" : "#9aafc1";
}

async function init(): Promise<void> {
  await OBR.onReady(async () => {
    if (await OBR.player.getRole() !== "GM") {
      setStatus("GM only.", true);
      return;
    }

    const selection = await OBR.player.getSelection();
    if (!selection || selection.length !== 1) {
      setStatus("Select exactly one Character Token.", true);
      return;
    }

    const selectedItems = await OBR.scene.items.getItems(selection);
    const token = selectedItems.find(item => item.layer === "CHARACTER" && item.type === "IMAGE");
    if (!token) {
      setStatus("Select one Character image Token.", true);
      return;
    }

    selectedTokenId = token.id;
    tokenName.textContent = token.name || "Unnamed Token";
    applyButton.disabled = false;
    setStatus("Reads the saved HP values from Manage Combat Stats. Refresh after changing HP.");
  });

  applyButton.addEventListener("click", async () => {
    if (!selectedTokenId) {
      setStatus("No Character Token is selected.", true);
      return;
    }

    applyButton.disabled = true;
    setStatus("Reading saved HP and creating the Label…");
    try {
      const items = await OBR.scene.items.getItems([selectedTokenId]);
      const token = items.find(item => item.layer === "CHARACTER" && item.type === "IMAGE");
      if (!token) {
        setStatus("The selected Token is no longer available. Reopen this panel.", true);
        return;
      }
      const added = await showHpLabelStage4Prototype(token);
      setStatus(
        added
          ? "Label refreshed from saved HP data. Check the Token."
          : "No Label created. Check the warning and confirm HP is saved in Manage Combat Stats.",
        !added
      );
    } catch (error) {
      console.error("Could not refresh HP Label prototype", error);
      setStatus(error instanceof Error ? error.message : "Could not refresh HP Label.", true);
    } finally {
      applyButton.disabled = false;
    }
  });
}

void init();
