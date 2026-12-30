import OBR from "@owlbear-rodeo/sdk";
import {
  CONDITIONS_KEY,
  TURN_METADATA_KEY,
  COMBAT_SCENE_ID_KEY,
  PLAYER_HP_BAR_VISIBILITY_KEY,
  PLAYER_HP_BAR_DATA_KEY,
  isActiveTurn,
  type PlayerCondition
} from "./constants";
import { getTokenDisplayName } from "./token-name";
import { readCombatStats, getPlayerHpBarPercent } from "./combat-stats";
import "./overlay.css";

const root = document.querySelector<HTMLElement>("#turn-overlay")!;
const image = document.querySelector<HTMLImageElement>("#character-image")!;
const name = document.querySelector<HTMLElement>("#character-name")!;
const conditions = document.querySelector<HTMLElement>("#turn-conditions")!;
const badges = document.querySelector<HTMLElement>("#combat-badges")!;
const hpPanel = document.querySelector<HTMLElement>("#combat-hp")!;
const hpValue = document.querySelector<HTMLElement>("#hp-value")!;
const hpFill = document.querySelector<HTMLElement>("#hp-fill")!;
const OVERLAY_CHANNEL = "combat-turn-indicator/turn-overlay";

function renderConditions(value: unknown) {
  const list = Array.isArray(value) ? value as PlayerCondition[] : [];
  conditions.replaceChildren();
  if (!list.length) { conditions.classList.add("is-hidden"); return; }
  for (const condition of list) {
    const chip = document.createElement("span");
    chip.className = "turn-condition";
    chip.style.setProperty("--condition-color", condition.color || "#8b9bb0");
    const symbol = document.createElement("span");
    symbol.className = "turn-condition-icon";
    symbol.textContent = condition.icon || "✦";
    const label = document.createElement("span");
    label.textContent = condition.name;
    chip.append(symbol, label);
    conditions.append(chip);
  }
  conditions.classList.remove("is-hidden");
}

function clearCombatStats() {
  badges.replaceChildren();
  badges.classList.add("is-hidden");
  hpPanel.classList.add("is-hidden");
  hpValue.textContent = "";
  hpFill.style.width = "0%";
}

function addBadge(label: string, kind: string) {
  const badge = document.createElement("span");
  badge.className = "combat-badge " + kind;
  badge.textContent = label;
  badges.append(badge);
  badges.classList.remove("is-hidden");
}

let currentTokenId: string | null = null;
let currentFallback = "Unknown Character";
let refreshVersion = 0;
let statsRefreshVersion = 0;

async function renderCombatStats(tokenId: string) {
  const version = ++statsRefreshVersion;
  clearCombatStats();
  try {
    const [role, metadata] = await Promise.all([
      OBR.player.getRole(),
      OBR.scene.getMetadata()
    ]);
    if (version !== statsRefreshVersion || tokenId !== currentTokenId) return;

    const visibleToPlayers = metadata[PLAYER_HP_BAR_VISIBILITY_KEY] === true;
    if (role === "GM") {
      const sceneId = metadata[COMBAT_SCENE_ID_KEY];
      if (typeof sceneId !== "string" || !OBR.room.id) return;
      const stats = readCombatStats(window.localStorage, {
        roomId: OBR.room.id,
        sceneId,
        tokenId
      });
      if (!stats) return;
      if (stats.hp) {
        addBadge("HP " + stats.hp.current + "/" + stats.hp.maximum, "hp-badge");
        if (stats.hp.temporary > 0) addBadge("THP " + stats.hp.temporary, "temp-badge");
        hpValue.textContent = "HP";
        const percent = getPlayerHpBarPercent(stats);
        hpFill.style.width = (percent ?? 0) + "%";
        hpPanel.classList.remove("is-hidden");
      }
      if (stats.ac !== null) addBadge("AC " + stats.ac, "ac-badge");
      return;
    }

    if (!visibleToPlayers) return;
    const raw = metadata[PLAYER_HP_BAR_DATA_KEY];
    const map = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
    const hp = map[tokenId] as { current?: unknown; maximum?: unknown } | undefined;
    if (!hp || typeof hp.current !== "number" || !Number.isFinite(hp.current) ||
        typeof hp.maximum !== "number" || !Number.isFinite(hp.maximum) || hp.maximum <= 0) return;
    const percent = Math.max(0, Math.min(100, hp.current / hp.maximum * 100));
    hpValue.textContent = "HP " + hp.current + "/" + hp.maximum;
    hpFill.style.width = percent + "%";
    hpPanel.classList.remove("is-hidden");
  } catch (error) {
    console.warn("Could not render combat stats in Your Turn card", error);
    clearCombatStats();
  }
}

