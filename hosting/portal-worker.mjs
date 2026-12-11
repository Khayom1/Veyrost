import { routes, storagePaths } from "./portal-routes.mjs";
import { allowedPortalAsset } from "./portal-assets.mjs";
import { protectedDocument, documentPolicy, sensitivePermissions, localBriefDocument, localBriefPolicy, localHelpDocument, localHelpPolicy, localStatusDocument, localStatusPolicy, localPrivacyDocument, localPrivacyPolicy } from "./portal-security.mjs";

// Bound decoded static HTML before computing the protected document policy.
export const PROTECTED_HTML_MAX_BYTES = 512 * 1024;
const DEADLINE_MS = 5000;
export async function readProtectedHtml(response, signal, { deadlineMs = DEADLINE_MS } = {}) {
  if (!Number.isInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > DEADLINE_MS) throw new Error('Invalid document deadline');
  const body = response.body;
  let reader, timer, onAbort, finished = false, stopped = false;
  const expiresAt = performance.now() + deadlineMs;
  const check = () => {
    if (stopped || signal?.aborted || performance.now() >= expiresAt) throw new Error('Document unavailable');
  };
  try {
    check();
    if (!body) throw new Error('Missing document');
    // Length describes the transferred representation, not decoded compressed bytes.
    const length = response.headers.get('content-length');
    const encoding = (response.headers.get('content-encoding') || 'identity').trim().toLowerCase();
    const declared = length === null ? null : /^\d+$/.test(length) ? Number(length) : NaN;
    if (declared !== null && (!Number.isSafeInteger(declared) || (encoding === 'identity' && (declared < 1 || declared > PROTECTED_HTML_MAX_BYTES)))) throw new Error('Invalid document length');
    reader = body.getReader();
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Document unavailable')), deadlineMs);
    });
    const aborted = new Promise((_, reject) => {
      if (!signal) return;
      onAbort = () => reject(new Error('Document unavailable'));
      signal.addEventListener('abort', onAbort, { once: true });
      if (signal.aborted) onAbort();
    });
    const consume = async () => {
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let size = 0, reads = 0, html = '';
      for (;;) {
        check();
        if (++reads % 256 === 0) { await new Promise(resolve => setTimeout(resolve, 0)); check(); }
        const { done, value } = await reader.read();
        check();
        if (done) { finished = true; break; }
        if (!(value instanceof Uint8Array)) throw new Error('Invalid document');
        size += value.byteLength;
        if (size > PROTECTED_HTML_MAX_BYTES) throw new Error('Document exceeds limit');
        html += decoder.decode(value, { stream: true });
      }
      if (encoding === 'identity' && declared !== null && size !== declared) throw new Error('Incomplete document');
      html += decoder.decode();
      check();
      if (!html.length) throw new Error('Missing document');
      return html;
    };
    return await Promise.race([consume(), deadline, aborted]);
  } finally {
    stopped = true;
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener('abort', onAbort);
    if (!finished) { try { void (reader ? reader.cancel() : body?.cancel())?.catch(() => {}); } catch {} }
    if (reader) { try { reader.releaseLock(); } catch {} }
  }
}

