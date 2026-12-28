import OBR from "@owlbear-rodeo/sdk";
import type {Item,Text,Shape} from "@owlbear-rodeo/sdk";
import {CONDITIONS_KEY,CUSTOM_CONDITIONS_KEY,CONDITION_MODAL_ID,CONDITION_DISPLAY_KEY,CONDITION_BADGE_KEY,type PlayerCondition} from "./constants";
import "./conditions.css";

const itemId=new URLSearchParams(location.search).get("itemId");
const standard:PlayerCondition[]=[
["blinded","Blinded","#9aa6b2","◉"],["charmed","Charmed","#e879a8","♡"],["deafened","Deafened","#8b9bb0","耳"],
["exhaustion","Exhaustion","#d69b52","疲"],["frightened","Frightened","#a78bfa","!"],["grappled","Grappled","#e59b63","⌁"],
["incapacitated","Incapacitated","#b0a7a0","×"],["invisible","Invisible","#7dd3fc","◇"],["paralyzed","Paralyzed","#d6a6ef","Ⅱ"],
["petrified","Petrified","#a7a7a7","◆"],["poisoned","Poisoned","#84b66b","☠"],["prone","Prone","#c5a46b","↓"],
["restrained","Restrained","#d28b72","⌗"],["stunned","Stunned","#e7c65e","✦"],["unconscious","Unconscious","#8295b5","Z"]
].map(([id,name,color,icon])=>({id:String(id),name:String(name),color:String(color),icon:String(icon)}));
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let active:PlayerCondition[]=[];let custom:PlayerCondition[]=[];let characterName="Character";let showOnToken=false;
const status=el<HTMLElement>("status");

function makeChip(c:PlayerCondition){
 const selected=active.some(x=>x.id===c.id),b=document.createElement("button");
 b.className="condition-chip"+(selected?" selected":"");b.style.setProperty("--condition-color",c.color);
 const icon=document.createElement("span");icon.className="condition-icon";icon.textContent=c.icon;
 const name=document.createElement("span");name.className="condition-name";name.textContent=c.name;
 const action=document.createElement("span");action.className="condition-action";action.textContent=selected?"−":"+";
 b.append(icon,name,action);b.title=selected?"Remove condition":"Add condition";b.addEventListener("click",()=>void toggle(c));return b;
}
function render(){
 el<HTMLElement>("character-name").textContent=characterName;el<HTMLElement>("active-count").textContent=String(active.length);
 el<HTMLInputElement>("show-on-token").checked=showOnToken;
 const a=el<HTMLDivElement>("active-list");a.replaceChildren();
 if(!active.length){const p=document.createElement("p");p.className="empty";p.textContent="No active conditions.";a.append(p);}
 active.forEach(c=>{const b=makeChip(c);b.classList.add("active-entry");a.append(b);});
 el<HTMLDivElement>("standard-list").replaceChildren(...standard.map(makeChip));
 el<HTMLDivElement>("custom-list").replaceChildren(...custom.map(makeChip));
}

// Serialize badge synchronization so scene onChange events caused by our own
// marker writes cannot start overlapping layout passes.
let badgeSyncing=false;
let badgeSyncQueued=false;
async function syncTokenBadge(){
 if(badgeSyncing){badgeSyncQueued=true;return;}
 badgeSyncing=true;
 try{
  do{badgeSyncQueued=false;await syncTokenBadgeWork();}while(badgeSyncQueued);
 }finally{badgeSyncing=false;}
}