async function focusCurrentToken() {
  const tokenId = currentTokenId;
  if (!tokenId) return;
  try {
    const items = await OBR.scene.items.getItems([tokenId]);
    if (!items.length) return;
    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    const scale = await OBR.viewport.getScale();
    const viewportWidth = await OBR.viewport.getWidth();
    const viewportHeight = await OBR.viewport.getHeight();
    const width = viewportWidth / scale, height = viewportHeight / scale;
    const center = bounds.center;
    await OBR.viewport.animateToBounds({
      min: { x: center.x - width / 2, y: center.y - height / 2 },
      max: { x: center.x + width / 2, y: center.y + height / 2 },
      width, height, center
    });
  } catch (error) { console.warn("Could not focus the turn token", error); }
}

function paintSnapshot(displayName: string, imageUrl: string | null) {
  name.textContent = displayName || "Unknown Character";
  if (imageUrl) { image.src = imageUrl; image.classList.remove("is-hidden"); }
  else { image.removeAttribute("src"); image.classList.add("is-hidden"); }
  root.classList.remove("is-hidden");
}

async function refreshToken(tokenId: string, fallback: string, version: number) {
  try {
    const items = await OBR.scene.items.getItems([tokenId]);
    if (version !== refreshVersion) return;
    const token = items[0];
    if (token) {
      name.textContent = getTokenDisplayName(token, fallback);
      renderConditions(token.metadata?.[CONDITIONS_KEY]);
      void renderCombatStats(tokenId);
    }
  } catch (error) { console.warn("Could not refresh Your Turn card", error); }
}

function showTurn(turn: { tokenId: string; name: string; imageUrl?: string }) {
  currentTokenId = turn.tokenId;
  currentFallback = turn.name || "Unknown Character";
  const version = ++refreshVersion;
  renderConditions([]);
  clearCombatStats();
  paintSnapshot(currentFallback, turn.imageUrl || null);
  void refreshToken(currentTokenId, currentFallback, version);
}

image.title = "Focus this character on the scene";
image.setAttribute("role", "button");
image.setAttribute("tabindex", "0");
image.setAttribute("aria-label", "Focus this character token on the scene");
image.addEventListener("click", () => void focusCurrentToken());
image.addEventListener("keydown", event => {
  if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void focusCurrentToken(); }
});

OBR.onReady(async () => {
  OBR.scene.onMetadataChange(meta => {
    const turn = meta[TURN_METADATA_KEY];
    if (isActiveTurn(turn)) {
      showTurn(turn);
      void renderCombatStats(turn.tokenId);
    } else {
      refreshVersion++;
      statsRefreshVersion++;
      currentTokenId = null;
      clearCombatStats();
      root.classList.add("is-hidden");
    }
  });
  OBR.broadcast.onMessage(OVERLAY_CHANNEL, event => {
    const message = event.data as { type?: string; turn?: { tokenId: string; name: string; imageUrl?: string } };
    if (message.type === "HIDE") {
      refreshVersion++;
      statsRefreshVersion++;
      currentTokenId = null;
      clearCombatStats();
      root.classList.add("is-hidden");
    } else if (message.type === "SHOW" && message.turn) showTurn(message.turn);
  });
  OBR.scene.items.onChange(items => {
    const tokenId = currentTokenId;
    if (!tokenId) return;
    const item = items.find(candidate => candidate.id === tokenId);
    if (item) {
      name.textContent = getTokenDisplayName(item, currentFallback);
      renderConditions(item.metadata?.[CONDITIONS_KEY]);
      void renderCombatStats(tokenId);
    }
  });
  window.addEventListener("storage", () => {
    if (currentTokenId) void renderCombatStats(currentTokenId);
  });

  try {
    const metadata = await OBR.scene.getMetadata();
    const turn = metadata[TURN_METADATA_KEY];
    if (isActiveTurn(turn)) showTurn(turn);
  } catch (error) { console.warn("Could not restore the active turn in Your Turn card", error); }
  void OBR.broadcast.sendMessage(OVERLAY_CHANNEL, { type: "READY" }, { destination: "LOCAL" });
  const params = new URLSearchParams(window.location.search);
  const initialTokenId = params.get("tokenId");
  if (initialTokenId) {
    showTurn({
      tokenId: initialTokenId,
      name: params.get("name") || "Unknown Character",
      imageUrl: params.get("imageUrl") || undefined
    });
  }
});
