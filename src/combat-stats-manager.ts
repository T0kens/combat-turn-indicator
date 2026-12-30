import OBR from "@owlbear-rodeo/sdk";
import { applyHpAdjustment, getBrowserLocalStorage, readCombatStats, type CombatStats } from "./combat-stats";
import {
  getCombatStatsScope,
  getPlayerHpBarSetting,
  getPlayerCombatStatsEditSetting,
  setPlayerCombatStatsEditSetting,
  getSharedCombatStatsMap,
  migrateGmLocalCombatStatsToShared,
  saveSharedCombatStats,
  setPlayerHpBarSetting
} from "./combat-runtime";
import "./combat-manager.css";

const status = document.getElementById("status") as HTMLElement;
const nameEl = document.getElementById("token-name") as HTMLElement;
const current = document.getElementById("hp-current") as HTMLInputElement;
const maximum = document.getElementById("hp-maximum") as HTMLInputElement;
const temporary = document.getElementById("hp-temporary") as HTMLInputElement;
const ac = document.getElementById("ac") as HTMLInputElement;
const height = document.getElementById("height") as HTMLInputElement;
const showHpBar = document.getElementById("show-hp-bar") as HTMLInputElement;
const allowPlayerEdit = document.getElementById("allow-player-edit") as HTMLInputElement;
const hpAdjustment = document.getElementById("hp-adjustment") as HTMLInputElement;
const adjustmentButton = document.getElementById("apply-adjustment") as HTMLButtonElement;

let tokenId: string | null = null;
let isGm = false;
let saving = Promise.resolve();

