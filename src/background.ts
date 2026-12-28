import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,TURN_METADATA_KEY,isActiveTurn} from "./constants";
import {registerContextMenu} from "./context-menu";
import {clearTurnIfTokenWasDeleted} from "./turn-state";
let overlayOpen=false;let offMeta:(()=>void)|undefined;let offItems:(()=>void)|undefined;
async function syncOverlay(meta?:Record<string,unknown>){const m=meta??await OBR.scene.getMetadata();if(isActiveTurn(m[TURN_METADATA_KEY])){if(!overlayOpen){await OBR.modal.open({id:OVERLAY_MODAL_ID,url:new URL("overlay.html",window.location.href).toString(),fullScreen:true,hideBackdrop:true,hidePaper:true,disablePointerEvents:true});overlayOpen=true;}}else if(overlayOpen){await OBR.modal.close(OVERLAY_MODAL_ID);overlayOpen=false;}}
async function sceneReady(ready:boolean){offMeta?.();offItems?.();offMeta=undefined;offItems=undefined;if(!ready){if(overlayOpen){await OBR.modal.close(OVERLAY_MODAL_ID);overlayOpen=false;}return;}await syncOverlay();offMeta=OBR.scene.onMetadataChange(m=>void syncOverlay(m));offItems=OBR.scene.items.onChange(items=>void clearTurnIfTokenWasDeleted(items));}
OBR.onReady(async()=>{await registerContextMenu();OBR.scene.onReadyChange(r=>void sceneReady(r));if(await OBR.scene.isReady())await sceneReady(true);});
