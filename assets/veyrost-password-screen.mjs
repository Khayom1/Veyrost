// Check only a password the user is about to set. No persistence or telemetry.
const rangeOrigin = "https://api.pwnedpasswords.com/range/";
const maxBytes = 512 * 1024;
const unavailable = "passwordCheckUnavailable";

function discard(body) {
  try { void body?.cancel().catch(() => {}); } catch { /* best effort */ }
}

async function boundedRange(response, signal, expires) {
  const expired=()=>signal.aborted||performance.now()>=expires;
  if (expired() || response?.status !== 200 || !/^text\/plain(?:\s*;|$)/i.test(response.headers.get("content-type") || "") || !response.body) {
    discard(response?.body);
    return null;
  }
  let reader, onAbort, finished=false, stopped=false;
  try {
    reader=response.body.getReader();
    const active=reader;
    const interrupted=new Promise(resolve=>{
      onAbort=()=>resolve(null);
      signal.addEventListener("abort",onAbort,{once:true});
      if(signal.aborted)onAbort();
    });
    const consume=async()=>{
      const decoder=new TextDecoder("utf-8",{fatal:true});
      let bytes=0,result="",chunks=0;
      while(!stopped&&!expired()){
        if(++chunks%256===0){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(stopped||expired())return null;
        }
        const {value,done}=await active.read();
        if(stopped||expired())return null;
        if(done){finished=true;return result+decoder.decode();}
        if(!(value instanceof Uint8Array))return null;
        bytes+=value.byteLength;
        if(bytes>maxBytes)return null;
        result+=decoder.decode(value,{stream:true});
      }
      return null;
    };
    return await Promise.race([consume(),interrupted]);
  } catch { return null; }
  finally {
    stopped=true;
    if(onAbort)signal.removeEventListener("abort",onAbort);
    if(reader){
      if(!finished){try{void reader.cancel().catch(()=>{});}catch{/* best effort */}}
      try{reader.releaseLock();}catch{/* already released */}
    }else discard(response.body);
  }
}

function interpretRange(body, suffix) {
  if (!body) return unavailable;
  const rows = body.replace(/\r?\n$/, "").split(/\r?\n/);
  const seen = new Set();
  let found = false;
  for (const row of rows) {
    const record = /^([A-F0-9]{35}):(0|[1-9][0-9]{0,14})$/.exec(row);
    if (!record || seen.has(record[1])) return unavailable;
    seen.add(record[1]);
    if (record[1] === suffix && record[2] !== "0") found = true;
  }
  return found ? "passwordCompromised" : "";
}

// SHA-1 here is only the Pwned Passwords lookup format, never password storage.
export async function screenNewPassword(password, { request = globalThis.fetch, timeoutMs = 3500 } = {}) {
  if (typeof password !== "string" || !password) return unavailable;
  if (!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000) return unavailable;
  const expires=performance.now()+timeoutMs;
  const deadline = new AbortController();
  let timer;
  try {
    const operation = async () => {
      const digest = await globalThis.crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
      const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("").toUpperCase();
      if (deadline.signal.aborted || performance.now() >= expires) return unavailable;
      const response = await request(rangeOrigin + hash.slice(0,5), {
        method:"GET", headers:{"Add-Padding":"true"}, cache:"no-store", credentials:"omit",
        redirect:"error", referrerPolicy:"no-referrer", signal:deadline.signal
      });
      const body=await boundedRange(response, deadline.signal, expires);
      return deadline.signal.aborted || performance.now()>=expires ? unavailable : interpretRange(body, hash.slice(5));
    };
    const stopped = new Promise(resolve => {
      timer = setTimeout(() => { deadline.abort(); resolve(unavailable); }, timeoutMs);
    });
    return await Promise.race([operation(), stopped]);
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timer);
    deadline.abort();
  }
}