function numberOrNull(input: HTMLInputElement): number | null {
  if (input.value.trim() === "") return null;
  const value = Number(input.value);
  return Number.isFinite(value) ? value : NaN;
}
function setStatus(message: string, error = false) {
  status.textContent = message;
  status.style.color = error ? "#ff9b9b" : "#9aafc1";
}
function populate(stats: CombatStats | undefined) {
  current.value = ""; maximum.value = ""; temporary.value = ""; ac.value = ""; height.value = "";
  if (stats?.hp) {
    current.value = String(stats.hp.current);
    maximum.value = String(stats.hp.maximum);
    if (stats.hp.temporary > 0) temporary.value = String(stats.hp.temporary);
  }
  if (stats?.ac !== null && stats?.ac !== undefined) ac.value = String(stats.ac);
  if (stats?.height !== null && stats?.height !== undefined) height.value = String(stats.height);
}
async function saveStats() {
  if (!tokenId) return;
  if (!isGm && !(await getPlayerCombatStatsEditSetting())) { setStatus("Editing disabled by GM", true); return; }
  const hpCurrent = numberOrNull(current);
  const hpMaximum = numberOrNull(maximum);
  const hpTemporary = numberOrNull(temporary) ?? 0;
  const armorClass = numberOrNull(ac);
  const tokenHeight = numberOrNull(height);
  const hasAnyHp = hpCurrent !== null || hpMaximum !== null || hpTemporary > 0;
  if (hasAnyHp && (hpCurrent === null || hpMaximum === null || !Number.isFinite(hpCurrent) || !Number.isFinite(hpMaximum) || !Number.isFinite(hpTemporary) || hpCurrent < 0 || hpMaximum <= 0 || hpTemporary < 0)) {
    setStatus("Check HP values", true); return;
  }
  if (armorClass !== null && (!Number.isFinite(armorClass) || armorClass < 0)) { setStatus("AC must be zero or greater, or blank", true); return; }
  if (tokenHeight !== null && (!Number.isFinite(tokenHeight) || tokenHeight <= 0)) { setStatus("Height must be greater than zero feet, or blank", true); return; }
  const stats: CombatStats = { hp: hasAnyHp ? { current: hpCurrent as number, maximum: hpMaximum as number, temporary: hpTemporary } : null, ac: armorClass, height: tokenHeight };
  saving = saving.then(async () => {
    await saveSharedCombatStats(tokenId as string, stats);
    window.dispatchEvent(new CustomEvent("combat-turn-indicator:stats-updated", { detail: { tokenId } }));
    setStatus("Saved");
  }).catch(error => setStatus(error instanceof Error ? error.message : "Could not save stats", true));
  await saving;
}
async function applyAdjustment() {
  if (!tokenId) return;
  const raw = hpAdjustment.value.trim();
  if (!/^\+?\d+(?:\.\d+)?$|^-\d+(?:\.\d+)?$/.test(raw) || Number(raw) === 0) { setStatus("Enter a non-zero number (12 for damage, +12 for healing)", true); return; }
  const amount = raw.startsWith("+") || raw.startsWith("-") ? Number(raw) : -Number(raw);
  const hpCurrent = numberOrNull(current);
  const hpMaximum = numberOrNull(maximum);
  const hpTemporary = numberOrNull(temporary) ?? 0;
  if (hpCurrent === null || hpMaximum === null || !Number.isFinite(hpCurrent) || !Number.isFinite(hpMaximum) || hpMaximum <= 0 || hpTemporary < 0) {
    setStatus("Set valid HP and Max HP first", true); return;
  }
  const nextHp = applyHpAdjustment({ current: hpCurrent, maximum: hpMaximum, temporary: hpTemporary }, amount);
  current.value = String(nextHp.current);
  temporary.value = nextHp.temporary > 0 ? String(nextHp.temporary) : "";
  hpAdjustment.value = "";
  await saveStats();
}
async function init() {
  await OBR.onReady(async () => {
    isGm = await OBR.player.getRole() === "GM";
    const requestedItemId = new URLSearchParams(window.location.search).get("itemId");
    const selection = await OBR.player.getSelection();
    const targetIds = requestedItemId ? [requestedItemId] : selection;
    if (!targetIds?.length) { setStatus("Select one token", true); return; }
    const selectedItems = await OBR.scene.items.getItems(targetIds);
    const token = selectedItems.find(item => item.layer !== "ATTACHMENT");
    if (!token) { setStatus("Select a token", true); return; }
    tokenId = token.id;
    nameEl.textContent = token.name || "Unnamed Token";
    try {
      if (isGm) await migrateGmLocalCombatStatsToShared();
      const shared = await getSharedCombatStatsMap();
      let saved: CombatStats | undefined = shared[token.id];
      // One-time migration for existing GM-local records from earlier versions.
      if (!saved && isGm) {
        const scope = await getCombatStatsScope(token.id);
        saved = readCombatStats(getBrowserLocalStorage(), scope) ?? undefined;
        if (saved) await saveSharedCombatStats(token.id, saved);
      }
      populate(saved);
      const visibility = await getPlayerHpBarSetting();
      if (isGm) {
        showHpBar.checked = visibility ?? true;
        if (visibility === null) await setPlayerHpBarSetting(true);
        const permission = await getPlayerCombatStatsEditSetting();
        allowPlayerEdit.checked = permission;
        allowPlayerEdit.addEventListener("change", async () => {
          allowPlayerEdit.disabled = true;
          try { await setPlayerCombatStatsEditSetting(allowPlayerEdit.checked); setStatus(allowPlayerEdit.checked ? "Player editing enabled" : "Player editing disabled"); }
          catch (error) { allowPlayerEdit.checked = !allowPlayerEdit.checked; setStatus(error instanceof Error ? error.message : "Could not update permission", true); }
          finally { allowPlayerEdit.disabled = false; }
        });
      } else {
        showHpBar.closest("label")?.setAttribute("hidden", "true");
        allowPlayerEdit.closest("label")?.setAttribute("hidden", "true");
        const allowed = await getPlayerCombatStatsEditSetting();
        if (!allowed) { setStatus("Editing disabled by GM"); document.querySelectorAll("#hp-current,#hp-maximum,#hp-temporary,#ac,#height,#hp-adjustment,#apply-adjustment").forEach(node => (node as HTMLInputElement).disabled = true); }
      }
      setStatus(isGm ? "GM · Auto-save" : "Player editing");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Could not load stats", true); return; }

    let timeout = 0;
    const scheduleSave = () => { window.clearTimeout(timeout); timeout = window.setTimeout(() => void saveStats(), 220); };
    [current, maximum, temporary, ac, height].forEach(input => { input.addEventListener("input", scheduleSave); input.addEventListener("change", () => void saveStats()); });
    showHpBar.addEventListener("change", async () => {
      showHpBar.disabled = true;
      try { await setPlayerHpBarSetting(showHpBar.checked); setStatus(showHpBar.checked ? "Players see HP bar" : "HP bar hidden from players"); }
      catch (error) { showHpBar.checked = !showHpBar.checked; setStatus(error instanceof Error ? error.message : "Could not save visibility", true); }
      finally { showHpBar.disabled = false; }
    });
    adjustmentButton.addEventListener("click", () => void applyAdjustment());
    hpAdjustment.addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); void applyAdjustment(); } });
    OBR.scene.items.onChange(items => { const selected = items.find(item => item.id === tokenId); if (selected && selected.name !== nameEl.textContent) nameEl.textContent = selected.name || "Unnamed Token"; });
  });
}
void init();
