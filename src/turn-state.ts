import OBR from "@owlbear-rodeo/sdk";
import type {Item} from "@owlbear-rodeo/sdk";
import {ITEM_ACTIVE_KEY,TURN_METADATA_KEY,type ActiveTurn,isActiveTurn} from "./constants";
import {getTokenDisplayName} from "./token-name";

export async function readActiveTurn():Promise<ActiveTurn|null>{
  const m=await OBR.scene.getMetadata();
  const v=m[TURN_METADATA_KEY];
  return isActiveTurn(v)?v:null;
}

// Update both token flags in one SDK request instead of two sequential requests.
async function markTurnTokens(previousId:string|undefined,nextId:string,active:boolean){
  const ids=[...new Set([previousId,nextId].filter((id):id is string=>!!id))];
  await OBR.scene.items.updateItems(ids,drafts=>{
    for(const draft of drafts){
      draft.metadata??={};
      if(active&&draft.id===nextId)draft.metadata[ITEM_ACTIVE_KEY]=true;
      else delete draft.metadata[ITEM_ACTIVE_KEY];
    }
  });
}

export async function activateTurn(item:Item){
  const old=await readActiveTurn();
  await markTurnTokens(old?.tokenId,item.id,true);
  const turn:ActiveTurn={
    tokenId:item.id,
    name:getTokenDisplayName(item),
    imageUrl:(item as Item&{image?:{url?:string}}).image?.url??"",
    ownerId:item.createdUserId,
    active:true,
    updatedAt:Date.now(),
    updatedBy:OBR.player.id
  };
  // The background metadata listener handles marker synchronization. Do not
  // run it again here; that previously duplicated marker work on the host.
  await OBR.scene.setMetadata({[TURN_METADATA_KEY]:turn});
}

export async function endTurn(id:string){
  const current=await readActiveTurn();
  if(!current||current.tokenId!==id)return;
  await OBR.scene.items.updateItems([id],drafts=>{
    for(const draft of drafts){
      draft.metadata??={};
      delete draft.metadata[ITEM_ACTIVE_KEY];
    }
  }).catch(()=>undefined);
  await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});
}

export async function clearTurnIfTokenWasDeleted(items:Item[]){
  const current=await readActiveTurn();
  if(current&&!items.some(i=>i.id===current.tokenId))
    await OBR.scene.setMetadata({[TURN_METADATA_KEY]:null});
}
