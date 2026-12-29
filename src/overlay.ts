import OBR from "@owlbear-rodeo/sdk";
import {CONDITIONS_KEY,TURN_METADATA_KEY,isActiveTurn,type PlayerCondition} from "./constants";
import {getTokenDisplayName} from "./token-name";
import "./overlay.css";

const root=document.querySelector<HTMLElement>("#turn-overlay")!;
const image=document.querySelector<HTMLImageElement>("#character-image")!;
const name=document.querySelector<HTMLElement>("#character-name")!;
const conditions=document.querySelector<HTMLElement>("#turn-conditions")!;
const params=new URLSearchParams(window.location.search);
const OVERLAY_CHANNEL="combat-turn-indicator/turn-overlay";
const initialTokenId=params.get("tokenId");
const initialName=params.get("name");
const initialImage=params.get("imageUrl");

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

async function focusCurrentToken(){
 const tokenId=currentTokenId;
 if(!tokenId)return;
 try{
  const items=await OBR.scene.items.getItems([tokenId]);
  if(!items.length){console.warn("Turn token is no longer in this scene.");return;}
  const bounds=await OBR.scene.items.getItemBounds([tokenId]);
  const scale=await OBR.viewport.getScale();
  const viewportWidth=await OBR.viewport.getWidth();
  const viewportHeight=await OBR.viewport.getHeight();
  const width=viewportWidth/scale,height=viewportHeight/scale;
  const halfWidth=width/2,halfHeight=height/2;
  const center=bounds.center;
  await OBR.viewport.animateToBounds({
   min:{x:center.x-halfWidth,y:center.y-halfHeight},
   max:{x:center.x+halfWidth,y:center.y+halfHeight},
   width,height,center
  });
 }catch(error){console.warn("Could not focus the turn token",error);}
}

function paintSnapshot(displayName:string, imageUrl:string|null){
 name.textContent=displayName||"Unknown Character";
 if(imageUrl){image.src=imageUrl;image.classList.remove("is-hidden");}
 else{image.removeAttribute("src");image.classList.add("is-hidden");}
 root.classList.remove("is-hidden");
}

image.title="Focus this character on the scene";
image.setAttribute("role","button");
image.setAttribute("tabindex","0");
image.setAttribute("aria-label","Focus this character token on the scene");
image.addEventListener("click",()=>void focusCurrentToken());
image.addEventListener("keydown",event=>{
 if(event.key==="Enter"||event.key===" "){event.preventDefault();void focusCurrentToken();}
});

// Show the card immediately from the URL; do not wait for Owlbear metadata.
if(initialTokenId)paintSnapshot(initialName||"Unknown Character",initialImage);

let refreshVersion=0;
let currentTokenId=initialTokenId;
let currentFallback=initialName||"Unknown Character";
async function refresh(meta?:Record<string,unknown>){
 const version=++refreshVersion;
 const m=meta??await OBR.scene.getMetadata();
 const turn=m[TURN_METADATA_KEY];
 if(!isActiveTurn(turn)){
  if(!initialTokenId)root.classList.add("is-hidden");
  return;
 }
 currentTokenId=turn.tokenId;
 currentFallback=turn.name||"Unknown Character";
 paintSnapshot(currentFallback,turn.imageUrl||null);
 void refreshToken(currentTokenId,currentFallback,version);
}

async function refreshToken(tokenId:string,fallback:string,version:number){
 try{
  const items=await OBR.scene.items.getItems([tokenId]);
  if(version!==refreshVersion)return;
  const token=items[0];
  if(token){
   name.textContent=getTokenDisplayName(token,fallback);
   renderConditions(token.metadata?.[CONDITIONS_KEY]);
  }
 }catch(error){console.warn("Could not refresh Your Turn card",error);}
}

OBR.onReady(()=>{
 // Register listeners before announcing readiness to the background iframe.
 OBR.scene.onMetadataChange(meta=>void refresh(meta));
 OBR.broadcast.onMessage(OVERLAY_CHANNEL,event=>{
  const message=event.data as {type?:string;turn?:{tokenId:string;name:string;imageUrl?:string}};
  if(message.type==="HIDE"){
   refreshVersion++;
   currentTokenId=null;
   root.classList.add("is-hidden");
   return;
  }
  if(message.type==="SHOW"&&message.turn){
   const turn=message.turn;
   currentTokenId=turn.tokenId;
   currentFallback=turn.name||"Unknown Character";
   const version=++refreshVersion;
   renderConditions([]);
   paintSnapshot(currentFallback,turn.imageUrl||null);
   void refreshToken(currentTokenId,currentFallback,version);
  }
 });
 void OBR.broadcast.sendMessage(OVERLAY_CHANNEL,{type:"READY"},{destination:"LOCAL"});
 OBR.scene.items.onChange(items=>{
  const current=refreshVersion;
  const tokenId=currentTokenId;
  if(!tokenId)return;
  const item=items.find(candidate=>candidate.id===tokenId);
  if(item&&current===refreshVersion){
   name.textContent=getTokenDisplayName(item,currentFallback);
   renderConditions(item.metadata?.[CONDITIONS_KEY]);
  }
 });
 if(initialTokenId)void refreshToken(initialTokenId,initialName||"Unknown Character",++refreshVersion);
});
