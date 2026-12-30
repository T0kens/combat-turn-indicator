import OBR from "@owlbear-rodeo/sdk";
import {TURN_METADATA_KEY,isActiveTurn,type ActiveTurn,ITEM_ACTIVE_KEY,PLAYER_HP_BAR_VISIBILITY_KEY,PLAYER_AC_DATA_KEY} from "./constants";
import {registerContextMenu} from "./context-menu";
import {clearTurnIfTokenWasDeleted} from "./turn-state";
import {syncActiveTurnMarker} from "./active-turn-marker";
import {openTurnOverlay,closeTurnOverlay,prepareTurnOverlay,disposeTurnOverlay} from "./turn-overlay";
import {syncPlayerHpBars} from "./hp-bar-renderer";
import {setPlayerHpBarSetting} from "./combat-runtime";

let offMeta:(()=>void)|undefined;
let offItems:(()=>void)|undefined;
let activeTurn:ActiveTurn|null=null;
let hpSyncFrame=0;

// Coalesce high-frequency Token drag/resize events to one stat render per frame.
function requestHpSyncOnNextFrame(){
 if(hpSyncFrame)return;
 hpSyncFrame=window.requestAnimationFrame(()=>{
  hpSyncFrame=0;
  void syncPlayerHpBars();
 });
}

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
  void syncActiveTurnMarker(activeTurn,null);
  activeTurn=null;
  void disposeTurnOverlay();
  return;
 }
 const meta=await OBR.scene.getMetadata();
 if(await OBR.player.getRole()==="GM" && (
  typeof meta[PLAYER_HP_BAR_VISIBILITY_KEY]!=="boolean" ||
  !meta[PLAYER_AC_DATA_KEY]
  )){
  try{
   const showHp = typeof meta[PLAYER_HP_BAR_VISIBILITY_KEY]==="boolean"
    ? meta[PLAYER_HP_BAR_VISIBILITY_KEY] as boolean
    : true;
   await setPlayerHpBarSetting(showHp);
  }catch(error){console.warn("Could not initialize shared HP/AC data",error);}
 }
 activeTurn=isActiveTurn(meta[TURN_METADATA_KEY])?meta[TURN_METADATA_KEY] as ActiveTurn:null;
 void syncPlayerHpBars();
 await syncOverlay(meta);
 await syncActiveTurnMarker(null,activeTurn);
 offMeta=OBR.scene.onMetadataChange(next=>{
  const nextTurn=isActiveTurn(next[TURN_METADATA_KEY])?next[TURN_METADATA_KEY] as ActiveTurn:null;
  const previousTurn=activeTurn;
  activeTurn=nextTurn;
  // Every client draws its own local marker from the shared turn state.
  void syncActiveTurnMarker(previousTurn,nextTurn);
  void syncTokenFlags(previousTurn,nextTurn);
  void syncOverlay(next);
  void syncPlayerHpBars();
 });
 offItems=OBR.scene.items.onChange(items=>{
  void clearTurnIfTokenWasDeleted(items);
  if(activeTurn&&items.some(item=>item.id===activeTurn?.tokenId))void syncOverlay();
  requestHpSyncOnNextFrame();
 });
}

OBR.onReady(async()=>{
 window.addEventListener("storage",()=>void syncPlayerHpBars());
 await registerContextMenu();
 void prepareTurnOverlay();
 OBR.scene.onReadyChange(ready=>void sceneReady(ready));
 if(await OBR.scene.isReady())await sceneReady(true);
});
