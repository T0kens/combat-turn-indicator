import OBR from "@owlbear-rodeo/sdk";
import type {Shape} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const BLUE = "#38BDF8";
const markerPrefix = "active-turn-corner-";

type MarkerPart = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shapeType: "RECTANGLE" | "CIRCLE";
};

function markerId(tokenId: string, index: number) {
  return `${markerPrefix}${tokenId}-${index}`;
}

async function removeMarker(tokenId: string) {
  try {
    const attachments = await OBR.scene.items.getItemAttachments([tokenId]);
    const markers = attachments.filter(
      (item) => item.metadata?.[ACTIVE_TURN_MARKER_KEY] === true,
    );
    if (markers.length) {
      await OBR.scene.items.deleteItems(markers.map((item) => item.id));
    }
  } catch (error) {
    console.warn("Could not remove Active Turn marker", error);
  }
}

/**
 * Shape.position is the CENTER of the shape.
 * Build each corner from two thin bars with circular caps so the ends look rounded.
 */
function createMarkerParts(tokenId: string, bounds: Awaited<ReturnType<typeof OBR.scene.items.getItemBounds>>): MarkerPart[] {
  const size = Math.max(1, Math.min(bounds.width, bounds.height));
  const thickness = Math.max(2.5, Math.min(5, size * 0.027));
  const gap = Math.max(1, size * 0.012);
  const length = Math.max(thickness * 3, size * 0.19);
  const left = bounds.min.x - gap;
  const right = bounds.max.x + gap;
  const top = bounds.min.y - gap;
  const bottom = bounds.max.y + gap;
  const parts: MarkerPart[] = [];
  let index = 0;

  const addBar = (x1: number, y1: number, x2: number, y2: number) => {
    const horizontal = Math.abs(x2 - x1) >= Math.abs(y2 - y1);
    const width = horizontal ? length : thickness;
    const height = horizontal ? thickness : length;
    parts.push({
      id: markerId(tokenId, index++),
      x: (x1 + x2) / 2,
      y: (y1 + y2) / 2,
      width,
      height,
      shapeType: "RECTANGLE",
    });
  };

  const addCap = (x: number, y: number) => {
    parts.push({
      id: markerId(tokenId, index++),
      x,
      y,
      width: thickness,
      height: thickness,
      shapeType: "CIRCLE",
    });
  };

  const addCorner = (x: number, y: number, dx: number, dy: number) => {
    const endX = x + dx * length;
    const endY = y + dy * length;
    addBar(x, y, endX, y);
    addBar(x, y, x, endY);
    addCap(x, y);
    addCap(endX, y);
    addCap(x, endY);
  };

  // Four rounded L-shaped brackets, each kept just outside the token bounds.
  addCorner(left, top, 1, 1);
  addCorner(right, top, -1, 1);
  addCorner(left, bottom, 1, -1);
  addCorner(right, bottom, -1, -1);

  return parts;
}

async function drawMarker(tokenId: string) {
  const [items, bounds] = await Promise.all([
    OBR.scene.items.getItems([tokenId]),
    OBR.scene.items.getItemBounds([tokenId]),
  ]);
  const token = items[0];
  if (!token) return;

  const parts = createMarkerParts(tokenId, bounds);
  const attachments = await OBR.scene.items.getItemAttachments([tokenId]);
  const existing = attachments.filter(
    (item) => item.metadata?.[ACTIVE_TURN_MARKER_KEY] === true,
  );
  const existingById = new Map(existing.map((item) => [item.id, item]));
  const wantedIds = new Set(parts.map((part) => part.id));
  const updates: Shape[] = [];
  const additions: Shape[] = [];

  for (const part of parts) {
    const old = existingById.get(part.id) as Shape | undefined;
    if (old) {
      const changed =
        Math.abs(old.position.x - part.x) > 0.25 ||
        Math.abs(old.position.y - part.y) > 0.25 ||
        Math.abs(old.width - part.width) > 0.25 ||
        Math.abs(old.height - part.height) > 0.25 ||
        old.shapeType !== part.shapeType;
      if (changed) updates.push(old);
      continue;
    }

    additions.push({
      id: part.id,
      name: "Active Turn Corner",
      type: "SHAPE",
      visible: true,
      locked: true,
      createdUserId: OBR.player.id,
      lastModified: new Date().toISOString(),
      lastModifiedUserId: OBR.player.id,
      zIndex: token.zIndex + 10,
      disableAutoZIndex: true,
      position: { x: part.x, y: part.y },
      rotation: 0,
      scale: { x: 1, y: 1 },
      metadata: { [ACTIVE_TURN_MARKER_KEY]: true, tokenId },
      layer: "ATTACHMENT",
      attachedTo: tokenId,
      disableHit: true,
      width: part.width,
      height: part.height,
      shapeType: part.shapeType,
      style: {
        fillColor: BLUE,
        fillOpacity: 0.98,
        strokeColor: BLUE,
        strokeOpacity: 0,
        strokeWidth: 0,
        strokeDash: [],
      },
    });
  }

  if (updates.length) {
    const updatesById = new Map(parts.map((part) => [part.id, part]));
    await OBR.scene.items.updateItems(updates, (drafts) => {
      for (const draft of drafts) {
        const shape = draft as unknown as Shape;
        const part = updatesById.get(shape.id);
        if (!part) continue;
        shape.position = { x: part.x, y: part.y };
        shape.width = part.width;
        shape.height = part.height;
        shape.shapeType = part.shapeType;
        shape.style.fillColor = BLUE;
        shape.style.fillOpacity = 0.98;
        shape.style.strokeOpacity = 0;
        shape.style.strokeWidth = 0;
      }
    });
  }

  // Add all missing pieces together to avoid the marker appearing in stages.
  if (additions.length) await OBR.scene.items.addItems(additions);

  const stale = existing.filter((item) => !wantedIds.has(item.id));
  if (stale.length) {
    await OBR.scene.items.deleteItems(stale.map((item) => item.id));
  }
}

let syncQueue: Promise<void> = Promise.resolve();

/**
 * Serialize local and metadata-listener updates to prevent duplicate shared markers.
 * The initiating player creates the marker; all players see the shared attachment.
 */
export function syncActiveTurnMarker(
  previous: ActiveTurn | null,
  next: ActiveTurn | null,
): Promise<void> {
  const sync = async () => {
    if (
      previous?.tokenId &&
      (!next ||
        previous.tokenId !== next.tokenId ||
        previous.updatedBy !== next.updatedBy)
    ) {
      await removeMarker(previous.tokenId);
    }
    if (!next || next.updatedBy !== OBR.player.id) return;
    await drawMarker(next.tokenId);
  };

  syncQueue = syncQueue.then(sync, sync);
  return syncQueue;
}
