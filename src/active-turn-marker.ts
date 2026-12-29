import OBR from "@owlbear-rodeo/sdk";
import type {Image, Item} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const markerPrefix = "active-turn-corner-";
const markerId = (tokenId: string) => `${markerPrefix}${tokenId}`;

async function getMarkers(tokenId: string): Promise<Item[]> {
  // Search the complete scene, not only the attachment API. This also finds
  // legacy marker pieces that older builds may leave behind.
  const sceneItems = await OBR.scene.items.getItems();
  return sceneItems.filter(
    (item) =>
      (item as Item & { attachedTo?: string }).attachedTo === tokenId &&
      (item.metadata?.[ACTIVE_TURN_MARKER_KEY] === true ||
        item.id.startsWith(markerPrefix)),
  );
}

async function removeMarker(tokenId: string) {
  try {
    const markers = await getMarkers(tokenId);
    if (markers.length) {
      await OBR.scene.items.deleteItems(markers.map((item) => item.id));
    }
  } catch (error) {
    console.warn("Could not remove Active Turn marker", error);
  }
}

/**
 * One transparent SVG image contains all four rounded corner brackets.
 * This keeps the marker to a single scene attachment instead of many shapes.
 */
async function drawMarker(tokenId: string) {
  const [items, bounds] = await Promise.all([
    OBR.scene.items.getItems([tokenId]),
    OBR.scene.items.getItemBounds([tokenId]),
  ]);
  const token = items[0];
  if (!token) return;

  const existing = await getMarkers(tokenId);
  const primary = existing.find((item) => item.id === markerId(tokenId)) as Image | undefined;

  // Calculate the token's final world-space dimensions. Attachments normally
  // inherit SCALE from their parent; we disable that behavior below so the
  // dimensions are applied exactly once, including for resized tokens.
  const tokenImage = token as Partial<Image>;
  const dpi = tokenImage.grid?.dpi;
  const imageWidth = tokenImage.image?.width;
  const imageHeight = tokenImage.image?.height;
  const hasImageDimensions =
    typeof dpi === "number" && dpi > 0 &&
    typeof imageWidth === "number" && imageWidth > 0 &&
    typeof imageHeight === "number" && imageHeight > 0;

  const worldWidth = hasImageDimensions
    ? (imageWidth! / dpi!) * Math.abs(token.scale.x)
    : bounds.width;
  const worldHeight = hasImageDimensions
    ? (imageHeight! / dpi!) * Math.abs(token.scale.y)
    : bounds.height;
  const maxDimension = Math.max(worldWidth, worldHeight);
  if (!maxDimension) return;

  const marker: Image = {
    id: markerId(tokenId),
    name: "Active Turn Corner Brackets",
    type: "IMAGE",
    visible: true,
    locked: true,
    createdUserId: OBR.player.id,
    lastModified: new Date().toISOString(),
    lastModifiedUserId: OBR.player.id,
    zIndex: token.zIndex + 10,
    disableAutoZIndex: true,
    // Zero offset from the parent keeps the marker centered as the token moves.
    position: token.position,
    rotation: 0,
    scale: {
      x: worldWidth / maxDimension,
      y: worldHeight / maxDimension,
    },
    // The size above is already in world units; don't inherit parent scaling.
    disableAttachmentBehavior: ["SCALE"],
    metadata: {[ACTIVE_TURN_MARKER_KEY]: true, tokenId},
    layer: "ATTACHMENT",
    attachedTo: tokenId,
    disableHit: true,
    image: {
      url: new URL("active-turn-corner.svg", window.location.href).toString(),
      width: 1000,
      height: 1000,
      mime: "image/svg+xml",
    },
    grid: {
      offset: {x: 0, y: 0},
      dpi: 1000 / maxDimension,
    },
    text: {
      richText: [{type: "paragraph", children: [{text: ""}]}],
      plainText: "",
      style: {
        fillColor: "#FFFFFF",
        fillOpacity: 0,
        strokeColor: "#FFFFFF",
        strokeOpacity: 0,
        strokeWidth: 0,
        textAlign: "CENTER",
        textAlignVertical: "MIDDLE",
        fontFamily: "Roboto",
        fontSize: 1,
        fontWeight: 400,
        lineHeight: 1,
        padding: 0,
      },
      type: "PLAIN",
      width: "AUTO",
      height: "AUTO",
    },
    textItemType: "LABEL",
  };

  if (primary) {
    await OBR.scene.items.updateItems([primary], (drafts) => {
      Object.assign(drafts[0], marker);
    });
  } else {
    await OBR.scene.items.addItems([marker]);
  }

  // Clean up the previous multi-piece implementation and leave exactly one item.
  const obsolete = existing.filter((item) => item.id !== marker.id);
  if (obsolete.length) {
    await OBR.scene.items.deleteItems(obsolete.map((item) => item.id));
  }
}

let syncQueue: Promise<void> = Promise.resolve();

/** Only the player who starts the turn creates the shared marker. */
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
