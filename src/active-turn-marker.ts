import OBR from "@owlbear-rodeo/sdk";
import type {Shape} from "@owlbear-rodeo/sdk";
import type {ActiveTurn} from "./constants";
import {ACTIVE_TURN_MARKER_KEY} from "./constants";

const BLUE="#38BDF8";
const markerPrefix="active-turn-corner-";

function markerId(tokenId:string,index:number){return `${markerPrefix}${tokenId}-${index}`;}

async function removeMarker(tokenId:string){
 try{
  const attachments=await OBR.scene.items.getItemAttachments([tokenId]);
  const markers=attachments.filter(item=>item.metadata?.[ACTIVE_TURN_MARKER_KEY]===true);
  if(markers.length)await OBR.scene.items.deleteItems(markers.map(item=>item.id));
 }catch(error){console.warn("Could not remove Active Turn marker",error);}
}

async function drawMarker(tokenId:string){
 const items=await OBR.scene.items.getItems([tokenId]);
 const token=items[0];
 if(!token)return;
 const bounds=await OBR.scene.items.getItemBounds([tokenId]);
 const size=Math.max(1,Math.min(bounds.width,bounds.height));
 const thickness=Math.max(2,Math.min(5,size*0.025));
 // Tight Fit: keep the brackets close to the token, including small tokens.
 const gap=Math.max(1,size*0.015);
 const length=Math.max(thickness*3,size*0.19);
 const left=bounds.min.x-gap, right=bounds.max.x+gap;
 const top=bounds.min.y-gap, bottom=bounds.max.y+gap;
 const half=length/2;
 const parts=[
  {x:left+half,y:top,width:length,height:thickness},
  {x:left,y:top+half,width:thickness,height:length},
  {x:right-half,y:top,width:length,height:thickness},
  {x:right,y:top+half,width:thickness,height:length},
  {x:left+half,y:bottom,width:length,height:thickness},
  {x:left,y:bottom-half,width:thickness,height:length},
  {x:right-half,y:bottom,width:length,height:thickness},
  {x:right,y:bottom-half,width:thickness,height:length}
 ];
 const attachments=await OBR.scene.items.getItemAttachments([tokenId]);
 const existing=attachments.filter(item=>item.metadata?.[ACTIVE_TURN_MARKER_KEY]===true);
 const wanted=new Set<string>();
 for(let index=0;index<parts.length;index++){
  const part=parts[index],id=markerId(tokenId,index);wanted.add(id);
  const old=existing.find(item=>item.id===id) as Shape|undefined;
  if(old){
   const changed=Math.abs(old.position.x-part.x)>0.5||Math.abs(old.position.y-part.y)>0.5||old.width!==part.width||old.height!==part.height;
   if(changed)await OBR.scene.items.updateItems([old],drafts=>{for(const draft of drafts){const shape=draft as unknown as Shape;shape.position={x:part.x,y:part.y};shape.width=part.width;shape.height=part.height;}});
   continue;
  }
  const shape:Shape={
   id,name:"Active Turn Corner",type:"SHAPE",visible:true,locked:true,
   createdUserId:OBR.player.id,lastModified:new Date().toISOString(),lastModifiedUserId:OBR.player.id,
   zIndex:token.zIndex+10,disableAutoZIndex:true,
   position:{x:part.x,y:part.y},rotation:0,scale:{x:1,y:1},
   metadata:{[ACTIVE_TURN_MARKER_KEY]:true,tokenId},
   layer:"ATTACHMENT",attachedTo:tokenId,disableHit:true,
   width:part.width,height:part.height,shapeType:"RECTANGLE",
   style:{fillColor:BLUE,fillOpacity:0.95,strokeColor:BLUE,strokeOpacity:0,strokeWidth:0,strokeDash:[]}
  };
  await OBR.scene.items.addItems([shape]);
 }
 const stale=existing.filter(item=>!wanted.has(item.id));
 if(stale.length)await OBR.scene.items.deleteItems(stale.map(item=>item.id));
}

/** Only the client that initiated the turn creates/updates its shared marker.
 * Other clients remove the previous marker when the shared turn changes or ends.
 */
export async function syncActiveTurnMarker(previous:ActiveTurn|null,next:ActiveTurn|null){
 if(previous?.tokenId&&(!next||previous.tokenId!==next.tokenId||previous.updatedBy!==next.updatedBy))await removeMarker(previous.tokenId);
 if(!next||next.updatedBy!==OBR.player.id)return;
 try{await drawMarker(next.tokenId);}catch(error){console.error("Could not sync Active Turn marker",error);}
}
