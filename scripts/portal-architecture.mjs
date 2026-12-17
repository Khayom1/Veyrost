import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { routes, storagePaths, pageFiles, privateRoutes, demoRoutes, indexableRoutes, localeGroups, routeClassification } from "../hosting/portal-routes.mjs";
import { portalAssets } from "../hosting/portal-assets.mjs";

const origin="https://veyrost.com";
function attributes(tag){
 const out=new Map();
 for(const m of tag.matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))out.set(m[1].toLowerCase(),m[2]??m[3]??m[4]);
 return out;
}
export async function auditPortalArchitecture(root){
 const findings=[];
 const add=(code,path)=>findings.push({code,path});
 if(new Set(pageFiles).size!==pageFiles.length||routes.size!==storagePaths.size)add("duplicate_route","registry");
 if(new Set(portalAssets).size!==portalAssets.length)add("duplicate_asset","registry");
 const declared=[...privateRoutes,...demoRoutes,...indexableRoutes];
 if(new Set(declared).size!==declared.length||declared.length!==storagePaths.size||declared.some(path=>!storagePaths.has(path)))add("route_partition","registry");
 const xml=await readFile(resolve(root,"sitemap.xml"),"utf8");
 const actual=new Set();
 for(const match of xml.matchAll(/<loc>([^<]+)<\/loc>/g)){
   let url;try{url=new URL(match[1]);}catch{add("invalid_sitemap_url",match[1]);continue;}
   if(url.origin!==origin||url.search||url.hash||url.username||url.password){add("noncanonical_sitemap_url",match[1]);continue;}
   if(actual.has(url.pathname))add("duplicate_sitemap_route",url.pathname);
   actual.add(url.pathname);
   if(routeClassification(url.pathname)!=="public"||!storagePaths.has(url.pathname))add("unexpected_sitemap_route",url.pathname);
 }
 for(const path of indexableRoutes)if(!actual.has(path))add("missing_public_route",path);
 for(const [path,file] of storagePaths){
   const html=await readFile(resolve(root,file.slice(1)),"utf8");
   const head=html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1]||"";
   const robots=[...head.matchAll(/<meta\b[^>]*>/gi)].map(m=>attributes(m[0])).filter(a=>["robots","googlebot","bingbot"].includes((a.get("name")||"").toLowerCase())).map(a=>(a.get("content")||"").toLowerCase().split(/[\s,]+/)).flat();
   const noindex=robots.includes("noindex")||robots.includes("none");
   if(routeClassification(path)==="public"&&noindex)add("public_route_noindex",path);
   if(routeClassification(path)!=="public"&&!noindex)add("nonpublic_route_missing_noindex",path);
 }
 const grouped=new Set();
 for(const group of localeGroups){
   for(const [language,file] of Object.entries(group)){
     const path=routes.get(file);
     if(!path||routeClassification(path)!=="public"||grouped.has(path))add("invalid_locale_group",file);
     grouped.add(path);
     if(!["en","ru","tg"].includes(language))add("invalid_locale_language",file);
   }
 }
 return {published:storagePaths.size,indexable:indexableRoutes.length,private:privateRoutes.length,demo:demoRoutes.length,localeGroups:localeGroups.length,findings};
}
