import { supabase } from "./veyrost-auth-client.mjs";
import { AUTH_PENDING_NEXT_KEY, getPendingDestination, isConfirmedUser, safeNextPath } from "./veyrost-account-flow.mjs";

const root = document.documentElement;
const nextKey = AUTH_PENDING_NEXT_KEY;
const accountPath = "/account.html";
const currentPath = () => location.pathname + location.search + location.hash;

function safeNext(value) {
  return safeNextPath(value, location.origin);
}

function goToAccount(reason = "") {
  const destination = new URL(accountPath, location.origin);
  destination.searchParams.set("next", safeNext(currentPath()));
  if (reason) destination.searchParams.set("reason", reason);
  location.replace(destination.href);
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
    const { data, error } = await supabase.auth.getSession();
    const session = data?.session;
    if (error || !isConfirmedUser(session?.user)) {
      goToAccount(error ? "auth-unavailable" : "sign-in-required");
      return;
    }
    if (consumeVerifiedDestination()) return;
    root.classList.remove("veyrost-auth-pending");
    supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT" || (event === "USER_UPDATED" && !isConfirmedUser(nextSession?.user))) {
        goToAccount("session-ended");
      }
    });
  } catch {
    goToAccount("auth-unavailable");
  }
}

if (!location.pathname.endsWith(accountPath)) protectPage();