const apex = "veyrost.com";
// A missing allowlisted asset is a release/service failure, not a genuine unknown URL.
function unavailable(request,headers){
 const result=new Headers(headers);
 result.set("Cache-Control","no-store");
 result.set("X-Robots-Tag","noindex, nofollow");
 result.set("Retry-After","60");
 result.set("Content-Type","text/plain; charset=utf-8");
 result.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
 result.set("Referrer-Policy","no-referrer");
 return new Response(request.method==="HEAD"?null:"VEYROST — temporarily unavailable. Please try again later.",{status:503,headers:result});
}
// Do not let a failed provider stream delay the fail-closed response.
function discardBody(response){
  try{void response?.body?.cancel().catch(()=>{});}catch{/* No provider details. */}
}
// Static storage needs only representation negotiation, not browser credentials or navigation context.
const staticRequestHeaders = ["accept-encoding","range","if-range","if-none-match","if-modified-since","if-match","if-unmodified-since"];
function staticAssetRequest(url,request){
 const target=new URL(url);target.search="";target.hash="";
 const headers=new Headers();
 for(const name of staticRequestHeaders){const value=request.headers.get(name);if(value!==null)headers.set(name,value);}
 return new Request(target,{method:request.method,headers,signal:request.signal});
}
const isHtml=response=>(response?.headers.get("content-type")||"").split(";",1)[0].trim().toLowerCase()==="text/html"&&!response.headers.has("content-range");

 // Bound provider header latency separately from the protected HTML read deadline.
 export async function fetchPortalAsset(fetcher,request,{deadlineMs=DEADLINE_MS}={}){
  if(!Number.isInteger(deadlineMs)||deadlineMs<1||deadlineMs>DEADLINE_MS)throw Error('Invalid asset deadline');
  const signal=request.signal,controller=new AbortController(),expiresAt=performance.now()+deadlineMs;
  let timer,onAbort,stopped=false,accepted=false,response;
  const unavailable=()=>Error('Asset unavailable');
  const expired=()=>stopped||signal.aborted||performance.now()>=expiresAt;
  try{
   if(expired())throw unavailable();
   const forwarded=new Request(request,{signal:AbortSignal.any([signal,controller.signal])});
   const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(unavailable()),deadlineMs)});
   const aborted=new Promise((_,reject)=>{
    onAbort=()=>reject(unavailable());signal.addEventListener('abort',onAbort,{once:true});if(signal.aborted)onAbort();
   });
   const work=(async()=>{
    const asset=await fetcher(forwarded);
    if(expired()){discardBody(asset);throw unavailable()}
    response=asset;return asset;
   })();
   const asset=await Promise.race([work,deadline,aborted]);
   if(expired())throw unavailable();
   accepted=true;return asset;
  }finally{
   clearTimeout(timer);if(onAbort)signal.removeEventListener('abort',onAbort);
   if(!accepted){stopped=true;controller.abort();discardBody(response)}
  }
 }

