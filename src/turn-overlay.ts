import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,type ActiveTurn} from "./constants";

const OVERLAY_CHANNEL="combat-turn-indicator/turn-overlay";
const POPOVER_ID="com.example.combat-turn-indicator/your-turn-card";
let popoverOpen=false;
let popoverReady=false;
let pendingTurn:ActiveTurn|null=null;
let opening:Promise<void>|null=null;
let listenerRegistered=false;

function overlayUrl(){
 const url=new URL("overlay.html",window.location.href);
 url.searchParams.set("v","0.9.48");
 return url.toString();
}

function sendOverlayMessage(type:"SHOW"|"HIDE",turn?:ActiveTurn){
 void OBR.broadcast.sendMessage(OVERLAY_CHANNEL,{type,turn},{destination:"LOCAL"})
  .catch(error=>console.warn("Could not update Your Turn card",error));
}

function registerOverlayListener(){
 if(listenerRegistered)return;
 listenerRegistered=true;
 OBR.broadcast.onMessage(OVERLAY_CHANNEL,event=>{
  const message=event.data as {type?:string};
  if(message.type!=="READY")return;
  popoverReady=true;
  if(pendingTurn)sendOverlayMessage("SHOW",pendingTurn);
  else sendOverlayMessage("HIDE");
 });
}

/** Prepare a small anchored popover, never a full-screen modal. */
export async function prepareTurnOverlay(){
 registerOverlayListener();
 try{await OBR.modal.close(OVERLAY_MODAL_ID);}catch{/* Remove any legacy modal. */}

 // Share one in-flight open operation. The promise must be published before
 // the first await so concurrent startup/turn events cannot skip preparation.
 if(popoverOpen&&popoverReady)return;
 if(opening)return opening;

 const task=(async()=>{
  try{
   // A previous iframe may be stale or still loading. Recreate it whenever
   // it has not announced READY, rather than treating it as an open card.
   if(popoverOpen){
    try{await OBR.popover.close(POPOVER_ID);}catch{/* Previous popover is already gone. */}
    popoverOpen=false;
    popoverReady=false;
   }

   const viewportWidth=await OBR.viewport.getWidth();
   const left=Math.round(viewportWidth/2);
   // Keep a clear 12px gap below the top toolbar (assumed 48px high).
   const top=48+12+75;
   await OBR.popover.open({
    id:POPOVER_ID,
    url:overlayUrl(),
    width:540,
    height:150,
    anchorReference:"POSITION",
    anchorPosition:{left,top},
    anchorOrigin:{horizontal:"CENTER",vertical:"CENTER"},
    transformOrigin:{horizontal:"CENTER",vertical:"CENTER"},
    hidePaper:true,
    disableClickAway:true
   });
   // Mark open only after Owlbear accepts the request.
   popoverOpen=true;
  }catch(error){
   popoverOpen=false;
   popoverReady=false;
   console.warn("Could not prepare Your Turn card",error);
  }
 })();
 opening=task.finally(()=>{opening=null;});
 return opening;
}

export async function openTurnOverlay(turn:ActiveTurn){
 pendingTurn=turn;
 await prepareTurnOverlay();
 if(popoverReady)sendOverlayMessage("SHOW",turn);
}

export async function closeTurnOverlay(){
 pendingTurn=null;
 if(popoverReady)sendOverlayMessage("HIDE");
}

export async function disposeTurnOverlay(){
 pendingTurn=null;
 popoverReady=false;
 if(!popoverOpen)return;
 popoverOpen=false;
 try{await OBR.popover.close(POPOVER_ID);}catch(error){
  console.warn("Could not close Your Turn card",error);
 }
 try{await OBR.modal.close(OVERLAY_MODAL_ID);}catch{/* No legacy modal remains. */}
}
