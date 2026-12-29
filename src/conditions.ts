import OBR from "@owlbear-rodeo/sdk";
import type {Item,Text,Shape} from "@owlbear-rodeo/sdk";
import {CONDITIONS_KEY,CUSTOM_CONDITIONS_KEY,STANDARD_CONDITION_COLORS_KEY,CONDITION_MODAL_ID,CONDITION_DISPLAY_KEY,CONDITION_BADGE_KEY,type PlayerCondition} from "./constants";
import "./conditions.css";

const itemId=new URLSearchParams(location.search).get("itemId");
const standardDefaults:PlayerCondition[]=[
 ["blinded","Blinded","#9aa6b2","🙈"],["charmed","Charmed","#e879a8","💗"],["deafened","Deafened","#8b9bb0","🔇"],
 ["exhaustion","Exhaustion","#d69b52","🥱"],["frightened","Frightened","#a78bfa","😨"],["grappled","Grappled","#e59b63","🤝"],
 ["incapacitated","Incapacitated","#b0a7a0","🚫"],["invisible","Invisible","#7dd3fc","👻"],["paralyzed","Paralyzed","#d6a6ef","⚡"],
 ["petrified","Petrified","#a7a7a7","🗿"],["poisoned","Poisoned","#4ade80","☠️"],["prone","Prone","#a87950","⬇️"],
 ["restrained","Restrained","#f87171","⛓️"],["stunned","Stunned","#facc15","💫"],["unconscious","Unconscious","#8295b5","😵"]
].map(([id,name,color,icon])=>({id:String(id),name:String(name),color:String(color),icon:String(icon)}));
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let active:PlayerCondition[]=[];let custom:PlayerCondition[]=[];let characterName="Character";let showOnToken=false;
let standardColors:Record<string,string>={};
let conditionSearch="";
const status=el<HTMLElement>("status");
const standard=()=>standardDefaults.map(c=>({...c,color:standardColors[c.id]||c.color}));
const conditionBadgeSymbol=(condition:PlayerCondition)=>condition.icon?.trim()||condition.name.trim().charAt(0).toUpperCase()||"?";
const normalizeActiveCondition=(condition:PlayerCondition):PlayerCondition=>{
 const base=standardDefaults.find(entry=>entry.id===condition.id);
 if(base)return {...condition,name:base.name,icon:base.icon,color:standardColors[base.id]||base.color};
 const customCondition=custom.find(entry=>entry.id===condition.id);
 return {...condition,icon:customCondition?.icon||"⭐",color:customCondition?.color||condition.color};
};

