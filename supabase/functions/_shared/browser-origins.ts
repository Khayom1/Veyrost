const productionOrigin = "https://veyrost.com";
const retiredOrigins = new Set(["https://veyrost.is-a.dev", "https://khayom1.github.io"]);

export function allowedBrowserOrigin(origin: string | null, configured: string | undefined): string | null {
  if (!origin || origin === "null" || retiredOrigins.has(origin)) return null;
  if (!configured?.trim()) return origin === productionOrigin ? origin : null;
  return configured.split(",").some(entry => entry.trim() === origin) ? origin : null;
}
