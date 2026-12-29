import OBR from "@owlbear-rodeo/sdk";
import type {Item} from "@owlbear-rodeo/sdk";
import {ITEM_ACTIVE_KEY,TURN_METADATA_KEY,type ActiveTurn,isActiveTurn} from "./constants";
import {getTokenDisplayName} from "./token-name";
import {syncActiveTurnMarker} from "./active-turn-marker";
export async function readActiveTurn():Promise<ActiveTurn|null>{const m=await OBR.scene.getMetadata();const v=m[TURN_METADATA_KEY];return isActiveTurn(v)?v:null;}
async function mark(id:string,active:boolean){await OBR.scene.items.updateItems([id],drafts=>{for(const d of drafts){d.metadata??={};if(active)d.metadata[ITEM_ACTIVE_KEY]=true;else delete d.metadata[ITEM_ACTIVE_KEY];}});}
export async function activateTurn(item:Item){const old=await readActiveTurn();if(old&&old.tokenId!==item.id)await mark(old.tokenId,false).catch(()=>undefined);await mark(item.id,true);const turn:ActiveTurn={tokenId:item.id,name:getTokenDisplayName(item),imageUrl:(item as Item&{image?:{url?:string}}).image?.url??"",ownerId:item.createdUserId,active:true,updatedAt:Date.now(),updatedBy:OBR.player.id};await OBR.scene.setMetadata({[TURN_METADATA_KEY]:turn});await syncActiveTurnMarker(old,turn);}
export async function endTurn(id:string){const current=await readActiveTurn();if(!current||current.tokenId!==id)return;await mark(id,false).catch(()=>undefined);await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});}
export async function clearTurnIfTokenWasDeleted(items:Item[]){const current=await readActiveTurn();if(current&&!items.some(i=>i.id===current.tokenId))await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});}
