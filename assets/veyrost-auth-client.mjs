import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

export const SUPABASE_URL = "https://ausqyjwouxfkbnzbyogf.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ALKlho-Snz1qsAADSyiB_Q_bTUQFGsL";
export const AUTH_STORAGE_KEY = "veyrost-orders-auth";

// One persistent auth client is shared by the account page, order portal and site gate.
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: "pkce",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storage: window.localStorage,
    storageKey: AUTH_STORAGE_KEY
  }
});
