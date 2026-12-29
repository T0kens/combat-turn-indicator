import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,type ActiveTurn} from "./constants";

let overlayOpen=false;

function overlayUrl(turn:ActiveTurn){
  const url=new URL("overlay.html",window.location.href);
  url.searchParams.set("tokenId",turn.tokenId);
  url.searchParams.set("name",turn.name||"Unknown Character");
  if(turn.imageUrl)url.searchParams.set("imageUrl",turn.imageUrl);
  return url.toString();
}

export async function openTurnOverlay(turn:ActiveTurn){
  if(overlayOpen)return;
  overlayOpen=true;
  try{
    await OBR.modal.open({
      id:OVERLAY_MODAL_ID,
      url:overlayUrl(turn),
      fullScreen:true,
      hideBackdrop:true,
      hidePaper:true,
      disablePointerEvents:true
    });
  }catch(error){
    overlayOpen=false;
    console.warn("Could not open Your Turn card",error);
  }
}

export async function closeTurnOverlay(){
  if(!overlayOpen)return;
  overlayOpen=false;
  try{await OBR.modal.close(OVERLAY_MODAL_ID);}
  catch(error){console.warn("Could not close Your Turn card",error);}
}

export function resetTurnOverlayState(){overlayOpen=false;}
