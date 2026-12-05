import { supabase } from "./veyrost-auth-client.mjs";
import { AUTH_PENDING_NEXT_KEY, getPendingDestination, isConfirmedUser, safeNextPath, serializePendingDestination } from "./veyrost-account-flow.mjs";

const root = document.documentElement;
const nextKey = AUTH_PENDING_NEXT_KEY;
const accountPath = "/account.html";
const currentPath = () => location.pathname + location.search + location.hash;

function safeNext(value) {
  return safeNextPath(value, location.origin);
}

function goToAccount() {
  try {
    localStorage.setItem(nextKey, serializePendingDestination(currentPath(), Date.now(), location.origin));
  } catch {}
  location.replace(accountPath);
}

function consumeVerifiedDestination() {
  if (!location.pathname.endsWith("/orders.html")) return false;
  let raw = null;
  try { raw = localStorage.getItem(nextKey); } catch {}
  const target = getPendingDestination(raw, Date.now(), location.origin);
  if (!target) {
    try { localStorage.removeItem(nextKey); } catch {}
    return false;
  }
  try { localStorage.removeItem(nextKey); } catch {}
  if (target !== currentPath()) {
    location.replace(target);
    return true;
  }
  return false;
}

async function protectPage() {
  root.classList.add("veyrost-auth-pending");
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !isConfirmedUser(data?.user)) {
      goToAccount();
      return;
    }
    const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error || (assurance.data.nextLevel === "aal2" && assurance.data.currentLevel !== "aal2")) { goToAccount(); return; }
    if (consumeVerifiedDestination()) return;
    root.classList.remove("veyrost-auth-pending");
    supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT" || !isConfirmedUser(nextSession?.user)) {
        goToAccount();
      }
    });
  } catch {
    goToAccount();
  }
}

if (!location.pathname.endsWith(accountPath)) protectPage();
