import OBR from "@owlbear-rodeo/sdk";
import {
  getBrowserLocalStorage,
  readCombatStats,
  writeCombatStats,
  type CombatStats
} from "./combat-stats";
import {
  getCombatStatsScope,
  getPlayerHpBarSetting,
  publishPlayerHpBarForToken,
  setPlayerHpBarSetting
} from "./combat-runtime";
import "./combat-manager.css";

const status = document.getElementById("status") as HTMLElement;
const nameEl = document.getElementById("token-name") as HTMLElement;
const current = document.getElementById("hp-current") as HTMLInputElement;
const maximum = document.getElementById("hp-maximum") as HTMLInputElement;
const temporary = document.getElementById("hp-temporary") as HTMLInputElement;
const ac = document.getElementById("ac") as HTMLInputElement;
const hpEnabled = document.getElementById("hp-enabled") as HTMLInputElement;
const hpPreviewValues = document.getElementById("hp-preview-values") as HTMLOutputElement;
const hpPreviewTrack = document.getElementById("hp-preview-track") as HTMLElement;
const hpPreviewFill = document.getElementById("hp-preview-fill") as HTMLElement;
const showHpBar = document.getElementById("show-hp-bar") as HTMLInputElement;

let tokenId: string | null = null;
let saving = Promise.resolve();

function numberOrNull(input: HTMLInputElement): number | null {
  if (input.value.trim() === "") return null;
  const value = Number(input.value);
  return Number.isFinite(value) ? value : NaN;
}

function setStatus(message: string, error = false) {
  status.textContent = message;
  status.style.color = error ? "#ff9b9b" : "#a8bbcb";
}

function setHpInputsEnabled() {
  current.disabled = !hpEnabled.checked;
  maximum.disabled = !hpEnabled.checked;
  temporary.disabled = !hpEnabled.checked;
  updateHpPreview();
}

function updateHpPreview() {
  const hpCurrent = numberOrNull(current);
  const hpMaximum = numberOrNull(maximum);
  const valid = hpEnabled.checked
    && hpCurrent !== null
    && hpMaximum !== null
    && Number.isFinite(hpCurrent)
    && Number.isFinite(hpMaximum)
    && hpCurrent >= 0
    && hpMaximum > 0;

  if (!valid) {
    hpPreviewValues.textContent = "— / —";
    hpPreviewFill.style.width = "0%";
    hpPreviewTrack.setAttribute("aria-valuenow", "0");
    return;
  }

  const percent = Math.max(0, Math.min(100, (hpCurrent / hpMaximum) * 100));
  hpPreviewValues.textContent = `${current.value} / ${maximum.value}`;
  hpPreviewFill.style.width = `${percent}%`;
  hpPreviewTrack.setAttribute("aria-valuenow", String(Math.round(percent)));
}

async function saveStats() {
  if (!tokenId || await OBR.player.getRole() !== "GM") return;
  const hpCurrent = numberOrNull(current);
  const hpMaximum = numberOrNull(maximum);
  const hpTemporary = numberOrNull(temporary);
  const armorClass = numberOrNull(ac);

  if (hpEnabled.checked && (
    hpCurrent === null || hpMaximum === null || hpTemporary === null ||
    !Number.isFinite(hpCurrent) || !Number.isFinite(hpMaximum) || !Number.isFinite(hpTemporary) ||
    hpCurrent < 0 || hpMaximum <= 0 || hpTemporary < 0
  )) {
    setStatus("Enter valid current, max and temp HP.", true);
    return;
  }
  if (armorClass !== null && (!Number.isFinite(armorClass) || armorClass <= 0)) {
    setStatus("AC must be positive or blank.", true);
    return;
  }

  const stats: CombatStats = {
    hp: hpEnabled.checked
      ? { current: hpCurrent as number, maximum: hpMaximum as number, temporary: hpTemporary as number }
      : null,
    ac: armorClass
  };

  saving = saving.then(async () => {
    const scope = await getCombatStatsScope(tokenId as string);
    writeCombatStats(getBrowserLocalStorage(), scope, stats);
    await publishPlayerHpBarForToken(tokenId as string);
    window.dispatchEvent(new CustomEvent("combat-turn-indicator:stats-updated", { detail: { tokenId } }));
    setStatus("Saved");
  }).catch(error => {
    setStatus(error instanceof Error ? error.message : "Could not save stats.", true);
  });
  await saving;
}

async function saveVisibility() {
  showHpBar.disabled = true;
  try {
    await setPlayerHpBarSetting(showHpBar.checked);
    setStatus(showHpBar.checked ? "Saved · Players see HP bar" : "Saved · HP bar hidden");
  } catch (error) {
    showHpBar.checked = !showHpBar.checked;
    setStatus(error instanceof Error ? error.message : "Could not save visibility.", true);
  } finally {
    showHpBar.disabled = false;
  }
}

async function init() {
  await OBR.onReady(async () => {
    if (await OBR.player.getRole() !== "GM") {
      setStatus("GM only", true);
      document.querySelectorAll("input").forEach(node => (node as HTMLInputElement).disabled = true);
      return;
    }

    const selection = await OBR.player.getSelection();
    if (!selection?.length) {
      setStatus("Select one token", true);
      return;
    }
    const selectedItems = await OBR.scene.items.getItems(selection);
    const token = selectedItems.find(item => item.layer !== "ATTACHMENT");
    if (!token) {
      setStatus("Select a token", true);
      return;
    }
    tokenId = token.id;
    nameEl.textContent = token.name || "Unnamed Token";

    try {
      const scope = await getCombatStatsScope(token.id);
      const saved = readCombatStats(getBrowserLocalStorage(), scope);
      if (saved?.hp) {
        hpEnabled.checked = true;
        current.value = String(saved.hp.current);
        maximum.value = String(saved.hp.maximum);
        temporary.value = String(saved.hp.temporary);
      } else {
        hpEnabled.checked = false;
        temporary.value = "0";
      }
      if (saved?.ac !== null && saved?.ac !== undefined) ac.value = String(saved.ac);
      setHpInputsEnabled();

      const visibility = await getPlayerHpBarSetting();
      if (visibility === null) {
        showHpBar.checked = true;
        await setPlayerHpBarSetting(true);
      } else {
        showHpBar.checked = visibility;
      }
      setStatus("Auto-saves when a value changes");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not load stats.", true);
      return;
    }

    const scheduleSave = (() => {
      let timeout = 0;
      return () => {
        window.clearTimeout(timeout);
        timeout = window.setTimeout(() => void saveStats(), 220);
      };
    })();

    [current, maximum].forEach(input => {
      input.addEventListener("input", updateHpPreview);
    });
    [current, maximum, temporary, ac].forEach(input => {
      input.addEventListener("input", scheduleSave);
      input.addEventListener("change", () => void saveStats());
    });
    hpEnabled.addEventListener("change", () => {
      setHpInputsEnabled();
      if (!hpEnabled.checked) {
        current.value = "";
        maximum.value = "";
        temporary.value = "0";
      }
      updateHpPreview();
      void saveStats();
    });
    showHpBar.addEventListener("change", () => void saveVisibility());

    OBR.scene.items.onChange(items => {
      const selected = items.find(item => item.id === tokenId);
      if (selected && selected.name !== nameEl.textContent) nameEl.textContent = selected.name || "Unnamed Token";
    });
  });
}

void init();
