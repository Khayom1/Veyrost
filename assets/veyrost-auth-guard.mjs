import { supabase } from "./veyrost-auth-client.mjs";

const root = document.documentElement;
const nextKey = "veyrost-auth-next";
const accountPath = "/account.html";
const currentPath = () => location.pathname + location.search + location.hash;

function safeNext(value) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return "/index.html";
  try {
    const target = new URL(value, location.origin);
    if (target.origin !== location.origin || target.pathname === accountPath) return "/index.html";
    return target.pathname + target.search + target.hash;
  } catch { return "/index.html"; }
}

function goToAccount(reason = "") {
  const destination = new URL(accountPath, location.origin);
  destination.searchParams.set("next", safeNext(currentPath()));
  if (reason) destination.searchParams.set("reason", reason);
  location.replace(destination.href);
}

function consumeVerifiedDestination() {
  if (!location.pathname.endsWith("/orders.html")) return false;
  let value;
  try { value = JSON.parse(localStorage.getItem(nextKey) || "null"); } catch { value = null; }
  if (!value || typeof value.path !== "string" || !Number.isFinite(value.createdAt) || Date.now() - value.createdAt > 48 * 60 * 60 * 1000) {
    try { localStorage.removeItem(nextKey); } catch {}
    return false;
  }
  try { localStorage.removeItem(nextKey); } catch {}
  const target = safeNext(value.path);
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
    if (error || !session?.user || !session.user.email_confirmed_at) {
      goToAccount(error ? "auth-unavailable" : "sign-in-required");
      return;
    }
    if (consumeVerifiedDestination()) return;
    root.classList.remove("veyrost-auth-pending");
    supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT" || (event === "USER_UPDATED" && !nextSession?.user?.email_confirmed_at)) {
        goToAccount("session-ended");
      }
    });
  } catch {
    goToAccount("auth-unavailable");
  }
}

if (!location.pathname.endsWith(accountPath)) protectPage();