function makeChip(c:PlayerCondition){
 const selected=active.some(x=>x.id===c.id),b=document.createElement("button");
 b.type="button";b.className="condition-chip"+(selected?" selected":"");b.style.setProperty("--condition-color",c.color);
 const icon=document.createElement("span");icon.className="condition-icon";icon.textContent=c.icon;
 const name=document.createElement("span");name.className="condition-name";name.textContent=c.name;
 const action=document.createElement("span");action.className="condition-action";action.textContent=selected?"−":"+";
 b.append(icon,name,action);b.title=selected?"Remove condition":"Add condition";b.addEventListener("click",()=>void toggle(c));return b;
}
function makeOption(c:PlayerCondition,kind:"standard"|"custom"){
 const wrapper=document.createElement("div");wrapper.className="condition-option";
 const chip=makeChip(c);wrapper.append(chip);
 const picker=document.createElement("input");picker.type="color";picker.className="condition-color-picker";picker.value=c.color;
 picker.title="Change "+c.name+" color";picker.setAttribute("aria-label","Change "+c.name+" color");
 picker.addEventListener("change",()=>void updateColor(c,picker.value,kind));
 const reset=document.createElement("button");reset.type="button";reset.className="condition-reset";reset.textContent="↺";reset.title="Reset "+c.name+" to its default color";reset.setAttribute("aria-label",reset.title);
 reset.addEventListener("click",()=>{const defaultColor=kind==="standard"?(standardDefaults.find(x=>x.id===c.id)?.color||c.color):(c.defaultColor||"#8b7cf6");void updateColor(c,defaultColor,kind);});wrapper.append(reset);
 wrapper.append(picker);
 if(kind==="custom"){
  const iconPicker=document.createElement("input");iconPicker.type="text";iconPicker.className="condition-icon-picker";iconPicker.value=c.icon||"⭐";iconPicker.maxLength=8;iconPicker.title="Edit "+c.name+" emoji";iconPicker.setAttribute("aria-label","Edit "+c.name+" emoji");iconPicker.addEventListener("change",()=>void updateCustomIcon(c,iconPicker.value));wrapper.append(iconPicker);
  const remove=document.createElement("button");remove.type="button";remove.className="condition-delete";remove.textContent="×";remove.title="Delete "+c.name;
  remove.addEventListener("click",()=>void deleteCustom(c));wrapper.append(remove);
 }
 return wrapper;
}
function render(){
 el<HTMLElement>("character-name").textContent=characterName;el<HTMLElement>("active-count").textContent=String(active.length);el<HTMLButtonElement>("clear-conditions").disabled=active.length===0;
 el<HTMLInputElement>("show-on-token").checked=showOnToken;
 const a=el<HTMLDivElement>("active-list");a.replaceChildren();
 if(!active.length){const p=document.createElement("p");p.className="empty";p.textContent="No active conditions.";a.append(p);}
 active.forEach(c=>{const b=makeChip(c);b.classList.add("active-entry");a.append(b);});
 const query=conditionSearch.trim().toLowerCase();
 const standardItems=standard().filter(c=>!query||c.name.toLowerCase().includes(query));
 const customItems=custom.filter(c=>!query||c.name.toLowerCase().includes(query));
 el<HTMLDivElement>("standard-list").replaceChildren(...standardItems.map(c=>makeOption(c,"standard")));
 el<HTMLDivElement>("custom-list").replaceChildren(...customItems.map(c=>makeOption(c,"custom")));
 el<HTMLElement>("custom-count").textContent=String(custom.length);
}

