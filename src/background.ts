import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,TURN_METADATA_KEY,isActiveTurn,type ActiveTurn} from "./constants";
import {registerContextMenu} from "./context-menu";
import {clearTurnIfTokenWasDeleted} from "./turn-state";
import {syncActiveTurnMarker} from "./active-turn-marker";

let overlayOpen=false;
let offMeta:(()=>void)|undefined;
let offItems:(()=>void)|undefined;
let activeTurn:ActiveTurn|null=null;

async function syncOverlay(meta?:Record<string,unknown>){
 const m=meta??await OBR.scene.getMetadata();
 if(isActiveTurn(m[TURN_METADATA_KEY])){
  if(!overlayOpen){
   await OBR.modal.open({id:OVERLAY_MODAL_ID,url:new URL("overlay.html",window.location.href).toString(),fullScreen:true,hideBackdrop:true,hidePaper:true,disablePointerEvents:true});
   overlayOpen=true;
  }
 }else if(overlayOpen){await OBR.modal.close(OVERLAY_MODAL_ID);overlayOpen=false;}
}

async function sceneReady(ready:boolean){
 offMeta?.();offItems?.();offMeta=undefined;offItems=undefined;
 if(!ready){
  activeTurn=null;
  if(overlayOpen){await OBR.modal.close(OVERLAY_MODAL_ID);overlayOpen=false;}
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
  void syncActiveTurnMarker(previousTurn,nextTurn);
  void syncOverlay(next);
 });
 offItems=OBR.scene.items.onChange(items=>void clearTurnIfTokenWasDeleted(items));
}

OBR.onReady(async()=>{
 await registerContextMenu();
 OBR.scene.onReadyChange(ready=>void sceneReady(ready));
 if(await OBR.scene.isReady())await sceneReady(true);
});
