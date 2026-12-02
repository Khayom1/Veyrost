import { getSafeRepositoryUrl } from "./project-directory.mjs";
export const PROJECT_COMPARE_LIMIT = 3;
function getLimit(value){return Number.isInteger(value)&&value>0?Math.min(value,3):PROJECT_COMPARE_LIMIT;}
function getComparableProjectMap(projects){
 if(!Array.isArray(projects))return new Map();
 const comparable=new Map();
 for(const project of projects){
  if(!project||typeof project!=="object"||typeof project.id!=="string"||!project.id.trim()||project.id.trim()!==project.id||project.visibility==="private"||!getSafeRepositoryUrl(project.url))continue;
  comparable.set(project.id,project);
 }
 return comparable;
}
export function normalizeComparisonIds(ids,projects,limit=PROJECT_COMPARE_LIMIT){
 if(!Array.isArray(ids))return [];
 const allowed=getComparableProjectMap(projects),max=getLimit(limit),seen=new Set(),normalized=[];
 for(const id of ids){if(typeof id!=="string"||!allowed.has(id)||seen.has(id))continue;seen.add(id);normalized.push(id);if(normalized.length>=max)break;}
 return normalized;
}
export function toggleComparisonId(ids,projectId,projects,limit=PROJECT_COMPARE_LIMIT){
 const current=normalizeComparisonIds(ids,projects,limit);
 if(typeof projectId!=="string"||!getComparableProjectMap(projects).has(projectId))return {ids:current,action:"invalid"};
 if(current.includes(projectId))return {ids:current.filter(id=>id!==projectId),action:"removed"};
 if(current.length>=getLimit(limit))return {ids:current,action:"limit"};
 return {ids:[...current,projectId],action:"added"};
}
export function resolveComparisonProjects(ids,projects){
 const normalized=normalizeComparisonIds(ids,projects),byId=getComparableProjectMap(projects);
 return normalized.map(id=>byId.get(id)).filter(Boolean);
}
