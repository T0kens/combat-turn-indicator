import OBR from "@owlbear-rodeo/sdk";
import {TURN_METADATA_KEY,isActiveTurn,type ActiveTurn,ITEM_ACTIVE_KEY} from "./constants";
import {registerContextMenu} from "./context-menu";
import {clearTurnIfTokenWasDeleted} from "./turn-state";
import {syncActiveTurnMarker} from "./active-turn-marker";
import {openTurnOverlay,closeTurnOverlay,resetTurnOverlayState} from "./turn-overlay";

let offMeta:(()=>void)|undefined;
let offItems:(()=>void)|undefined;
let activeTurn:ActiveTurn|null=null;

async function syncOverlay(meta?:Record<string,unknown>){
 const m=meta??await OBR.scene.getMetadata();
 const turn=m[TURN_METADATA_KEY];
 if(isActiveTurn(turn))await openTurnOverlay(turn);
 else await closeTurnOverlay();
}

async function syncTokenFlags(previous:ActiveTurn|null,next:ActiveTurn|null){
 if(!next||next.updatedBy!==OBR.player.id)return;
 const ids=[...new Set([previous?.tokenId,next.tokenId].filter((id):id is string=>!!id))];
 void OBR.scene.items.updateItems(ids,drafts=>{
  for(const draft of drafts){
   draft.metadata??={};
   if(draft.id===next.tokenId)draft.metadata[ITEM_ACTIVE_KEY]=true;
   else delete draft.metadata[ITEM_ACTIVE_KEY];
  }
 }).catch(error=>console.warn("Could not synchronize turn token flags",error));
}

async function sceneReady(ready:boolean){
 offMeta?.();offItems?.();offMeta=undefined;offItems=undefined;
 if(!ready){
  activeTurn=null;
  resetTurnOverlayState();
  return;
 }
 const meta=await OBR.scene.getMetadata();
 activeTurn=isActiveTurn(meta[TURN_METADATA_KEY])?meta[TURN_METADATA_KEY] as ActiveTurn:null;
 await syncOverlay(meta);
 await syncActiveTurnMarker(null,activeTurn);
 offMeta=OBR.scene.onMetadataChange(next=>{
  const nextTurn=isActiveTurn(next[TURN_METADATA_KEY])?next[TURN_METADATA_KEY] as ActiveTurn:null;
  const previousTurn=activeTurn;
  activeTurn=nextTurn;
  // The initiating client starts the new marker optimistically. The shared
  // metadata event also removes the previous marker; duplicate draws are deduped.
  void syncActiveTurnMarker(previousTurn,nextTurn);
  void syncTokenFlags(previousTurn,nextTurn);
  void syncOverlay(next);
 });
 offItems=OBR.scene.items.onChange(items=>void clearTurnIfTokenWasDeleted(items));
}

OBR.onReady(async()=>{
 await registerContextMenu();
 OBR.scene.onReadyChange(ready=>void sceneReady(ready));
 if(await OBR.scene.isReady())await sceneReady(true);
});
