import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

export const SUPABASE_URL = "https://ausqyjwouxfkbnzbyogf.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ALKlho-Snz1qsAADSyiB_Q_bTUQFGsL";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce",
    storage: window.localStorage,
    storageKey: "veyrost-orders-auth"
  }
});
