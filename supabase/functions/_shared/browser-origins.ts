const productionOrigin = "https://veyrost.com";
const retiredOrigins = new Set(["https://veyrost.is-a.dev", "https://khayom1.github.io"]);

export function allowedBrowserOrigin(origin: string | null, configured: string | undefined): string | null {
  if (!origin || origin === "null" || retiredOrigins.has(origin) || origin.length>512) return null;
  try {
    const parsed=new URL(origin);
    const local=parsed.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(parsed.hostname);
    if(parsed.origin!==origin||(parsed.protocol!=="https:"&&!local))return null;
  }catch{return null;}
  if (!configured?.trim()) return origin === productionOrigin ? origin : null;
  return configured.split(",").some(entry => entry.trim() === origin) ? origin : null;
}
