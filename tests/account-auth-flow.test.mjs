import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  AUTH_PENDING_TTL_MS,
  authErrorKey,
  authRedirectErrorKey,
  getPendingDestination,
  isConfirmedUser,
  isOAuthProviderEnabled,
  isValidEmail,
  normalizeEmail,
  safeNextPath,
  serializePendingDestination,
  validateAccountForm,
} from "../assets/veyrost-account-flow.mjs";

const ORIGIN = "https://veyrost.is-a.dev";

test("email normalization and validation are deterministic", () => {
  assert.equal(normalizeEmail("  USER@Example.COM  "), "user@example.com");
  assert.equal(isValidEmail(" user@example.com "), true);
  assert.equal(isValidEmail("user@localhost"), false);
  assert.equal(isValidEmail("user @example.com"), false);
  assert.equal(isValidEmail("x".repeat(250) + "@example.com"), false);
});

test("registration validation requires a valid email, password and full name", () => {
  assert.equal(validateAccountForm({ email: "bad", password: "password123" }), "emailRequired");
  assert.equal(validateAccountForm({ email: "user@example.com", password: "short" }), "passwordRequired");
  assert.equal(validateAccountForm({ email: "user@example.com", password: "password123", mode: "register", fullName: "A", confirmPassword: "password123" }), "nameRequired");
  assert.equal(validateAccountForm({ email: "user@example.com", password: "password123", mode: "register", fullName: "User Name" }), "");
  assert.equal(validateAccountForm({ email: "user@example.com", password: "password123", mode: "register", fullName: "User Name", confirmPassword: "different123" }), "", "registration uses one password field rather than asking users to repeat it");
});

test("post-auth redirects remain on the VEYROST origin", () => {
  assert.equal(safeNextPath("/orders.html?tab=active#latest", ORIGIN), "/orders.html?tab=active#latest");
  assert.equal(safeNextPath("https://evil.example/path", ORIGIN), "/index.html");
  assert.equal(safeNextPath("//evil.example/path", ORIGIN), "/index.html");
  assert.equal(safeNextPath("/\\\\evil.example/path", ORIGIN), "/index.html");
  assert.equal(safeNextPath("/safe/..//example.org", ORIGIN), "/index.html");
  assert.equal(safeNextPath("/account", ORIGIN), "/index.html");
  assert.equal(safeNextPath("/account.html?next=/orders.html", ORIGIN), "/index.html");
});

test("pending destination is serialized without exposing it in the account URL", () => {
  const now = 1_800_000_000_000;
  const record = JSON.parse(serializePendingDestination("/orders.html?filter=open", now, ORIGIN));
  assert.deepEqual(record, { path: "/orders.html?filter=open", createdAt: now });
  const fallback = JSON.parse(serializePendingDestination("https://evil.example/path", now, ORIGIN));
  assert.equal(fallback.path, "/index.html");
});

test("pending destination expires and rejects malformed storage", () => {
  const now = 1_800_000_000_000;
  const saved = JSON.stringify({ path: "/orders.html", createdAt: now });
  assert.equal(getPendingDestination(saved, now, ORIGIN), "/orders.html");
  assert.equal(getPendingDestination(saved, now + AUTH_PENDING_TTL_MS + 1, ORIGIN), null);
  assert.equal(getPendingDestination("{broken", now, ORIGIN), null);
  assert.equal(getPendingDestination(JSON.stringify({ path: "https://evil.example", createdAt: now }), now, ORIGIN), "/index.html");
});

test("authentication errors map to recoverable localized states", () => {
  assert.equal(authErrorKey({ code: "email_not_confirmed" }), "emailNotConfirmed");
  assert.equal(authErrorKey({ message: "Email link is invalid or has expired" }), "confirmationExpired");
  assert.equal(authErrorKey({ status: 429, message: "Too many requests" }), "rateLimited");
  assert.equal(authErrorKey({ code: "invalid_login_credentials" }), "invalidCredentials");
  assert.equal(authErrorKey({ message: "Failed to fetch" }), "networkError");
  assert.equal(authErrorKey({ code: "user_already_exists" }), "registrationNotice");
  assert.equal(authErrorKey({ message: "Unsupported provider: provider is not enabled" }), "googleUnavailable");
  assert.equal(authErrorKey({ code: "access_denied" }), "authCancelled");
  assert.equal(authRedirectErrorKey("?error=access_denied", ""), "authCancelled");
  assert.equal(authRedirectErrorKey("?error_code=otp_expired", ""), "confirmationExpired");
  assert.equal(authRedirectErrorKey("", ""), "");
});

