// This module contains portable project resource metadata, NEVER credentials.
export const RESOURCE_PATH=".veyrost/resources.json";
export const PROVIDERS=[
["supabase","Supabase","database",["SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY"]],
["neon","Neon","database",["DATABASE_URL"]],
["postgres","PostgreSQL","database",["DATABASE_URL"]],
["mysql","MySQL","database",["DATABASE_URL"]],
["mongodb","MongoDB","database",["MONGODB_URI"]],
["redis","Redis","database",["REDIS_URL"]],
["cloudflare","Cloudflare","hosting",["CLOUDFLARE_API_TOKEN"]],
["vercel","Vercel","hosting",["VERCEL_TOKEN"]],
["netlify","Netlify","hosting",["NETLIFY_AUTH_TOKEN"]],
["render","Render","hosting",["RENDER_API_KEY"]],
["railway","Railway","hosting",["RAILWAY_TOKEN"]],
["aws","AWS","cloud",["AWS_ACCESS_KEY_ID","AWS_SECRET_ACCESS_KEY"]],
["gcp","Google Cloud","cloud",["GOOGLE_CLOUD_CREDENTIALS"]],
["azure","Microsoft Azure","cloud",["AZURE_CLIENT_SECRET"]],
["github","GitHub","source",["GITHUB_TOKEN"]],
["gitlab","GitLab","source",["GITLAB_TOKEN"]],
["openai","OpenAI","ai",["OPENAI_API_KEY"]],
["anthropic","Anthropic","ai",["ANTHROPIC_API_KEY"]],
["gemini","Google Gemini","ai",["GEMINI_API_KEY"]],
["s3","S3-compatible storage","storage",["S3_ACCESS_KEY_ID","S3_SECRET_ACCESS_KEY"]],
["brevo","Brevo","email",["BREVO_API_KEY"]],
["https","External HTTPS API","api",["EXTERNAL_API_KEY"]],
["server","External server / VPS","server",["SERVER_CREDENTIAL"]],
["mcp","MCP service","ai",["MCP_ACCESS_TOKEN"]]
];
export const ENVIRONMENTS=["development","staging","production"];
export function validateResources(value){
 if(!value||Object.keys(value).sort().join(",")!=="resources,version"||value.version!==1||!Array.isArray(value.resources)||value.resources.length>24)return null;
 const result=[],seen=new Set(),names=new Set();
 for(const item of value.resources){
  if(!item||Object.keys(item).sort().join(",")!=="alias,environment,provider,references"||!PROVIDERS.some(p=>p[0]===item.provider)||!ENVIRONMENTS.includes(item.environment)||typeof item.alias!=="string"||! /^[a-z][a-z0-9-]{0,31}$/.test(item.alias)||!Array.isArray(item.references)||item.references.length<1||item.references.length>4)return null;
  const key=item.environment+":"+item.alias;if(seen.has(key))return null;seen.add(key);
  const refs=[];
  for(const ref of item.references){if(typeof ref!=="string"||! /^[A-Z][A-Z0-9_]{0,47}$/.test(ref)||names.has(item.environment+":"+ref))return null;names.add(item.environment+":"+ref);refs.push(ref)}
  result.push({provider:item.provider,alias:item.alias,environment:item.environment,references:refs});
 }
 return {version:1,resources:result};
}
export function makeEnvExample(config,environment){
 const valid=validateResources(config);if(!valid||!ENVIRONMENTS.includes(environment))return null;
 return "# Reference names only. Do not commit actual secret values.\n"+valid.resources.filter(x=>x.environment===environment).flatMap(x=>x.references.map(ref=>ref+"=")).join("\n")+"\n";
}
