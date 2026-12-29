import OBR from "@owlbear-rodeo/sdk";
import type {Item} from "@owlbear-rodeo/sdk";
import {ITEM_ACTIVE_KEY,TURN_METADATA_KEY,type ActiveTurn,isActiveTurn} from "./constants";
import {getTokenDisplayName} from "./token-name";
import {openTurnOverlay,closeTurnOverlay} from "./turn-overlay";
import {syncActiveTurnMarker} from "./active-turn-marker";

export async function readActiveTurn():Promise<ActiveTurn|null>{
  const m=await OBR.scene.getMetadata();
  const v=m[TURN_METADATA_KEY];
  return isActiveTurn(v)?v:null;
}

export async function activateTurn(item:Item){
  const turn:ActiveTurn={
    tokenId:item.id,
    name:getTokenDisplayName(item),
    imageUrl:(item as Item&{image?:{url?:string}}).image?.url??"",
    ownerId:item.createdUserId,
    active:true,
    updatedAt:Date.now(),
    updatedBy:OBR.player.id
  };

  // Optimistic local feedback: start visual work before any shared-scene request.
  void openTurnOverlay(turn);
  void syncActiveTurnMarker(null,turn,item);

  // Publish the turn immediately. Token flags are synchronized asynchronously
  // by the background listener so they cannot delay the visual response.
  await OBR.scene.setMetadata({[TURN_METADATA_KEY]:turn});
}

export async function endTurn(id:string){
  // The context-menu filter already ensures this is the active token.
  // Close the local card immediately; publish the shared state in parallel.
  void closeTurnOverlay();
  await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});
  void OBR.scene.items.updateItems([id],drafts=>{
    for(const draft of drafts){
      draft.metadata??={};
      delete draft.metadata[ITEM_ACTIVE_KEY];
    }
  }).catch(()=>undefined);
}

export async function clearTurnIfTokenWasDeleted(items:Item[]){
  const current=await readActiveTurn();
  if(current&&!items.some(i=>i.id===current.tokenId))
    await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});
}