// Arrange condition markers in a vertical column just to the right of the token.
// Each marker has a separate grey frame behind its colored initial.
async function syncTokenBadgeWork(){
 if(!itemId)return;
 const items=await OBR.scene.items.getItems([itemId]),token=items[0];
 if(!token)return;
 const bounds=await OBR.scene.items.getItemBounds([itemId]);
 const attached=await OBR.scene.items.getItemAttachments([itemId]);
 const markers=attached.filter(item=>item.metadata?.[CONDITION_BADGE_KEY]===true);
 if(!showOnToken||active.length===0){
  if(markers.length)await OBR.scene.items.deleteItems(markers.map(item=>item.id));
  return;
 }

 const wantedIds=new Set<string>();
 // Show up to four badges. When there are more than four conditions, reserve
 // the fourth badge for a count of all conditions hidden after the first three.
 const visibleMarkers: Array<{id:string;name:string;color:string;letter:string}> = active.length>4
  ? [...active.slice(0,3).map(c=>({id:c.id,name:c.name,color:c.color,letter:(c.name.trim().charAt(0)||"?").toUpperCase()})),{id:"overflow",name:"More Conditions",color:"#d1d5db",letter:"+"+(active.length-3)}]
  : active.map(c=>({id:c.id,name:c.name,color:c.color,letter:(c.name.trim().charAt(0)||"?").toUpperCase()}));
 // Use a four-slot column so the layout stays stable as conditions are added.
 const tokenSize=Math.max(1,Math.min(bounds.width,bounds.height));
 const frameSize=Math.max(18,Math.min(34,tokenSize*0.24));
 const verticalSpacing=frameSize*1.28;
 const markerX=bounds.max.x+frameSize*0.78;
 const fontSize=Math.max(11,Math.round(frameSize*0.58));
 for(let index=0;index<visibleMarkers.length;index++){
  const marker=visibleMarkers[index];
  const x=markerX;
  const y=bounds.center.y+(index-(visibleMarkers.length-1)/2)*verticalSpacing;
  const frameId="condition-frame-"+itemId+"-"+marker.id;
  const textId="condition-badge-"+itemId+"-"+marker.id;
  wantedIds.add(frameId);wantedIds.add(textId);

  const existingFrame=markers.find(marker=>marker.id===frameId);
  const frame:Shape={
   id:frameId,lastModified:new Date().toISOString(),lastModifiedUserId:OBR.player.id,
   type:"SHAPE",name:marker.name+" Condition Frame",visible:true,locked:true,
   createdUserId:OBR.player.id,zIndex:token.zIndex+1,
   position:{x,y},rotation:0,scale:{x:1,y:1},
   metadata:{[CONDITION_BADGE_KEY]:true,conditionId:marker.id,markerPart:"frame"},
   layer:"ATTACHMENT",attachedTo:itemId,disableHit:true,
   width:frameSize,height:frameSize,shapeType:"RECTANGLE",
   style:{fillColor:"#454b54",fillOpacity:1,strokeColor:"#aeb4bd",strokeOpacity:1,strokeWidth:2,strokeDash:[]}
  };
  if(existingFrame){
   const oldFrame=existingFrame as Shape;
   const moved=Math.abs(oldFrame.position.x-x)>0.5||Math.abs(oldFrame.position.y-y)>0.5;
   const resized=oldFrame.width!==frameSize||oldFrame.height!==frameSize;
   if(moved||resized)await OBR.scene.items.updateItems([existingFrame],drafts=>{for(const draft of drafts){const shape=draft as unknown as Shape;shape.position={x,y};shape.width=frameSize;shape.height=frameSize;}});
  }else await OBR.scene.items.addItems([frame]);

  const existingText=markers.find(marker=>marker.id===textId);
  const textItem:Text={
   id:textId,lastModified:new Date().toISOString(),lastModifiedUserId:OBR.player.id,
   type:"TEXT",name:marker.name+" Condition Marker",visible:true,locked:true,
   createdUserId:OBR.player.id,zIndex:token.zIndex+2,
   position:{x,y},rotation:0,scale:{x:1,y:1},
   metadata:{[CONDITION_BADGE_KEY]:true,conditionId:marker.id,markerPart:"letter"},
   layer:"ATTACHMENT",attachedTo:itemId,disableHit:true,
   // Give the text an explicit box identical to the frame; CENTER/MIDDLE
   // cannot center reliably when width and height are AUTO.
   text:{plainText:marker.letter,richText:[{text:marker.letter}],type:"PLAIN",width:frameSize,height:frameSize,
    style:{fillColor:marker.color,fillOpacity:1,strokeColor:"#20252b",strokeOpacity:1,strokeWidth:1,textAlign:"CENTER",textAlignVertical:"MIDDLE",fontFamily:"Inter",fontSize,fontWeight:850,lineHeight:1,padding:0}}
  };
  if(existingText){
   const oldText=existingText as Text;
   const oldStyle=oldText.text?.style;
   const moved=Math.abs(oldText.position.x-x)>0.5||Math.abs(oldText.position.y-y)>0.5;
   const textChanged=oldText.text?.plainText!==marker.letter||oldStyle?.fillColor!==marker.color||oldStyle?.fontSize!==fontSize||oldText.text?.width!==frameSize||oldText.text?.height!==frameSize;
   if(moved||textChanged)await OBR.scene.items.updateItems([existingText],drafts=>{for(const draft of drafts){const text=draft as unknown as Text;text.position={x,y};text.text.plainText=marker.letter;text.text.richText=[{text:marker.letter}];text.text.width=frameSize;text.text.height=frameSize;text.text.style.fillColor=marker.color;text.text.style.fontSize=fontSize;text.text.style.textAlign="CENTER";text.text.style.textAlignVertical="MIDDLE";text.text.style.padding=0;}});
  }else await OBR.scene.items.addItems([textItem]);
 }
 const stale=markers.filter(marker=>!wantedIds.has(marker.id));
 if(stale.length)await OBR.scene.items.deleteItems(stale.map(marker=>marker.id));
}
async function saveActive(){
 if(!itemId)return;
 await OBR.scene.items.updateItems([itemId],drafts=>{for(const d of drafts){d.metadata??={};d.metadata[CONDITIONS_KEY]=active;}});
 await syncTokenBadge();
 status.textContent="Conditions saved and synced.";
}
async function toggle(c:PlayerCondition){
 active=active.some(x=>x.id===c.id)?active.filter(x=>x.id!==c.id):[...active,c];render();
 try{await saveActive();}catch(error){status.textContent="Could not save. Check your permission.";console.error(error);}
}
async function setShowOnToken(value:boolean){
 if(!itemId)return;
 showOnToken=value;render();
 try{
  await OBR.scene.items.updateItems([itemId],drafts=>{for(const d of drafts){d.metadata??={};d.metadata[CONDITION_DISPLAY_KEY]=showOnToken;}});
  await syncTokenBadge();status.textContent=showOnToken?"Condition markers are visible above this token.":"Condition markers are hidden. Conditions are still saved.";
 }catch(error){showOnToken=!value;render();status.textContent="Could not update display setting.";console.error(error);}
}
async function addCustom(name:string,color:string){
 const clean=name.trim(),id="custom-"+clean.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
 if(!clean)return;
 if([...standard,...custom].some(c=>c.id===id||c.name.toLowerCase()===clean.toLowerCase())){status.textContent="That condition already exists.";return;}
 const c:PlayerCondition={id,name:clean,color,icon:"✦",custom:true};custom=[...custom,c];
 await OBR.scene.setMetadata({[CUSTOM_CONDITIONS_KEY]:custom});render();await toggle(c);
}
async function init(){
 if(!itemId){status.textContent="No character selected.";return;}
 await OBR.onReady(async()=>{
  const items=await OBR.scene.items.getItems(),item=items.find(i=>i.id===itemId);
  if(!item){status.textContent="Character not found in this scene.";return;}
  characterName=item.name||"Unnamed Character";
  const stored=item.metadata?.[CONDITIONS_KEY];active=Array.isArray(stored)?stored as PlayerCondition[]:[];
  showOnToken=item.metadata?.[CONDITION_DISPLAY_KEY]===true;
  const meta=await OBR.scene.getMetadata(),saved=meta[CUSTOM_CONDITIONS_KEY];custom=Array.isArray(saved)?saved as PlayerCondition[]:[];
  render();await syncTokenBadge();
  OBR.scene.items.onChange(next=>{
   const current=next.find(i=>i.id===itemId);if(!current)return;
   const value=current.metadata?.[CONDITIONS_KEY];active=Array.isArray(value)?value as PlayerCondition[]:[];
   showOnToken=current.metadata?.[CONDITION_DISPLAY_KEY]===true;render();void syncTokenBadge();
  });
  OBR.scene.onMetadataChange(next=>{const value=next[CUSTOM_CONDITIONS_KEY];custom=Array.isArray(value)?value as PlayerCondition[]:[];render();});
 });
}
el<HTMLButtonElement>("close").addEventListener("click",()=>void OBR.modal.close(CONDITION_MODAL_ID));
el<HTMLInputElement>("show-on-token").addEventListener("change",event=>void setShowOnToken((event.currentTarget as HTMLInputElement).checked));
el<HTMLFormElement>("custom-form").addEventListener("submit",event=>{event.preventDefault();const name=el<HTMLInputElement>("custom-name"),color=el<HTMLInputElement>("custom-color");void addCustom(name.value,color.value).then(()=>{name.value="";}).catch(error=>{status.textContent="Could not create custom condition.";console.error(error);});});
void init();