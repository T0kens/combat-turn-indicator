import OBR from "@owlbear-rodeo/sdk";
import type {Image, Item} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const markerPrefix = "active-turn-corner-";
const markerId = (tokenId: string) => `${markerPrefix}${tokenId}`;

async function getMarkers(tokenId: string): Promise<Item[]> {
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

async function drawMarker(tokenId: string) {
  // One scene query retrieves both the token and its deterministic marker ID.
  const items = await OBR.scene.items.getItems([tokenId, markerId(tokenId)]);
  const token = items.find((item) => item.id === tokenId);
  if (!token) return;
  const primary = items.find((item) => item.id === markerId(tokenId)) as Image | undefined;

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

  if (primary) {
    await OBR.scene.items.updateItems([primary], (drafts) => {
      Object.assign(drafts[0], marker);
    });
  } else {
    await OBR.scene.items.addItems([marker]);
  }

  // Legacy marker cleanup is deliberately non-blocking; the new frame is
  // already on the token before this compatibility sweep runs.
  void getMarkers(tokenId).then(obsolete =>
    OBR.scene.items.deleteItems(obsolete.filter(item=>item.id!==marker.id).map(item=>item.id))
  ).catch(error=>console.warn("Could not clean legacy Active Turn markers",error));
}

const pendingDraws = new Map<string, Promise<void>>();
const completedDraws = new Set<string>();
function drawMarkerOnce(turn:ActiveTurn):Promise<void>{
  const key=`${turn.tokenId}:${turn.updatedAt}`;
  if(completedDraws.has(key))return Promise.resolve();
  const pending=pendingDraws.get(key);
  if(pending)return pending;
  const task=drawMarker(turn.tokenId).then(()=>{
    completedDraws.add(key);
  }).finally(()=>pendingDraws.delete(key));
  pendingDraws.set(key,task);
  return task;
}

/** Only the turn initiator mutates shared marker items; drawing is deduplicated. */
export function syncActiveTurnMarker(
  previous: ActiveTurn | null,
  next: ActiveTurn | null,
): Promise<void> {
  // The new-turn owner creates the next marker. On End Turn, any connected
  // client may remove the old marker so ending a turn from another player's
  // device cannot leave the frame behind.
  const isInitiator=next
    ? next.updatedBy===OBR.player.id
    : true;
  if(!isInitiator)return Promise.resolve();

  const tasks:Promise<unknown>[]=[];
  if(previous?.tokenId&&(!next||previous.tokenId!==next.tokenId||previous.updatedBy!==next.updatedBy)){
    tasks.push(removeMarker(previous.tokenId));
  }
  if(next)tasks.push(drawMarkerOnce(next));
  return Promise.all(tasks).then(()=>undefined);
}
