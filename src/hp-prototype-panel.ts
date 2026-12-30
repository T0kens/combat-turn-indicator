import OBR from "@owlbear-rodeo/sdk";
import { showHpLayoutPrototype } from "./hp-display-prototype";
import "./hp-prototype-panel.css";

const tokenName = document.getElementById("token-name") as HTMLElement;
const valueInput = document.getElementById("thp-value") as HTMLInputElement;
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
    setStatus("Enter a THP value, then apply it to the selected Token.");
  });

  applyButton.addEventListener("click", async () => {
    const value = Number(valueInput.value);
    if (!selectedTokenId) {
      setStatus("No Character Token is selected.", true);
      return;
    }
    if (!Number.isInteger(value) || value < 0 || value > 999) {
      setStatus("Enter a whole number from 0 to 999.", true);
      return;
    }

    applyButton.disabled = true;
    setStatus("Applying prototype…");
    try {
      const items = await OBR.scene.items.getItems([selectedTokenId]);
      const token = items.find(item => item.layer === "CHARACTER" && item.type === "IMAGE");
      if (!token) {
        setStatus("The selected Token is no longer available. Reopen this panel.", true);
        return;
      }
      await showHpLayoutPrototype(token, value);
      setStatus(`Prototype refreshed with THP ${value}. Check the number inside the green circle.`);
    } catch (error) {
      console.error("Could not apply THP prototype value", error);
      setStatus(error instanceof Error ? error.message : "Could not apply THP value.", true);
    } finally {
      applyButton.disabled = false;
    }
  });
}

void init();
