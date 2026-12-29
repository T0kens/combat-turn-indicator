import OBR from "@owlbear-rodeo/sdk";
import type {Image, Item} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const markerPrefix = "active-turn-corner-";
const markerId = (tokenId: string) => `${markerPrefix}${tokenId}`;

async function removeLegacySharedMarker(tokenId: string) {
  try {
    const attachments = await OBR.scene.items.getItemAttachments([tokenId]);
    const legacy = attachments.filter(item =>
      item.metadata?.[ACTIVE_TURN_MARKER_KEY] === true ||
      item.id.startsWith(markerPrefix)
    );
    if (legacy.length) {
      await OBR.scene.items.deleteItems(legacy.map(item => item.id));
    }
  } catch (error) {
    console.warn("Could not remove legacy shared Active Turn marker", error);
  }
}

async function removeMarker(tokenId: string) {
  const id = markerId(tokenId);
  await Promise.all([
    OBR.scene.local.deleteItems([id]).catch(() => undefined),
    removeLegacySharedMarker(tokenId),
  ]);
}

async function drawMarker(tokenId: string, suppliedToken?: Item) {
  // Use the clicked Token immediately on the initiating client. Other clients
  // resolve it from the shared scene after receiving the turn metadata.
  const [tokenItems, localMarkers] = await Promise.all([
    suppliedToken
      ? Promise.resolve([suppliedToken])
      : OBR.scene.items.getItems([tokenId]),
    OBR.scene.local.getItems([markerId(tokenId)]),
  ]);
  const token = tokenItems.find(item => item.id === tokenId);
  if (!token) return;
  const primary = localMarkers.find(item => item.id === markerId(tokenId)) as Image | undefined;

  const tokenImage = token as Partial<Image>;
  const dpi = tokenImage.grid?.dpi;
  const imageWidth = tokenImage.image?.width;
  const imageHeight = tokenImage.image?.height;
  const hasImageDimensions =
    typeof dpi === "number" && dpi > 0 &&
    typeof imageWidth === "number" && imageWidth > 0 &&
    typeof imageHeight === "number" && imageHeight > 0;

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

  // Local scene items render immediately for this player without waiting for
  // a room-wide item write. Every connected player creates their own copy.
  if (primary) {
    await OBR.scene.local.updateItems([primary], drafts => {
      Object.assign(drafts[0], marker);
    }, true);
  } else {
    await OBR.scene.local.addItems([marker]);
  }

  // Remove marker objects created by versions before local rendering.
  void removeLegacySharedMarker(tokenId);
}

const pendingDraws = new Map<string, Promise<void>>();
const completedDraws = new Set<string>();

function drawMarkerOnce(turn: ActiveTurn, token?: Item): Promise<void> {
  const key = `${turn.tokenId}:${turn.updatedAt}`;
  if (completedDraws.has(key)) return Promise.resolve();
  const pending = pendingDraws.get(key);
  if (pending) return pending;
  const task = drawMarker(turn.tokenId, token)
    .then(() => { completedDraws.add(key); })
    .finally(() => pendingDraws.delete(key));
  pendingDraws.set(key, task);
  return task;
}

/** Each player renders a local marker from the same shared Active Turn state. */
export function syncActiveTurnMarker(
  previous: ActiveTurn | null,
  next: ActiveTurn | null,
  token?: Item,
): Promise<void> {
  const tasks: Promise<unknown>[] = [];
  if (previous?.tokenId && (!next || previous.tokenId !== next.tokenId)) {
    tasks.push(removeMarker(previous.tokenId));
  }
  if (next) tasks.push(drawMarkerOnce(next, token));
  return Promise.all(tasks).then(() => undefined);
}
