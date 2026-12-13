# Account security rollout

> Existing corporate account maintenance scope only, not the independent Account release. Preserve existing recovery and order access. Hosted Supabase Free does not provide native breached-password enforcement as documented in [data lifecycle](../docs/ACCOUNT-DATA-LIFECYCLE.md); supplementary screening does not replace it. See [company status](../PROJECT-STATUS.md) for release gates. No live settings change is authorized.
Existing corporate account UI scope, subject to deployment verification — recovery via PKCE, TOTP enrollment and challenge, profile name, sign-out other sessions, own order export. New registrations require 12 characters and max 72 UTF-8 bytes in UI; existing login policy unchanged. Configure production Auth minimum password length, CAPTCHA (provider keys), leaked-password protection (plan dependent), SMTP, redirect allowlist for /account.html?recovery=1, and rate limits in Dashboard. MFA UI gate is not a substitute for RLS; enforce assurance on sensitive data before claiming full protection. Passkeys and irreversible account deletion are not enabled by this release. Test recovery, OAuth, MFA, export and session revocation with disposable accounts.
### Email code delivery

The account page accepts eight-digit Supabase email codes (verify the configured length before release) for either signup
confirmation or password recovery. The two forms of verification use distinct
Supabase OTP types; a recovery session still passes the authenticator gate
before the password form is shown. Existing link-based messages continue to work.

Roll out the page before switching the project templates to codes. Verify the form on the approved origin in isolation. In the
Supabase dashboard, back up both existing email subjects and bodies before
editing. An initial canary may use a Go-template condition on the approved test
recipient's exact address, with the unchanged template in the other branch.
Never include a real email address or credential in source control.

For the confirmation and recovery messages, render `{{ .Token }}` as plain
visible text in the HTML body, and instruct the recipient to return to the
VEYROST account page on the site where they initiated the request. Use a
distinct heading for each action. Do not put the code in the subject or include
a URL carrying a token, including `{{ .ConfirmationURL }}`. Restore the previous
subject/body if delivery or verification fails until the incident is resolved.
Test mail delivery, signup confirmation, initiating recovery, password update,
and subsequent login using an ordinary non-staff test account. Do not test with
a staff account's real password.