let badgeSyncQueue:Promise<void>=Promise.resolve();
function syncTokenBadge():Promise<void>{
 badgeSyncQueue=badgeSyncQueue.catch(error=>{console.error("Previous badge sync failed",error);}).then(()=>syncTokenBadgeWork()).catch(error=>{console.error("Condition badge sync failed",error);});
 return badgeSyncQueue;
}
async function syncTokenBadgeWork(){
 if(!itemId)return;
 const items=await OBR.scene.items.getItems([itemId]),token=items[0];if(!token)return;
 const bounds=await OBR.scene.items.getItemBounds([itemId]);
 const attached=await OBR.scene.items.getItemAttachments([itemId]);
 const markers=attached.filter(item=>item.metadata?.[CONDITION_BADGE_KEY]===true);
 if(!showOnToken||active.length===0){if(markers.length)await OBR.scene.items.deleteItems(markers.map(item=>item.id));return;}
 const wantedIds=new Set<string>();
 const visibleMarkers:Array<{id:string;name:string;color:string;letter:string}>=active.length>4
  ?[...active.slice(0,3).map(c=>({id:c.id,name:c.name,color:c.color,letter:conditionBadgeSymbol(c)})),{id:"overflow",name:"More Conditions",color:"#d1d5db",letter:"+"+(active.length-3)}]
  :active.map(c=>({id:c.id,name:c.name,color:c.color,letter:conditionBadgeSymbol(c)}));
 const tokenSize=Math.max(1,Math.min(bounds.width,bounds.height)),frameSize=Math.max(18,Math.min(34,tokenSize*0.24));
 const verticalSpacing=frameSize*1.28,markerX=bounds.max.x+frameSize*0.78,firstMarkerY=bounds.min.y+frameSize*0.58,fontSize=Math.max(11,Math.round(frameSize*0.58));
 const additions:Item[]=[];
 for(let index=0;index<visibleMarkers.length;index++){
  const marker=visibleMarkers[index],x=markerX,y=firstMarkerY+index*verticalSpacing;
  const frameId="condition-frame-"+itemId+"-"+marker.id,textId="condition-badge-"+itemId+"-"+marker.id;
  wantedIds.add(frameId);wantedIds.add(textId);
  const existingFrame=markers.find(entry=>entry.id===frameId);
  const frame:Shape={id:frameId,lastModified:new Date().toISOString(),lastModifiedUserId:OBR.player.id,type:"SHAPE",name:marker.name+" Condition Frame",visible:true,locked:true,createdUserId:OBR.player.id,zIndex:token.zIndex+1,position:{x,y},rotation:0,scale:{x:1,y:1},metadata:{[CONDITION_BADGE_KEY]:true,conditionId:marker.id,markerPart:"frame"},layer:"ATTACHMENT",attachedTo:itemId,disableHit:true,width:frameSize,height:frameSize,shapeType:"RECTANGLE",style:{fillColor:"#454b54",fillOpacity:1,strokeColor:"#aeb4bd",strokeOpacity:1,strokeWidth:2,strokeDash:[]}};
  if(existingFrame){const old=existingFrame as Shape;const moved=Math.abs(old.position.x-x)>0.5||Math.abs(old.position.y-y)>0.5;const resized=old.width!==frameSize||old.height!==frameSize;if(moved||resized)await OBR.scene.items.updateItems([existingFrame],drafts=>{for(const draft of drafts){const shape=draft as unknown as Shape;shape.position={x,y};shape.width=frameSize;shape.height=frameSize;}});}else additions.push(frame);
  const existingText=markers.find(entry=>entry.id===textId);
  const textItem:Text={id:textId,lastModified:new Date().toISOString(),lastModifiedUserId:OBR.player.id,type:"TEXT",name:marker.name+" Condition Marker",visible:true,locked:true,createdUserId:OBR.player.id,zIndex:token.zIndex+2,position:{x,y},rotation:0,scale:{x:1,y:1},metadata:{[CONDITION_BADGE_KEY]:true,conditionId:marker.id,markerPart:"letter"},layer:"ATTACHMENT",attachedTo:itemId,disableHit:true,text:{plainText:marker.letter,richText:[{text:marker.letter}],type:"PLAIN",width:frameSize,height:frameSize,style:{fillColor:marker.color,fillOpacity:1,strokeColor:"#20252b",strokeOpacity:1,strokeWidth:1,textAlign:"CENTER",textAlignVertical:"MIDDLE",fontFamily:"Inter",fontSize,fontWeight:850,lineHeight:1,padding:0}}};
  if(existingText){const old=existingText as Text,oldStyle=old.text?.style;const moved=Math.abs(old.position.x-x)>0.5||Math.abs(old.position.y-y)>0.5;const changed=old.text?.plainText!==marker.letter||oldStyle?.fillColor!==marker.color||oldStyle?.fontSize!==fontSize||old.text?.width!==frameSize||old.text?.height!==frameSize;if(moved||changed)await OBR.scene.items.updateItems([existingText],drafts=>{for(const draft of drafts){const text=draft as unknown as Text;text.position={x,y};text.text.plainText=marker.letter;text.text.richText=[{text:marker.letter}];text.text.width=frameSize;text.text.height=frameSize;text.text.style.fillColor=marker.color;text.text.style.fontSize=fontSize;text.text.style.textAlign="CENTER";text.text.style.textAlignVertical="MIDDLE";text.text.style.padding=0;}});}else additions.push(textItem);
 }
 if(additions.length)await OBR.scene.items.addItems(additions);
 const stale=markers.filter(marker=>!wantedIds.has(marker.id));if(stale.length)await OBR.scene.items.deleteItems(stale.map(marker=>marker.id));
}
let activeSaveQueue:Promise<void>=Promise.resolve();
let activeWritePending=0;
let lastActiveWriteAt=0;
let displayWritePending=0;
let expectedDisplayValue:boolean|null=null;
async function saveActive(){
 if(!itemId)return;
 activeSaveQueue=activeSaveQueue.catch(error=>{console.error("Previous condition save failed",error);}).then(async()=>{
  const snapshot=active.map(condition=>({...condition}));
  activeWritePending++;lastActiveWriteAt=Date.now();
  try{
   await OBR.scene.items.updateItems([itemId],drafts=>{for(const d of drafts){d.metadata??={};d.metadata[CONDITIONS_KEY]=snapshot;}});
   lastActiveWriteAt=Date.now();
  }finally{activeWritePending--;}
 });
 await activeSaveQueue;
 await syncTokenBadge();status.textContent="Conditions saved and synced.";
}
async function toggle(c:PlayerCondition){
 active=active.some(x=>x.id===c.id)?active.filter(x=>x.id!==c.id):[...active,{...c}];render();
 try{await saveActive();}catch(error){status.textContent="Could not save. Check your permission.";console.error(error);}
}
async function clearAllConditions(){
 if(active.length===0)return;
 const count=active.length;
 if(!window.confirm("Clear all "+count+" active condition"+(count===1?"":"s")+" from this character?"))return;
 active=[];render();
 try{await saveActive();status.textContent="All conditions cleared and synced.";}
 catch(error){status.textContent="Could not clear conditions. Check your permission.";console.error(error);}
}
async function saveStandardColors(){
 await OBR.scene.setMetadata({[STANDARD_CONDITION_COLORS_KEY]:standardColors});
}
async function updateColor(c:PlayerCondition,color:string,kind:"standard"|"custom"){
 if(kind==="standard"){
  standardColors={...standardColors,[c.id]:color};
  active=active.map(x=>x.id===c.id?{...x,color}:x);
  render();
  try{await saveStandardColors();if(active.some(x=>x.id===c.id))await saveActive();status.textContent=c.name+" color updated for everyone.";}
  catch(error){status.textContent="Could not save color.";console.error(error);}
 }else{
  custom=custom.map(x=>x.id===c.id?{...x,defaultColor:x.defaultColor||x.color,color}:x);active=active.map(x=>x.id===c.id?{...x,color}:x);render();
  try{await OBR.scene.setMetadata({[CUSTOM_CONDITIONS_KEY]:custom});if(active.some(x=>x.id===c.id))await saveActive();status.textContent=c.name+" color updated for everyone.";}
  catch(error){status.textContent="Could not save color.";console.error(error);}
 }
}
async function updateCustomIcon(c:PlayerCondition,icon:string){
 const nextIcon=icon.trim()||"⭐";
 custom=custom.map(entry=>entry.id===c.id?{...entry,icon:nextIcon}:entry);
 active=active.map(entry=>entry.id===c.id?{...entry,icon:nextIcon}:entry);
 render();
 try{await OBR.scene.setMetadata({[CUSTOM_CONDITIONS_KEY]:custom});if(active.some(entry=>entry.id===c.id))await saveActive();else await syncTokenBadge();status.textContent=c.name+" icon updated for everyone.";}
 catch(error){status.textContent="Could not save icon.";console.error(error);}
}
async function deleteCustom(c:PlayerCondition){
 custom=custom.filter(x=>x.id!==c.id);active=active.filter(x=>x.id!==c.id);render();
 try{await OBR.scene.setMetadata({[CUSTOM_CONDITIONS_KEY]:custom});await saveActive();status.textContent=c.name+" deleted.";}
 catch(error){status.textContent="Could not delete condition.";console.error(error);}
}
async function setShowOnToken(value:boolean){
 if(!itemId)return;showOnToken=value;render();
 try{displayWritePending++;expectedDisplayValue=value;await OBR.scene.items.updateItems([itemId],drafts=>{for(const d of drafts){d.metadata??={};d.metadata[CONDITION_DISPLAY_KEY]=value;}});await syncTokenBadge();status.textContent=showOnToken?"Condition markers are visible beside this token.":"Condition markers are hidden. Conditions are still saved.";}
 catch(error){showOnToken=!value;render();status.textContent="Could not update display setting.";console.error(error);}finally{displayWritePending--;}
}
async function addCustom(name:string,color:string){
 const clean=name.trim(),id="custom-"+clean.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");if(!clean)return;
 if([...standard(),...custom].some(c=>c.id===id||c.name.toLowerCase()===clean.toLowerCase())){status.textContent="That condition already exists.";return;}
 const c:PlayerCondition={id,name:clean,color,defaultColor:color,icon:"⭐",custom:true};custom=[...custom,c];
 await OBR.scene.setMetadata({[CUSTOM_CONDITIONS_KEY]:custom});render();await toggle(c);
}
async function init(){
 if(!itemId){status.textContent="No character selected.";return;}
 await OBR.onReady(async()=>{
  const items=await OBR.scene.items.getItems(),item=items.find(i=>i.id===itemId);if(!item){status.textContent="Character not found in this scene.";return;}
  characterName=item.name||"Unnamed Character";
  const stored=item.metadata?.[CONDITIONS_KEY];active=Array.isArray(stored)?stored as PlayerCondition[]:[];
  showOnToken=item.metadata?.[CONDITION_DISPLAY_KEY]===true;
  const meta=await OBR.scene.getMetadata(),saved=meta[CUSTOM_CONDITIONS_KEY],savedColors=meta[STANDARD_CONDITION_COLORS_KEY];
  custom=Array.isArray(saved)?(saved as PlayerCondition[]).map(c=>({...c,defaultColor:c.defaultColor||c.color,icon:c.icon||"⭐"})):[];standardColors=savedColors&&typeof savedColors==="object"?savedColors as Record<string,string>:{};
  active=active.map(normalizeActiveCondition);
  render();await syncTokenBadge();
  OBR.scene.items.onChange(next=>{
   const current=next.find(i=>i.id===itemId);if(!current)return;
   const incoming=current.metadata?.[CONDITIONS_KEY];
   const incomingActive=Array.isArray(incoming)?incoming as PlayerCondition[]:[];
   const sameAsLocal=JSON.stringify(incomingActive)===JSON.stringify(active);
   if(!activeWritePending&&!(Date.now()-lastActiveWriteAt<700&&!sameAsLocal)){
    active=incomingActive.map(normalizeActiveCondition);
   }
   const incomingDisplay=current.metadata?.[CONDITION_DISPLAY_KEY]===true;
   if(!displayWritePending||incomingDisplay===expectedDisplayValue)showOnToken=incomingDisplay;
   render();void syncTokenBadge();
  });
  OBR.scene.onMetadataChange(next=>{const value=next[CUSTOM_CONDITIONS_KEY],colors=next[STANDARD_CONDITION_COLORS_KEY];custom=Array.isArray(value)?(value as PlayerCondition[]).map(c=>({...c,defaultColor:c.defaultColor||c.color,icon:c.icon||"⭐"})):[];standardColors=colors&&typeof colors==="object"?colors as Record<string,string>:{};active=active.map(normalizeActiveCondition);render();void syncTokenBadge();});
 });
}
el<HTMLButtonElement>("close").addEventListener("click",()=>void OBR.modal.close(CONDITION_MODAL_ID));
el<HTMLButtonElement>("clear-conditions").addEventListener("click",()=>void clearAllConditions());
el<HTMLInputElement>("show-on-token").addEventListener("change",event=>void setShowOnToken((event.currentTarget as HTMLInputElement).checked));
el<HTMLInputElement>("condition-search").addEventListener("input",event=>{conditionSearch=(event.currentTarget as HTMLInputElement).value;render();const search=el<HTMLInputElement>("condition-search");search.focus();search.setSelectionRange(search.value.length,search.value.length);});
document.addEventListener("keydown",event=>{if(event.key==="/"&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!(event.target instanceof HTMLInputElement)&&!(event.target instanceof HTMLTextAreaElement)){event.preventDefault();el<HTMLInputElement>("condition-search").focus();}if(event.key==="Escape"&&document.activeElement===el<HTMLInputElement>("condition-search")){el<HTMLInputElement>("condition-search").value="";conditionSearch="";render();}});
el<HTMLFormElement>("custom-form").addEventListener("submit",event=>{event.preventDefault();const name=el<HTMLInputElement>("custom-name"),color=el<HTMLInputElement>("custom-color");void addCustom(name.value,color.value).then(()=>{name.value="";}).catch(error=>{status.textContent="Could not create custom condition.";console.error(error);});});
void init();