test("only confirmed Supabase users unlock the platform", () => {
  assert.equal(isConfirmedUser({ email_confirmed_at: "2026-12-05T00:00:00Z" }), true);
  assert.equal(isConfirmedUser({ confirmed_at: "2026-12-05T00:00:00Z" }), true);
  assert.equal(isConfirmedUser({ email: "user@example.com" }), false);
  assert.equal(isConfirmedUser(null), false);
  assert.equal(isConfirmedUser({is_anonymous:true,email_confirmed_at:"2026-12-05T00:00:00Z"}),false);
  for(const value of [true,123,{},[]," ",""])assert.equal(isConfirmedUser({email_confirmed_at:value}),false);
  assert.equal(isConfirmedUser({is_anonymous:false,email_confirmed_at:"2026-12-05T00:00:00Z"}),true);
});

test("account page uses shared PKCE auth, validated registration, confirmation recovery and neutral signup messaging", async () => {
  const account = await readFile(new URL("../account.html", import.meta.url), "utf8");
  const client = await readFile(new URL("../assets/veyrost-auth-client.mjs", import.meta.url), "utf8");
  const guard = await readFile(new URL("../assets/veyrost-auth-guard.mjs", import.meta.url), "utf8");
  const styles = await readFile(new URL("../assets/veyrost-account.css", import.meta.url), "utf8");
  assert.match(account, /veyrost-account-flow\.mjs/);
  assert.match(account, /validateAccountForm/);
  assert.doesNotMatch(account, /confirm-password|confirm-wrap/);
  assert.match(account, /password-toggle/);
  assert.match(account, /captureLegacyDestination/);
  assert.match(account, /history\.replaceState/);
  assert.match(account, /params\.delete\("next"\)/);
  assert.match(guard, /getPendingDestination/);
  assert.match(guard, /isConfirmedUser/);
  assert.match(guard, /safeNextPath/);
  assert.match(guard, /serializePendingDestination/);
  assert.doesNotMatch(guard, /searchParams\.set\(["\x27](?:next|reason)/);
  assert.match(account, /data:\{full_name:name\}/);
  assert.match(account, /supabase\.auth\.signUp/);
  assert.match(account, /supabase\.auth\.signInWithPassword/);
  assert.match(account, /supabase\.auth\.resend/);
  assert.match(account, /id="google-signin"/);
  assert.match(account, /supabase\.auth\.signInWithOAuth/);
  assert.match(account, /provider:"google"/);
  assert.match(account, /redirectTo:oauthRedirectUrl\(\)/);
  assert.match(account, /queryParams:\{prompt:"select_account"\}/);
  assert.match(account, /googleUnavailable/);
  assert.match(styles, /\.account-page \[hidden\]\s*\{\s*display:\s*none\s*!important/s);
  assert.match(styles, /\.account-google/);
  assert.match(styles, /\.account-password-toggle/);
  assert.match(styles, /\.account-intro\s*\{\s*display:\s*none/s);
  assert.match(account, /authRedirectErrorKey/);
  assert.match(account, /setNotice\(key,"error"\)/);
  assert.match(account, /emailRedirectTo:oauthRedirectUrl\(\)/);
  assert.match(client, /flowType:\s*"pkce"/);
  assert.match(client, /detectSessionInUrl:\s*true/);
  assert.match(client, /persistSession:\s*true/);
});


test("protected pages verify user with Auth server and signup does not distinguish duplicate identities", async () => {
  const guard = await readFile(new URL("../assets/veyrost-auth-guard.mjs", import.meta.url), "utf8");
  const account = await readFile(new URL("../account.html", import.meta.url), "utf8");
  assert.match(guard, /supabase\.auth\.getUser\(\)/);
  assert.doesNotMatch(guard, /supabase\.auth\.getSession\(\)/);
  assert.doesNotMatch(account, /identities\?\.length/);
  assert.match(account, /submittingRegistration&&key==="registrationNotice"/);
});


test("mail transport, CAPTCHA and bare rate-limit errors remain actionable",()=>{assert.equal(authErrorKey({message:"Error sending confirmation email"}),"emailDeliveryFailed");assert.equal(authErrorKey({message:"captcha verification failed"}),"captchaRequired");assert.equal(authErrorKey({status:429}),"rateLimited")});


test("OAuth is offered only when the runtime provider explicitly enables it",()=>{for(const x of [null,{}, {external:{google:false}},{external:{google:"true"}}])assert.equal(isOAuthProviderEnabled(x,"google"),false);assert.equal(isOAuthProviderEnabled({external:{google:true}},"google"),true)});
test("Google starts hidden and checks runtime settings before redirecting",async()=>{const html=await readFile(new URL("../account.html",import.meta.url),"utf8");assert.match(html,/id="google-signin"[^>]*hidden disabled/);assert.match(html,/\/auth\/v1\/settings/);assert.match(html,/if\(!isOAuthProviderEnabled\(settings,provider\)\)/)});


test("account controls do not depend on a static third-party SDK import",async()=>{const html=await readFile(new URL("../account.html",import.meta.url),"utf8");assert.doesNotMatch(html,/import \{ supabase[^\n]+from "\.\/assets\/veyrost-auth-client\.mjs"/);assert.match(html,/await Promise\.race\(\[import\("\.\/assets\/veyrost-auth-client\.mjs"\)/);assert.match(html,/id="auth-submit"[^>]*disabled/);assert.match(html,/id="auth-retry"/);assert.match(html,/id="auth-form"[^>]*method="post"/);assert.match(html,/authReady=true/);});

test("email codes are distinct, validated and do not change legacy redirects", async () => {
  const { buildEmailCodeVerification } = await import("../assets/veyrost-account-flow.mjs");
  assert.deepEqual(buildEmailCodeVerification("signup"," USER@EXAMPLE.COM ","01234567"), { email:"user@example.com", token:"01234567", type:"signup" });
  assert.deepEqual(buildEmailCodeVerification("recovery","user@example.com","01234567"), { email:"user@example.com", token:"01234567", type:"recovery" });
  for (const args of [["email","a@b.co","01234567"],["signup","invalid","01234567"],["recovery","a@b.co","0123456"],["recovery","a@b.co","0123456X"],["recovery","a@b.co","012345678"]]) {
    assert.equal(buildEmailCodeVerification(...args), null);
  }
  const page = await readFile(new URL("../account.html", import.meta.url), "utf8");
  assert.match(page, /id="email-code-value"[^>]*pattern="\[0-9\]\{8\}"[^>]*maxlength="8"/);
  assert.match(page, /id="mfa-code"[^>]*maxlength="6"/);
  assert.match(page, /id="email-code-form"[^>]*method="post"[^>]*hidden/);
  assert.match(page, /code\.value="";[\s\S]*supabase\.auth\.verifyOtp\(input\)/);
  assert.match(page, /if\(input\.type==="recovery"\)\{\s*recoveryMode=true;\s*if\(await checkMfa\(\)\)securityView\("reset","newPassword"\)/);
  assert.match(page, /redirectTo:new URL\(legacyCallbackPath\+"\?recovery=1",location\.origin\)\.href/);
});

test("a returning user can request a fresh code directly from the email-code form", async () => {
  const account = await readFile(new URL("../account.html", import.meta.url), "utf8");
  assert.match(account, /id="email-code-resend"[^>]*type="button"/);
  assert.match(account, /email-code-resend"\)\.addEventListener\("click",[\s\S]*?const address=\$\("email-code-address"\)\.value[\s\S]*?requestRecoveryCode\(address,button\)[\s\S]*?requestSignupCode\(address,button\)/);
  assert.match(account, /async function requestSignupCode\([\s\S]*?const captcha=takeCaptcha\(\)/);
  assert.match(account, /async function requestRecoveryCode\([\s\S]*?const captcha=takeCaptcha\(\)/);
});

test("production post-auth paths are clean and legacy bookmarks stay compatible",async()=>{
 const {accountEntryPath,accountHomePath}=await import("../assets/veyrost-account-flow.mjs");
 const origin="https://veyrost.com";
 assert.equal(accountEntryPath(origin),"/account");
 assert.equal(accountHomePath(origin),"/");
 assert.equal(safeNextPath("/orders.html?tab=active#latest",origin),"/orders?tab=active#latest");
 assert.equal(safeNextPath("/add-cars/index.html",origin),"/add-cars/");
 assert.equal(safeNextPath("/project-shahrvand.html",origin),"/projects/shahrvand");
 assert.equal(safeNextPath("/account.html?next=/orders",origin),"/");
 assert.equal(safeNextPath("/%61ccount",origin),"/");
 assert.equal(safeNextPath("/%2fexample.invalid",origin),"/");
 assert.equal(safeNextPath("//example.invalid",origin),"/");
 assert.equal(safeNextPath("/index.html"),"/");
 assert.equal(accountEntryPath("https://veyrost.is-a.dev"),"/account.html");
});

test("GitHub provider starts disabled and requires explicit runtime enablement",async()=>{const html=await readFile(new URL("../account.html",import.meta.url),"utf8");assert.match(html,/id="github-signin"[^>]*hidden disabled/);assert.match(html,/provider:"github",options:\{redirectTo:oauthRedirectUrl\(\),scopes:"user:email"\}/);assert.match(html,/if\(!isOAuthProviderEnabled\(settings,provider\)\)/);assert.doesNotMatch(html,/scopes:"[^"]*\brepo\b/);assert.equal(isOAuthProviderEnabled({external:{github:true}},"github"),true);assert.equal(isOAuthProviderEnabled({external:{github:"true"}},"github"),false);});
