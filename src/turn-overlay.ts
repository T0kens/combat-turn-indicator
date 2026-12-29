import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,type ActiveTurn} from "./constants";

/**
 * Safety hotfix: never open a modal for the Your Turn banner.
 * Owlbear's modal layer can intercept scene input even when transparent,
 * click-through is requested, or the modal is given a small size.
 */
async function closeLegacyOverlay() {
  try {
    await OBR.modal.close(OVERLAY_MODAL_ID);
  } catch {
    // It is expected that no modal exists after this hotfix.
  }
}

export async function prepareTurnOverlay() {
  await closeLegacyOverlay();
}

export async function openTurnOverlay(_turn: ActiveTurn) {
  await closeLegacyOverlay();
}

export async function closeTurnOverlay() {
  await closeLegacyOverlay();
}

export async function disposeTurnOverlay() {
  await closeLegacyOverlay();
}
