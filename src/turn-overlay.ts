import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,type ActiveTurn} from "./constants";

const OVERLAY_CHANNEL = "combat-turn-indicator/turn-overlay";
let overlayOpen = false;
let overlayReady = false;
let pendingTurn: ActiveTurn | null = null;
let opening: Promise<void> | null = null;
let listenerRegistered = false;

function overlayUrl(turn?: ActiveTurn) {
  const url = new URL("overlay.html", window.location.href);
  if (turn) {
    url.searchParams.set("tokenId", turn.tokenId);
    url.searchParams.set("name", turn.name || "Unknown Character");
    if (turn.imageUrl) url.searchParams.set("imageUrl", turn.imageUrl);
  }
  return url.toString();
}

function sendOverlayMessage(type: "SHOW" | "HIDE", turn?: ActiveTurn) {
  void OBR.broadcast.sendMessage(
    OVERLAY_CHANNEL,
    {type, turn},
    {destination: "LOCAL"},
  ).catch(error => console.warn("Could not update Your Turn card", error));
}

function registerOverlayListener() {
  if (listenerRegistered) return;
  listenerRegistered = true;
  OBR.broadcast.onMessage(OVERLAY_CHANNEL, event => {
    const message = event.data as {type?: string};
    if (message.type !== "READY") return;
    overlayReady = true;
    if (pendingTurn) sendOverlayMessage("SHOW", pendingTurn);
    else sendOverlayMessage("HIDE");
  });
}

/** Load the card iframe before the first turn so opening it costs no click-time load. */
export async function prepareTurnOverlay() {
  registerOverlayListener();
  if (overlayOpen) return opening ?? Promise.resolve();

  overlayOpen = true;
  opening = OBR.modal.open({
    id: OVERLAY_MODAL_ID,
    url: overlayUrl(),
    // Keep the iframe tightly bounded. A full-screen modal can intercept the entire scene
    // if the host does not apply disablePointerEvents as expected.
    width: 560,
    height: 100,
    hideBackdrop: true,
    hidePaper: true,
    disablePointerEvents: true,
  }).catch(error => {
    overlayOpen = false;
    overlayReady = false;
    console.warn("Could not prepare Your Turn card", error);
  }).finally(() => {
    opening = null;
  });
  await opening;
}

export async function openTurnOverlay(turn: ActiveTurn) {
  pendingTurn = turn;
  await prepareTurnOverlay();
  if (overlayReady) sendOverlayMessage("SHOW", turn);
}

export async function closeTurnOverlay() {
  pendingTurn = null;
  if (overlayReady) sendOverlayMessage("HIDE");
}

/** Close the persistent transparent iframe only when leaving the scene. */
export async function disposeTurnOverlay() {
  pendingTurn = null;
  overlayReady = false;
  if (!overlayOpen) return;
  overlayOpen = false;
  try {
    await OBR.modal.close(OVERLAY_MODAL_ID);
  } catch (error) {
    console.warn("Could not close Your Turn card", error);
  }
}
