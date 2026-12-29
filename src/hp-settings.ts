import OBR from "@owlbear-rodeo/sdk";
import { PLAYER_HP_BAR_VISIBILITY_KEY } from "./constants";
import { getPlayerHpBarSetting, setPlayerHpBarSetting } from "./combat-runtime";
import "./combat-manager.css";

const status = document.getElementById("status") as HTMLElement;
const toggle = document.getElementById("show-hp-bar") as HTMLInputElement;
const close = document.getElementById("close") as HTMLButtonElement;

close.addEventListener("click", () => void OBR.modal.close("com.example.combat-turn-indicator/hp-settings"));

async function init() {
  await OBR.onReady(async () => {
    if (await OBR.player.getRole() !== "GM") {
      status.textContent = "Only the GM can change this setting.";
      toggle.disabled = true;
      return;
    }
    const value = await getPlayerHpBarSetting();
    if (value === null) {
      toggle.checked = true;
      try {
        await setPlayerHpBarSetting(true);
        status.textContent = "HP bar visibility is ON by default.";
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : "Could not initialize the default setting.";
      }
    } else {
      toggle.checked = value;
      status.textContent = "This setting applies to every player in this scene.";
    }
    toggle.addEventListener("change", async () => {
      toggle.disabled = true;
      try {
        await setPlayerHpBarSetting(toggle.checked);
        status.textContent = toggle.checked
          ? "Players can now see HP bars. Exact HP numbers remain private."
          : "HP bars are hidden. Player-facing HP data has been cleared.";
      } catch (error) {
        toggle.checked = !toggle.checked;
        status.textContent = error instanceof Error ? error.message : "Could not save setting.";
      } finally {
        toggle.disabled = false;
      }
    });
    OBR.scene.onMetadataChange(metadata => {
      const value = metadata[PLAYER_HP_BAR_VISIBILITY_KEY];
      if (typeof value === "boolean" && value !== toggle.checked) toggle.checked = value;
    });
  });
}
void init();