const privatePage = /^\/(?:account|orders|dashboard|moderator|studio)(?:\.html)?\/?$/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const preview = ![apex, "www." + apex].includes(url.hostname);
    const path = url.pathname;
    const localBrief = localBriefDocument.test(path);
    const localHelp = localHelpDocument.test(path);
    const localStatus = localStatusDocument.test(path);
    const localPrivacy = localPrivacyDocument.test(path);
    const headers = new Headers({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "SAMEORIGIN", "Content-Security-Policy": "frame-ancestors 'self'; object-src 'none'; base-uri 'self'", "Referrer-Policy": privatePage.test(path) ? "no-referrer" : "strict-origin-when-cross-origin" });
    if (localBrief || localHelp || localStatus || localPrivacy) {
      headers.set("Content-Security-Policy", localPrivacy ? localPrivacyPolicy : localStatus ? localStatusPolicy : localHelp ? localHelpPolicy : localBriefPolicy);
      headers.set("Permissions-Policy", sensitivePermissions);
      headers.set("Referrer-Policy", "no-referrer");
    }
    if (preview || privatePage.test(path)) headers.set("X-Robots-Tag", "noindex, nofollow");
    // Keep old image links working, but retire that exact cached image from Search.
    if (path === "/assets/veyrost-emblem.png" && !preview) headers.set("X-Robots-Tag", "noindex");
    if (privatePage.test(path)) headers.set("Cache-Control", "private, no-store");
    // Older emails and OAuth clients may carry credentials in a fragment, invisible at the edge.
    const callback = path === "/account.html";
    const route = callback ? path : routes.get(path) ??
      (privatePage.test(path) ? path.toLowerCase().replace(/(?:\.html)?\/?$/, "") :
        storagePaths.has(path + "/") ? path + "/" :
        path.endsWith("/") && storagePaths.has(path.slice(0, -1)) ? path.slice(0, -1) : path);
    if (url.hostname === "www." + apex || route !== path) {
      if (!preview) url.host = apex;
      url.protocol = "https:";
      url.pathname = route;
      headers.set("Location", url.href);
      return new Response(null, { status: 308, headers });
    }
    url.pathname = storagePaths.get(path) ?? path;
    if (url.pathname === "/404.html" || !allowedPortalAsset(url.pathname)) {
      url.pathname = "/404.html"; url.search = "";
      let missing,html=null,validErrorDocument=false;
      try{
        const errorRequest=staticAssetRequest(url,request);
        for(const name of ["range","if-range","if-none-match","if-modified-since","if-match","if-unmodified-since"])errorRequest.headers.delete(name);
        missing=await fetchPortalAsset(req=>env.ASSETS.fetch(req),errorRequest);
        if(missing?.status===200&&isHtml(missing)){
          if(request.method==="GET")html=await readProtectedHtml(missing,request.signal);
          else discardBody(missing);
          validErrorDocument=true;
        }else discardBody(missing);
      }catch{/* Preserve genuine unknown-route 404 without exposing provider data. */}
      const result = new Headers(headers);
      result.set("Content-Type", validErrorDocument?"text/html; charset=utf-8":"text/plain; charset=utf-8");
      result.set("Cache-Control", "no-store");
      result.set("X-Robots-Tag", "noindex, nofollow");
      if(!validErrorDocument)result.set("Content-Security-Policy","default-src 'none'; frame-ancestors 'self'; base-uri 'none'");
      return new Response(request.method==="HEAD"?null:html??"VEYROST — page not found.",{status:404,headers:result});
    }
    // Protected HTML is transformed before delivery; never serve a cached or partial
    // representation that would bypass the full document's computed script policy.
    const protectedPage = protectedDocument.test(path);
    const upstream = staticAssetRequest(url,request);
    if(protectedPage){
      for(const name of ["range","if-range","if-none-match","if-modified-since","if-match","if-unmodified-since"])upstream.headers.delete(name);
    }
    let asset;
    try{asset=await fetchPortalAsset(req=>env.ASSETS.fetch(req),upstream);}catch{return unavailable(request,headers);}
    if(!asset||!(asset.ok||asset.status===304)|| (protectedPage&&(asset.status!==200||!isHtml(asset)))){
      discardBody(asset);
      return unavailable(request,headers);
    }
    let body = asset.body;
    const result = new Headers(asset.headers);
    // Asset storage is not a session issuer or a CORS authority for the portal.
    for (const name of ["set-cookie","set-cookie2","www-authenticate","proxy-authenticate","access-control-allow-origin","access-control-allow-credentials","access-control-allow-headers","access-control-allow-methods","access-control-expose-headers","access-control-max-age"]) result.delete(name);
    // Keep multilingual plain-text public media material readable in browsers.
    if (path === "/press-kit.md" && asset.status === 200) {
      result.set("Content-Type", "text/plain; charset=utf-8");
    }
    if (protectedPage) {
      result.set("Content-Type", "text/html; charset=utf-8");
      result.set("Permissions-Policy", sensitivePermissions);
      if (request.method === "GET") {
        let html,policy;
        try{html=await readProtectedHtml(asset,request.signal);policy=await documentPolicy(html,path);}catch{return unavailable(request,headers);}
        result.set("Content-Security-Policy",policy);
        body = html;
      }
      // GET transforms the stored representation; HEAD must not advertise its stale validators.
      for (const name of ["content-length","content-encoding","etag","last-modified","accept-ranges","content-digest","repr-digest","digest","content-md5"]) result.delete(name);
    }
    for (const [name, value] of headers) if (name !== "content-security-policy" || !(protectedPage && request.method === "GET")) result.set(name, value);
    result.set("Referrer-Policy", privatePage.test(path) || localBrief || localHelp || localStatus || localPrivacy ? "no-referrer" : "strict-origin-when-cross-origin");
    if (request.method === "HEAD") discardBody(asset);
    return new Response(request.method === "HEAD" ? null : body, { status: asset.status, headers: result });
  }
};
