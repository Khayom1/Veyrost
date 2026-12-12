# Leaked-password screening (Supabase Free)

VEYROST screens a password only when setting it: official account signup and the
account recovery/new-password form, plus password signup through the existing
VEYROST Auth Edge gateway. Recovery email/OTP delivery, sign-in, OAuth, MFA and
session management do not call this service. Account profile edits are not
password updates. No migration, Auth settings change or additional purchase is
required.

Both screens use the [Pwned Passwords range API](https://haveibeenpwned.com/API/v3#PwnedPasswords):
compute SHA-1 only for the lookup, send its first five hex characters over HTTPS
with `Add-Padding: true`, and compare the suffix locally. No password, full hash,
user identifier or auth token goes to that service; the browser request
necessarily exposes the network IP to the provider. Zero-count padding is not a
match. A bounded timeout, HTTP failure or invalid response prevents submission
and asks the user to retry. A positive match asks them to choose a different
password. Nothing is stored in browser storage or logged by these checks. A
non-match means the password was not found in the returned range, not that the
password is safe.

This is supplemental coverage, **not platform-wide enforcement**: Supabase Auth
may accept password-setting actions outside these VEYROST flows. The Free
Before User Created hook neither receives a candidate password nor runs on
password updates. The [native feature](https://supabase.com/docs/guides/auth/password-security)
requires Pro or higher. Do not describe the Free checks as native protection.

## Release and rollback

Use a feature branch and PR. Require the static/browser CI and Deno gateway
tests; verify the exact source artifact with the normal Cloudflare release
gates. Verify the official account flows with synthetic staging accounts before
promoting and include existing Google, OTP, MFA, and sessions. Verify the Edge
function separately: the production Edge bundle can differ from main, and
rolling back the Worker does not roll back that function. In particular compare
the running gateway's allowed origins with the candidate in staging. No real
password or production account is required for the mocked tests.

Before either deployment, record the current Cloudflare production deployment
and the current Supabase gateway version, and export the exact running gateway
bundle with its settings to private rollback storage. If the release fails,
restore the prior Worker deployment and, only if it changed, redeploy the exact
previous gateway bundle with the previous JWT/import settings. Do not change
production data or restore the database for this release.
