import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";

export function exportColors(css){
 const marker="/* VEYROST design system foundations";
 if(!css.includes(marker))throw new Error("Design foundation marker missing");
 const body=css.slice(css.indexOf(marker));
 const result={};
 const roles=["surface","surface-alt","canvas","text","muted","accent","border","focus","primary","on-primary","error","error-surface","success","success-surface","warning","warning-surface"];
 const selectors=[["dark","body[data-vr-ui]"],["light","html[data-platform-theme=light] body[data-vr-ui],\nbody[data-vr-ui=article]"]];
 for(const [name,selector] of selectors){
  const start=body.indexOf(selector+"{");
  if(start<0)throw new Error("Missing theme "+name);
  const declarations=body.slice(start+selector.length+1,body.indexOf("}",start));
  const values=new Map();
  for(const match of declarations.matchAll(/--vds-([a-z-]+):(#(?:[0-9a-f]{6}));/g)){
   if(values.has(match[1]))throw new Error("Duplicate token "+match[1]);
   values.set(match[1],match[2]);
  }
  if(values.size!==roles.length||roles.some(r=>!values.has(r)))throw new Error("Incomplete palette "+name);
  result[name]={$type:"color"};
  for(const role of roles){
   const hex=values.get(role);
   result[name][role]={$value:{colorSpace:"srgb",components:hex.slice(1).match(/../g).map(v=>parseInt(v,16)/255),alpha:1,hex}};
  }
 }
 return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const css=readFileSync(new URL("../assets/veyrost-portal-ui.css",import.meta.url),"utf8");
 process.stdout.write(JSON.stringify(exportColors(css),null,2)+"\n");
}
