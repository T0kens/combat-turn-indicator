import OBR from "@owlbear-rodeo/sdk";
import {OVERLAY_MODAL_ID,type ActiveTurn} from "./constants";

// Use Owlbear's native notification system instead of an iframe or modal.
// Native notifications do not create a layer over the scene, so map input
// remains available while the turn message is visible.
let notificationId:string|undefined;
let currentTurnKey:string|undefined;
let notificationQueue:Promise<void>=Promise.resolve();

function enqueue(task:()=>Promise<void>):Promise<void>{
  notificationQueue=notificationQueue.then(task,task);
  return notificationQueue;
}

async function closeLegacyOverlay(){
  try{
    await OBR.modal.close(OVERLAY_MODAL_ID);
  }catch{
    // No legacy modal is expected after the v0.5.7 safety hotfix.
  }
}

export async function prepareTurnOverlay(){
  // Close only a legacy v0.5.6 modal. Do not enqueue a notification close here:
  // sceneReady may already have queued the current turn notification.
  await closeLegacyOverlay();
}

export function openTurnOverlay(turn:ActiveTurn):Promise<void>{
  const turnKey=`${turn.tokenId}:${turn.updatedAt}:${turn.updatedBy}`;
  return enqueue(async()=>{
    if(currentTurnKey===turnKey)return;
    if(notificationId){
      try{await OBR.notification.close(notificationId);}catch{/* It may have auto-dismissed. */}
      notificationId=undefined;
    }
    const characterName=turn.name?.trim()||"Unknown Character";
    notificationId=await OBR.notification.show(`⚔ YOUR TURN — ${characterName}`,"INFO");
    currentTurnKey=turnKey;
  });
}

export function closeTurnOverlay():Promise<void>{
  return enqueue(async()=>{
    currentTurnKey=undefined;
    if(notificationId){
      try{await OBR.notification.close(notificationId);}catch{/* It may have auto-dismissed. */}
      notificationId=undefined;
    }
  });
}

export async function disposeTurnOverlay(){
  await closeTurnOverlay();
  await closeLegacyOverlay();
}
