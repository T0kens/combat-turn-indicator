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
 return new URL("overlay.html",window.location.href).toString();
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
 if(popoverOpen)return opening??Promise.resolve();
 popoverOpen=true;
 // A previous Owlbear iframe can survive an extension background reload.
 // Close the old instance so the new iframe always starts and sends READY.
 try{await OBR.popover.close(POPOVER_ID);}catch{/* No previous popover exists. */}
 // Popover anchorPosition is relative to the Owlbear interface, not the
 // scene's world-coordinate system. Use the extension frame's screen size
 // directly; viewport.getWidth()/getHeight() are scene viewport dimensions.
 // Owlbear clamps a narrow Popover whose anchor is outside its own bounds
 // to the top-left corner. Use a viewport-wide, click-through Popover frame
 // and center the actual card inside that frame with overlay.css.
 const interfaceWidth=window.screen?.width||window.innerWidth||1280;
 const left=Math.round(interfaceWidth/2);
 // Place the 150px popover center so its top edge begins at 48px,
 // leaving a 12px gap below the standard 36px top toolbar.
 const top=48+75;
 opening=OBR.popover.open({
  id:POPOVER_ID,
  url:overlayUrl(),
  width:interfaceWidth,
  height:150,
  anchorReference:"POSITION",
  anchorPosition:{left,top},
  anchorOrigin:{horizontal:"CENTER",vertical:"CENTER"},
  transformOrigin:{horizontal:"CENTER",vertical:"CENTER"},
  hidePaper:true,
  disableClickAway:true
 }).catch(error=>{
  popoverOpen=false;
  popoverReady=false;
  console.warn("Could not prepare Your Turn card",error);
 }).finally(()=>{opening=null;});
 await opening;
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
