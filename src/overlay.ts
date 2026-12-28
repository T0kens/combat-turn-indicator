import OBR from "@owlbear-rodeo/sdk";
import {CONDITIONS_KEY,TURN_METADATA_KEY,isActiveTurn,type PlayerCondition} from "./constants";
import {getTokenDisplayName} from "./token-name";
import "./overlay.css";

const root=document.querySelector<HTMLElement>("#turn-overlay")!;
const image=document.querySelector<HTMLImageElement>("#character-image")!;
const name=document.querySelector<HTMLElement>("#character-name")!;
const conditions=document.querySelector<HTMLElement>("#turn-conditions")!;

function renderConditions(value:unknown){
 const list=Array.isArray(value)?value as PlayerCondition[]:[];
 conditions.replaceChildren();
 if(!list.length){conditions.classList.add("is-hidden");return;}
 for(const condition of list){
  const chip=document.createElement("span");
  chip.className="turn-condition";
  chip.style.setProperty("--condition-color",condition.color||"#8b9bb0");
  const symbol=document.createElement("span");symbol.className="turn-condition-icon";symbol.textContent=condition.icon||"✦";
  const label=document.createElement("span");label.textContent=condition.name;
  chip.append(symbol,label);conditions.append(chip);
 }
 conditions.classList.remove("is-hidden");
}
async function refresh(meta?:Record<string,unknown>){
 const m=meta??await OBR.scene.getMetadata();
 const turn=m[TURN_METADATA_KEY];
 if(!isActiveTurn(turn)){root.classList.add("is-hidden");return;}
 const items=await OBR.scene.items.getItems([turn.tokenId]);
 const token=items[0];
 name.textContent=getTokenDisplayName(token,turn.name||"Unknown Character");
 if(turn.imageUrl){image.src=turn.imageUrl;image.classList.remove("is-hidden");}
 else{image.removeAttribute("src");image.classList.add("is-hidden");}
 renderConditions(token?.metadata?.[CONDITIONS_KEY]);
 root.classList.remove("is-hidden");
}
OBR.onReady(async()=>{
 await refresh(await OBR.scene.getMetadata());
 OBR.scene.onMetadataChange(meta=>void refresh(meta));
 OBR.scene.items.onChange(items=>{
  void OBR.scene.getMetadata().then(meta=>{
   const turn=meta[TURN_METADATA_KEY];
   if(isActiveTurn(turn)){
    const item=items.find(candidate=>candidate.id===turn.tokenId);
    if(item){
     name.textContent=getTokenDisplayName(item,turn.name||"Unknown Character");
     renderConditions(item.metadata?.[CONDITIONS_KEY]);
    }
   }
  });
 });
});
