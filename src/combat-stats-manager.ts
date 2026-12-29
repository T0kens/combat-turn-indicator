import OBR from "@owlbear-rodeo/sdk";
import {
  getBrowserLocalStorage,
  readCombatStats,
  writeCombatStats,
  type CombatStats
} from "./combat-stats";
import { getCombatStatsScope, publishPlayerHpBarForToken } from "./combat-runtime";
import "./combat-manager.css";

const params = new URLSearchParams(location.search);
const tokenId = params.get("itemId");
const status = document.getElementById("status") as HTMLElement;
const close = document.getElementById("close") as HTMLButtonElement;
const nameEl = document.getElementById("token-name") as HTMLElement;
const current = document.getElementById("hp-current") as HTMLInputElement;
const maximum = document.getElementById("hp-maximum") as HTMLInputElement;
const temporary = document.getElementById("hp-temporary") as HTMLInputElement;
const ac = document.getElementById("ac") as HTMLInputElement;
const hpEnabled = document.getElementById("hp-enabled") as HTMLInputElement;

close.addEventListener("click", () => void OBR.modal.close("com.example.combat-turn-indicator/manage-hp"));

function numberOrNull(input: HTMLInputElement): number | null {
  if (input.value.trim() === "") return null;
  const value = Number(input.value);
  return Number.isFinite(value) ? value : NaN;
}

async function init() {
  if (!tokenId) { status.textContent = "No token selected."; return; }
  await OBR.onReady(async () => {
    if (await OBR.player.getRole() !== "GM") {
      status.textContent = "Only the GM can manage exact combat stats.";
      document.querySelectorAll("input,button.save").forEach(node => (node as HTMLInputElement).disabled = true);
      return;
    }
    const item = (await OBR.scene.items.getItems([tokenId]))[0];
    if (!item) { status.textContent = "Token not found in this scene."; return; }
    nameEl.textContent = item.name || "Unnamed Token";
    try {
      const scope = await getCombatStatsScope(tokenId);
      const saved = readCombatStats(getBrowserLocalStorage(), scope);
      if (saved?.hp) {
        hpEnabled.checked = true;
        current.value = String(saved.hp.current);
        maximum.value = String(saved.hp.maximum);
        temporary.value = String(saved.hp.temporary);
      }
      if (saved?.ac !== null && saved?.ac !== undefined) ac.value = String(saved.ac);
      status.textContent = "Exact values are stored only in this GM browser.";
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : "Local storage is unavailable.";
      document.querySelectorAll("input,button.save").forEach(node => (node as HTMLInputElement).disabled = true);
      return;
    }

    document.getElementById("save")?.addEventListener("click", async () => {
      const hpCurrent = numberOrNull(current);
      const hpMaximum = numberOrNull(maximum);
      const hpTemporary = numberOrNull(temporary);
      const armorClass = numberOrNull(ac);
      if (hpEnabled.checked && (
        hpCurrent === null || hpMaximum === null || hpTemporary === null ||
        !Number.isFinite(hpCurrent) || !Number.isFinite(hpMaximum) || !Number.isFinite(hpTemporary) ||
        hpCurrent < 0 || hpMaximum <= 0 || hpTemporary < 0
      )) {
        status.textContent = "Enter valid HP values. Current and Temp HP must be 0 or higher; Max HP must be above 0.";
        return;
      }
      if (armorClass !== null && (!Number.isFinite(armorClass) || armorClass <= 0)) {
        status.textContent = "AC must be a positive number or left blank.";
        return;
      }
      const stats: CombatStats = {
        hp: hpEnabled.checked
          ? { current: hpCurrent as number, maximum: hpMaximum as number, temporary: hpTemporary as number }
          : null,
        ac: armorClass
      };
      try {
        const scope = await getCombatStatsScope(tokenId);
        writeCombatStats(getBrowserLocalStorage(), scope, stats);
        await publishPlayerHpBarForToken(tokenId);
        window.dispatchEvent(new CustomEvent("combat-turn-indicator:stats-updated", { detail: { tokenId } }));
        status.textContent = "Combat stats saved in this GM browser.";
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : "Could not save combat stats.";
      }
    });
    hpEnabled.addEventListener("change", () => {
      const disabled = !hpEnabled.checked;
      current.disabled = disabled; maximum.disabled = disabled; temporary.disabled = disabled;
    });
    hpEnabled.dispatchEvent(new Event("change"));
  });
}
void init();
