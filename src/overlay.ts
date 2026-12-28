import OBR from "@owlbear-rodeo/sdk";
import {TURN_METADATA_KEY,isActiveTurn} from "./constants";
import "./overlay.css";
const root=document.querySelector<HTMLElement>("#turn-overlay")!;const image=document.querySelector<HTMLImageElement>("#character-image")!;const name=document.querySelector<HTMLElement>("#character-name")!;
function render(m:Record<string,unknown>){const t=m[TURN_METADATA_KEY];if(!isActiveTurn(t)){root.classList.add("is-hidden");return;}name.textContent=t.name||"Unknown Character";if(t.imageUrl){image.src=t.imageUrl;image.classList.remove("is-hidden");}else{image.removeAttribute("src");image.classList.add("is-hidden");}root.classList.remove("is-hidden");}
OBR.onReady(async()=>{render(await OBR.scene.getMetadata());OBR.scene.onMetadataChange(render);});