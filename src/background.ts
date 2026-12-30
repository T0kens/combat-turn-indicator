import OBR from "@owlbear-rodeo/sdk";
import {TURN_METADATA_KEY,isActiveTurn,type ActiveTurn,ITEM_ACTIVE_KEY,PLAYER_HP_BAR_VISIBILITY_KEY,PLAYER_AC_DATA_KEY} from "./constants";
import {registerContextMenu} from "./context-menu";
import {clearTurnIfTokenWasDeleted} from "./turn-state";
import {syncActiveTurnMarker} from "./active-turn-marker";
import {openTurnOverlay,closeTurnOverlay,prepareTurnOverlay,disposeTurnOverlay} from "./turn-overlay";
import {syncPlayerHpBars,resetHpBarRendererCache} from "./hp-bar-renderer";
import {setPlayerHpBarSetting} from "./combat-runtime";

let offMeta:(()=>void)|undefined;
let offItems:(()=>void)|undefined;
let activeTurn:ActiveTurn|null=null;
let hpSyncFrame=0;
let latestSceneItems: import("@owlbear-rodeo/sdk").Item[] | undefined;
let sceneReadyGeneration=0;
let lastHpEventLogAt=0;
let hpSceneEventCount=0;

// Coalesce high-frequency Token drag/resize events to one stat render per frame.
function requestHpSyncOnNextFrame(){
 if(hpSyncFrame)return;
 hpSyncFrame=window.requestAnimationFrame(()=>{
  hpSyncFrame=0;
  const snapshot=latestSceneItems;
  latestSceneItems=undefined;
  void syncPlayerHpBars(snapshot);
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
 const generation=++sceneReadyGeneration;
 console.info("[Combat Stats Diagnostic] sceneReady", {ready,generation});
 offMeta?.();offItems?.();offMeta=undefined;offItems=undefined;
 if(!ready){
  latestSceneItems=undefined;
  resetHpBarRendererCache();
  void syncActiveTurnMarker(activeTurn,null);
  activeTurn=null;
  void disposeTurnOverlay();
  return;
 }
 const meta=await OBR.scene.getMetadata();
 if(generation!==sceneReadyGeneration){
  console.info("[Combat Stats Diagnostic] ignored stale sceneReady setup", {generation,current:sceneReadyGeneration});
  return;
 }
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
 if(generation!==sceneReadyGeneration){
  console.info("[Combat Stats Diagnostic] ignored stale listener registration", {generation,current:sceneReadyGeneration});
  return;
 }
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
  // SDK callback Items are revocable proxies; snapshot them synchronously before
  // requestAnimationFrame hands them to the asynchronous renderer.
  latestSceneItems=JSON.parse(JSON.stringify(items)) as import("@owlbear-rodeo/sdk").Item[];
  hpSceneEventCount++;
  const now=performance.now();
  if(now-lastHpEventLogAt>=1000){
   const imageItems=items.filter(item=>item.type==="IMAGE");
   console.info("[Combat Stats Diagnostic] scene item events", {
    eventsInLastSecond:hpSceneEventCount,
    totalSceneItems:items.length,
    imageItems:imageItems.length,
    sampleImages:imageItems.slice(0,3).map(item=>({id:item.id,x:item.position.x,y:item.position.y,scale:item.scale}))
   });
   hpSceneEventCount=0;
   lastHpEventLogAt=now;
  }
  void clearTurnIfTokenWasDeleted(items);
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
