import OBR from "@owlbear-rodeo/sdk";
import type {Image, Item} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const markerPrefix = "active-turn-corner-";
const markerId = (tokenId: string) => `${markerPrefix}${tokenId}`;

async function getMarkers(tokenId: string): Promise<Item[]> {
  // Fetch only this token's attachments instead of scanning every scene item.
  const attachments = await OBR.scene.items.getItemAttachments([tokenId]);
  return attachments.filter(
    (item) =>
      item.metadata?.[ACTIVE_TURN_MARKER_KEY] === true ||
      item.id.startsWith(markerPrefix),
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
  const [items, existing] = await Promise.all([
    OBR.scene.items.getItems([tokenId]),
    getMarkers(tokenId),
  ]);
  const token = items[0];
  if (!token) return;
  const primary = existing.find((item) => item.id === markerId(tokenId)) as Image | undefined;

  // Calculate the token's unscaled image dimensions. The attachment should
  // inherit the parent's SCALE so it continues matching if the token is resized.
  const tokenImage = token as Partial<Image>;
  const dpi = tokenImage.grid?.dpi;
  const imageWidth = tokenImage.image?.width;
  const imageHeight = tokenImage.image?.height;
  const hasImageDimensions =
    typeof dpi === "number" && dpi > 0 &&
    typeof imageWidth === "number" && imageWidth > 0 &&
    typeof imageHeight === "number" && imageHeight > 0;

  // Most Owlbear character tokens have image dimensions, so avoid the
  // additional bounds request on the normal path.
  const bounds = hasImageDimensions
    ? undefined
    : await OBR.scene.items.getItemBounds([tokenId]);
  if (!hasImageDimensions && !bounds) return;

  const baseWidth = hasImageDimensions
    ? imageWidth! / dpi!
    : bounds!.width / Math.max(Math.abs(token.scale.x), 0.0001);
  const baseHeight = hasImageDimensions
    ? imageHeight! / dpi!
    : bounds!.height / Math.max(Math.abs(token.scale.y), 0.0001);
  const maxDimension = Math.max(baseWidth, baseHeight);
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
      x: baseWidth / maxDimension,
      y: baseHeight / maxDimension,
    },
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
      // The image origin must be its center to align with token.position.
      // A zero offset anchors the SVG's top-left corner at the token center.
      offset: {x: 500, y: 500},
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
